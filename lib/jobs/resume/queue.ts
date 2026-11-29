import { updateDb } from "../store";
import type { Job, ResumeState } from "../types";
import { renderPdf, tailor } from "./index";

/**
 * Resumes are prepared in the background, one small job per posting:
 * queued → generating → ready (or failed, with the reason). Several workers
 * can run at once (after a search, the daily cron, an open dashboard); each
 * claims postings under the db lock, so nothing is generated twice.
 */

/** A worker that died mid-job leaves "generating" behind; retry after this long. */
const STALE_MS = 3 * 60_000;

const state = (
  status: ResumeState["status"],
  fresh: boolean,
  error: string | null = null,
): ResumeState => ({
  status,
  fresh,
  error,
  updatedAt: new Date().toISOString(),
});

const isPending = (job: Job) =>
  job.resume?.status === "queued" ||
  (job.resume?.status === "generating" &&
    Date.now() - new Date(job.resume.updatedAt).getTime() > STALE_MS);

/** Queues postings for (re)generation. `fresh` asks for new phrasing. */
export function queueResumes(ids: string[], { fresh = false } = {}) {
  return updateDb((db) => {
    let queued = 0;
    for (const id of ids) {
      const job = db.jobs[id];
      if (!job) continue;
      const busy =
        job.resume?.status === "queued" || job.resume?.status === "generating";
      if (busy && !fresh) continue;
      job.resume = state("queued", fresh);
      queued++;
    }
    return queued;
  });
}

/** Marks up to `limit` pending postings as generating and returns them. */
function claim(limit: number) {
  return updateDb((db) => {
    const batch = Object.values(db.jobs)
      .filter(isPending)
      .sort((a, b) => a.resume!.updatedAt.localeCompare(b.resume!.updatedAt))
      .slice(0, limit);
    for (const job of batch)
      job.resume = state("generating", job.resume!.fresh);
    return batch.map((job) => structuredClone(job));
  });
}

async function generate(job: Job) {
  const claimedAt = job.resume!.updatedAt;
  let patch: Partial<Job>;
  try {
    const { resume, tailoring } = await tailor(job, {
      fresh: job.resume!.fresh,
    });
    // Render once so a broken PDF shows up as "failed", not a dead download.
    await renderPdf(resume);
    patch = { tailoring, resume: state("ready", false) };
  } catch (error) {
    patch = {
      resume: state(
        "failed",
        job.resume!.fresh,
        (error as Error).message.split("\n")[0],
      ),
    };
  }
  await updateDb((db) => {
    const current = db.jobs[job.id];
    // Re-queued while we worked (e.g. you hit Regenerate): leave the new request alone.
    if (!current || current.resume?.updatedAt !== claimedAt) return;
    Object.assign(current, patch, { updatedAt: new Date().toISOString() });
  });
}

/** Works through the queue until it's empty or the time budget runs out. */
export async function processResumes({
  budgetMs = 240_000,
  concurrency = 3,
} = {}) {
  const deadline = Date.now() + budgetMs;
  let done = 0;
  while (Date.now() < deadline) {
    const batch = await claim(concurrency);
    if (!batch.length) break;
    await Promise.all(batch.map(generate));
    done += batch.length;
  }
  return done;
}
