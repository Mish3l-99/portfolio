import { readDb, storageMissing } from "./store";
import type { Job } from "./types";

/** What the dashboard receives: everything but the full description. */
export type JobRow = Omit<Job, "description"> & { excerpt: string };

export async function dashboardData() {
  if (storageMissing()) return { jobs: [], runs: [], storageMissing: true };
  const db = await readDb();
  const jobs: JobRow[] = Object.values(db.jobs)
    .map(({ description, ...job }) => ({
      ...job,
      excerpt:
        description.length > 900
          ? `${description.slice(0, 900)}…`
          : description,
    }))
    .sort(
      (a, b) =>
        (b.postedAt ?? b.foundAt).localeCompare(a.postedAt ?? a.foundAt) ||
        b.score - a.score,
    );
  return { jobs, runs: db.runs.slice(0, 5), storageMissing: false };
}

export type DashboardData = Awaited<ReturnType<typeof dashboardData>>;
