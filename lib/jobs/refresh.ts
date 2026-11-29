import { jobsConfig } from "./config";
import { assess, isExcludedCompany } from "./match";
import { expectedSalaryFor } from "./salary";
import type { FetchContext, Posting } from "./sources/common";
import { fetchIndeed } from "./sources/indeed";
import { fetchJSearch } from "./sources/jsearch";
import { fetchLinkedIn } from "./sources/linkedin";
import { readDb, saveRun, updateDb } from "./store";
import type { Job, RunSummary } from "./types";

/** Descriptions are only needed for scoring and tailoring; cap them to keep storage small. */
const MAX_DESCRIPTION = 6000;

/**
 * Google Jobs keeps reposted and long-open listings around, and its date filter
 * isn't strict, so anything posted before the search window (plus a few days'
 * slack for late indexing) is dropped here.
 */
export const isStale = (postedAt: string | null) =>
  Boolean(
    postedAt &&
      Date.now() - new Date(postedAt).getTime() >
        (jobsConfig.maxAgeDays + 3) * 864e5,
  );

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function toJob(p: Posting, now: string): Job {
  const { score, skip } = assess(p);
  return {
    ...p,
    description: p.description.slice(0, MAX_DESCRIPTION),
    id: `${p.source}:${p.externalId}`,
    foundAt: now,
    updatedAt: now,
    expectedSalary: expectedSalaryFor(p.salary),
    score,
    lowMatch: skip,
    status: "new",
    appliedAt: null,
    tailoring: null,
  };
}

/**
 * Saves new postings, skipping your employer and cross-posted duplicates.
 * Good matches are queued for a tailored resume straight away.
 */
function save(postings: Posting[]) {
  const now = new Date().toISOString();
  return updateDb((db) => {
    const seen = new Set(
      Object.values(db.jobs).map((j) => `${norm(j.company)}|${norm(j.title)}`),
    );
    let added = 0;
    for (const p of postings) {
      const id = `${p.source}:${p.externalId}`;
      const twin = `${norm(p.company)}|${norm(p.title)}`;
      if (
        db.jobs[id] ||
        seen.has(twin) ||
        isExcludedCompany(p.company) ||
        isStale(p.postedAt)
      )
        continue;
      const job = toJob(p, now);
      if (!job.lowMatch)
        job.resume = {
          status: "queued",
          fresh: false,
          error: null,
          updatedAt: now,
        };
      db.jobs[id] = job;
      seen.add(twin);
      added++;
    }
    return added;
  });
}

const fetchers = {
  jsearch: fetchJSearch,
  linkedin: fetchLinkedIn,
  indeed: fetchIndeed,
};

const g = globalThis as typeof globalThis & { __jobsRefreshing?: boolean };

/**
 * Searches every source and stores what's new. Each source is saved as soon
 * as it finishes, so a timeout never loses everything.
 */
export async function refreshJobs({
  trigger = "manual",
  budgetMs = 240_000,
}: { trigger?: RunSummary["trigger"]; budgetMs?: number } = {}) {
  if (g.__jobsRefreshing) throw new Error("A search is already running.");
  g.__jobsRefreshing = true;

  const run: RunSummary = {
    id: new Date().toISOString(),
    trigger,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    seen: 0,
    added: 0,
    warnings: [],
  };
  try {
    const ctx: FetchContext = {
      warn: (msg) => {
        run.warnings.push(msg);
        console.warn(`[jobs] ${msg}`);
      },
      known: new Set(Object.keys((await readDb()).jobs)),
      deadline: Date.now() + budgetMs,
    };
    for (const source of jobsConfig.sources) {
      if (Date.now() > ctx.deadline) {
        ctx.warn(`Ran out of time before ${source} — run again to continue.`);
        break;
      }
      const postings = await fetchers[source](ctx);
      run.seen += postings.length;
      run.added += await save(postings);
    }
  } finally {
    g.__jobsRefreshing = false;
    run.finishedAt = new Date().toISOString();
    await saveRun(run).catch(() => undefined);
  }
  return run;
}
