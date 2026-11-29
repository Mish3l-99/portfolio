"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiAlertTriangle,
  FiFileText,
  FiLoader,
  FiLogOut,
  FiSearch,
} from "react-icons/fi";

import {
  logout,
  queueResumesAction,
  refreshAction,
  setStatusAction,
} from "@/app/jobs/actions";
import type { DashboardData, JobRow } from "@/lib/jobs/view";
import { cn } from "@/utils";

import JobsTable, { resumeStatus, type RowAction } from "./JobsTable";
import { formatAed, timeAgo } from "./parts";

type Settings = {
  minSalary: number;
  defaultSalary: number;
  searches: string[];
  sources: string[];
  aiEnabled: boolean;
  /** Daily JSearch request cap; null when JSearch isn't configured. */
  jsearchLimit: number | null;
};

const sourceName = (s: string) =>
  ({ jsearch: "Google Jobs", linkedin: "LinkedIn", indeed: "Indeed" })[s] ?? s;

function useDashboard(initial: DashboardData) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const refresh = useCallback(async () => {
    const res = await fetch("/api/jobs", { cache: "no-store" }).catch(
      () => null,
    );
    if (res?.status === 401) router.push("/jobs/login");
    if (res?.ok) setData(await res.json());
  }, [router]);

  // Pick up downloads (which save the tailoring) and the daily search when you come back.
  useEffect(() => {
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  // While resumes are being prepared: watch progress, and keep the queue moving.
  const pending = data.jobs.some((j) =>
    ["queued", "generating"].includes(j.resume?.status ?? ""),
  );
  useEffect(() => {
    if (!pending) return;
    const poll = setInterval(refresh, 3000);
    let alive = true;
    void (async () => {
      while (alive) {
        const res = await fetch("/api/jobs/resumes", { method: "POST" })
          .then((r) => r.json() as Promise<{ done?: number }>)
          .catch(() => ({ done: 0 }));
        if (!res.done) await new Promise((r) => setTimeout(r, 4000));
      }
    })();
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, [pending, refresh]);

  return { data, refresh };
}

function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: number;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-ink p-5">
      <p className="text-xs tracking-wide text-muted uppercase">{label}</p>
      <p
        className={cn(
          "mt-2 text-3xl font-semibold tracking-tight tabular-nums",
          accent && value > 0 && "text-gradient",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function Dashboard({
  initial,
  settings,
}: {
  initial: DashboardData;
  settings: Settings;
}) {
  const { data, refresh } = useDashboard(initial);
  const { jobs, runs } = data;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState<{
    text: string;
    warnings?: string[];
  } | null>(null);

  const stats = useMemo(() => {
    const today = new Date().toDateString();
    const open = jobs.filter((j) => j.status === "new");
    return {
      todo: open.filter((j) => !j.lowMatch).length,
      low: open.filter((j) => j.lowMatch).length,
      applied: jobs.filter((j) => j.status === "applied").length,
      appliedToday: jobs.filter(
        (j) => j.appliedAt && new Date(j.appliedAt).toDateString() === today,
      ).length,
      total: jobs.length,
      newToday: jobs.filter((j) => new Date(j.foundAt).toDateString() === today)
        .length,
      /** Good matches still without a resume (never generated). */
      missingResume: open.filter((j) => !j.lowMatch && !resumeStatus(j)),
      preparing: jobs.filter((j) =>
        ["queued", "generating"].includes(resumeStatus(j) ?? ""),
      ).length,
    };
  }, [jobs]);

  const lastRun = runs.find((r) => r.finishedAt);

  async function search() {
    setSearching(true);
    setNotice(null);
    const res = await refreshAction().catch((error: Error) => ({
      ok: false as const,
      error: error.message,
    }));
    setNotice(
      res.ok
        ? {
            text: res.run.added
              ? `${res.run.added} new posting${res.run.added === 1 ? "" : "s"} added.`
              : "No new postings since the last search.",
            warnings: res.run.warnings,
          }
        : { text: res.error },
    );
    await refresh();
    setSearching(false);
  }

  async function prepareAll() {
    await queueResumesAction(stats.missingResume.map((j) => j.id));
    await refresh();
  }

  async function onAction(job: JobRow, action: RowAction) {
    setBusyId(job.id);
    setNotice(null);
    try {
      if (action.type === "status")
        await setStatusAction(job.id, action.status);
      if (action.type === "resume")
        await queueResumesAction([job.id], action.fresh);
    } catch (error) {
      setNotice({ text: (error as Error).message });
    }
    await refresh();
    setBusyId(null);
  }

  return (
    <div className="page max-w-[1400px] py-8 sm:py-10">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Image
            src="/assets/logo/MN.png"
            alt=""
            width={48}
            height={26}
            className="h-6 w-auto"
          />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Job <span className="font-serif font-normal italic">hunt</span>
            </h1>
            <p className="text-sm text-muted" suppressHydrationWarning>
              {lastRun
                ? `Last search ${timeAgo(lastRun.finishedAt)}${lastRun.trigger === "cron" ? " (daily)" : ""}`
                : "No searches yet"}
            </p>
          </div>
        </div>
        <button onClick={() => logout()} className="btn-ghost" title="Sign out">
          <FiLogOut />
        </button>
      </header>

      {data.storageMissing && (
        <p className="mt-6 flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <FiAlertTriangle className="mt-0.5 shrink-0" />
          <span>
            This server has nowhere to save jobs. Connect a free Upstash Redis
            database (Vercel → Storage → Upstash) and redeploy.
          </span>
        </p>
      )}

      <section className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line md:grid-cols-4">
        <Stat label="To apply" value={stats.todo} hint="Good matches" accent />
        <Stat
          label="Applied"
          value={stats.applied}
          hint={`${stats.appliedToday} today`}
        />
        <Stat label="Low match" value={stats.low} hint="Still listed" />
        <Stat
          label="Found"
          value={stats.total}
          hint={`${stats.newToday} new today`}
        />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="card p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-medium">Find jobs</h2>
              <p className="mt-0.5 text-sm text-muted">
                Searches {settings.sources.map(sourceName).join(" + ")} for
                the last week of UAE postings. Takes a minute or two.
              </p>
            </div>
            <button
              onClick={search}
              disabled={searching || data.storageMissing}
              className="btn-primary disabled:opacity-60"
            >
              {searching ? <FiLoader className="animate-spin" /> : <FiSearch />}
              {searching ? "Searching…" : "Search now"}
            </button>
          </div>

          {(stats.preparing > 0 || stats.missingResume.length > 0) && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              {stats.preparing > 0 && (
                <span className="flex items-center gap-2 text-muted">
                  <FiLoader className="animate-spin text-brand" />
                  Preparing {stats.preparing} resume
                  {stats.preparing === 1 ? "" : "s"}…
                </span>
              )}
              {stats.missingResume.length > 0 && (
                <button
                  onClick={prepareAll}
                  className="btn-ghost px-3.5 py-1.5 text-xs"
                >
                  <FiFileText /> Prepare resumes for{" "}
                  {stats.missingResume.length} job
                  {stats.missingResume.length === 1 ? "" : "s"}
                </button>
              )}
            </div>
          )}

          {settings.jsearchLimit !== null && (
            <p className="mt-4 text-xs text-muted">
              Google Jobs requests left today:{" "}
              <span
                className={cn(
                  "font-mono",
                  data.jsearchUsed >= settings.jsearchLimit
                    ? "text-brand-soft"
                    : "text-fg",
                )}
              >
                {Math.max(0, settings.jsearchLimit - data.jsearchUsed)} /{" "}
                {settings.jsearchLimit}
              </span>{" "}
              · resets at midnight UAE time
            </p>
          )}

          {notice && (
            <div
              className="mt-5 rounded-2xl border border-line bg-white/3 px-4 py-3 text-sm"
              role="status"
            >
              <p>{notice.text}</p>
              {notice.warnings?.map((w) => (
                <p
                  key={w}
                  className="mt-1.5 flex items-start gap-2 text-amber-200"
                >
                  <FiAlertTriangle className="mt-0.5 shrink-0" /> {w}
                </p>
              ))}
            </div>
          )}

          {!notice && lastRun && lastRun.warnings.length > 0 && (
            <div className="mt-5 space-y-1.5 text-sm text-amber-200/80">
              {lastRun.warnings.slice(0, 3).map((w) => (
                <p key={w} className="flex items-start gap-2">
                  <FiAlertTriangle className="mt-0.5 shrink-0" /> {w}
                </p>
              ))}
            </div>
          )}

          <ol className="mt-6 grid gap-3 text-sm text-muted sm:grid-cols-3">
            {[
              ["Pick a job", "Open “To apply”. Best matches and newest first."],
              [
                "Grab the resume",
                "It’s prepared in the background; download it when it says ready.",
              ],
              ["Apply & tick", "Apply on the site, then hit ✓ to file it."],
            ].map(([title, body], i) => (
              <li key={title} className="rounded-2xl border border-line p-4">
                <p className="font-mono text-xs text-brand">0{i + 1}</p>
                <p className="mt-1 font-medium text-fg">{title}</p>
                <p className="mt-1 text-xs leading-relaxed">{body}</p>
              </li>
            ))}
          </ol>
        </div>

        <aside className="card space-y-4 p-6 text-sm">
          <h2 className="font-medium">Targeting</h2>
          <dl className="space-y-2">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Salary floor</dt>
              <dd>{formatAed(settings.minSalary)} AED/mo</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Ask when unposted</dt>
              <dd>{formatAed(settings.defaultSalary)} AED/mo</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Where</dt>
              <dd>UAE · hybrid preferred</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Resume AI polish</dt>
              <dd>{settings.aiEnabled ? "On (1 small call/job)" : "Off"}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-1.5">
            {settings.searches.map((s) => (
              <span
                key={s}
                className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted"
              >
                {s}
              </span>
            ))}
          </div>
        </aside>
      </section>

      <section className="mt-6">
        <JobsTable jobs={jobs} busyId={busyId} onAction={onAction} />
      </section>
    </div>
  );
}
