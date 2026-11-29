import fs from "node:fs/promises";

import { isServerless, jobsConfig, jobsPaths } from "./config";
import type { Db, Job, JobStatus, RunSummary } from "./types";

/**
 * The whole tool state is one small JSON document. It lives in Upstash Redis
 * when configured (works on Vercel), otherwise in .jobs/db.json on disk.
 */

const KEY = "jobs:db";
const empty = (): Db => ({ version: 2, jobs: {}, runs: [] });

export const storeKind = () =>
  jobsConfig.redis.url && jobsConfig.redis.token ? "redis" : "file";

/** True when jobs can't be saved here: a serverless host with no Redis. */
export const storageMissing = () => isServerless() && storeKind() === "file";

async function redis(command: (string | number)[]) {
  const res = await fetch(jobsConfig.redis.url!, {
    method: "POST",
    headers: { Authorization: `Bearer ${jobsConfig.redis.token}` },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const data = (await res.json()) as { result?: unknown; error?: string };
  if (!res.ok || data.error)
    throw new Error(`Redis: ${data.error ?? res.status}`);
  return data.result;
}

/** Brings records written by older versions of the tool up to date. */
function migrate(raw: Db | (Omit<Db, "version"> & { version: 1 })): Db {
  if (raw.version === 2) return raw;
  const jobs: Record<string, Job> = {};
  for (const [id, old] of Object.entries(raw.jobs) as [
    string,
    Omit<Job, "status"> & { status: string; reason?: string | null },
  ][]) {
    const status: JobStatus =
      old.status === "applied" || old.status === "applied_manual"
        ? "applied"
        : old.status === "dismissed"
          ? "dismissed"
          : "new";
    const { reason, ...rest } = old;
    delete (rest as Partial<Record<"unanswered" | "attempts", unknown>>)
      .unanswered;
    delete (rest as Partial<Record<"unanswered" | "attempts", unknown>>)
      .attempts;
    jobs[id] = {
      ...rest,
      status,
      lowMatch: old.status === "skipped" ? (reason ?? "Weak match") : null,
      tailoring: null,
    };
  }
  return { version: 2, jobs, runs: [] };
}

export async function readDb(): Promise<Db> {
  if (storeKind() === "redis") {
    const value = (await redis(["GET", KEY])) as string | null;
    return value ? migrate(JSON.parse(value)) : empty();
  }
  try {
    return migrate(JSON.parse(await fs.readFile(jobsPaths.db, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw error;
  }
}

/** Old postings you never acted on are dropped so the store stays small. */
function prune(db: Db) {
  const cutoff = Date.now() - jobsConfig.keepDays * 864e5;
  for (const [id, job] of Object.entries(db.jobs))
    if (job.status !== "applied" && new Date(job.foundAt).getTime() < cutoff)
      delete db.jobs[id];
  db.runs = db.runs.slice(0, 20);
}

async function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  await fs.mkdir(jobsConfig.dataDir, { recursive: true });
  for (let attempt = 0; ; attempt++) {
    try {
      await (await fs.open(jobsPaths.lock, "wx")).close();
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      // A crashed process can leave the lock behind; locks are held for milliseconds.
      const stat = await fs.stat(jobsPaths.lock).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > 10_000)
        await fs.rm(jobsPaths.lock, { force: true });
      if (attempt > 200) throw new Error("Timed out waiting for db lock");
      await new Promise((r) => setTimeout(r, 25));
    }
  }
  try {
    return await fn();
  } finally {
    await fs.rm(jobsPaths.lock, { force: true });
  }
}

async function writeDb(db: Db) {
  prune(db);
  if (storeKind() === "redis") {
    await redis(["SET", KEY, JSON.stringify(db)]);
    return;
  }
  const tmp = `${jobsPaths.db}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2));
  await fs.rename(tmp, jobsPaths.db);
}

/** Read-modify-write. Writes are tiny and single-user, so last write wins is fine on Redis. */
export async function updateDb<T>(fn: (db: Db) => T): Promise<T> {
  if (storageMissing())
    throw new Error(
      "No storage on this server — connect Upstash Redis (see README).",
    );
  const run = async () => {
    const db = await readDb();
    const result = fn(db);
    await writeDb(db);
    return result;
  };
  return storeKind() === "redis" ? run() : withFileLock(run);
}

export function updateJob(id: string, patch: Partial<Job>) {
  return updateDb((db) => {
    const job = db.jobs[id];
    if (!job) return null;
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    return job;
  });
}

export async function getJob(id: string) {
  return (await readDb()).jobs[id] ?? null;
}

export function saveRun(run: RunSummary) {
  return updateDb((db) => {
    const i = db.runs.findIndex((r) => r.id === run.id);
    if (i >= 0) db.runs[i] = run;
    else db.runs.unshift(run);
  });
}
