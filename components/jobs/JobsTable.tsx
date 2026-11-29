"use client";

import { Fragment, useMemo, useState } from "react";
import {
  FiArrowUpRight,
  FiCheck,
  FiChevronDown,
  FiClock,
  FiDownload,
  FiEye,
  FiFileText,
  FiLoader,
  FiRefreshCw,
  FiRotateCcw,
  FiSearch,
  FiX,
} from "react-icons/fi";

import type { JobStatus } from "@/lib/jobs/types";
import type { JobRow } from "@/lib/jobs/view";
import { cn } from "@/utils";

import {
  formatAed,
  MatchMeter,
  SourceBadge,
  StatusBadge,
  timeAgo,
  WorkplaceChip,
} from "./parts";

export type RowAction =
  | { type: "status"; status: JobStatus }
  /** Queue the resume; `fresh` rewrites it with new phrasing. */
  | { type: "resume"; fresh: boolean };

type OnAction = (job: JobRow, action: RowAction) => void;

const tabs: { id: string; label: string; match: (j: JobRow) => boolean }[] = [
  {
    id: "todo",
    label: "To apply",
    match: (j) => j.status === "new" && !j.lowMatch,
  },
  { id: "applied", label: "Applied", match: (j) => j.status === "applied" },
  {
    id: "low",
    label: "Low match",
    match: (j) => j.status === "new" && Boolean(j.lowMatch),
  },
  { id: "dismissed", label: "Dismissed", match: (j) => j.status === "dismissed" },
  { id: "all", label: "All", match: () => true },
];

const posted = (j: JobRow) => j.postedAt ?? j.foundAt;

const sorts = {
  posted: {
    label: "Newest posted",
    fn: (a: JobRow, b: JobRow) => posted(b).localeCompare(posted(a)),
  },
  found: {
    label: "Newest found",
    fn: (a: JobRow, b: JobRow) => b.foundAt.localeCompare(a.foundAt),
  },
  match: {
    label: "Best match",
    fn: (a: JobRow, b: JobRow) => b.score - a.score,
  },
};

const iconBtn =
  "grid size-8 shrink-0 place-items-center rounded-full border border-line text-muted transition hover:border-white/25 hover:text-fg disabled:opacity-40";

export const resumeHref = (id: string, download = false) =>
  `/api/jobs/${encodeURIComponent(id)}/resume${download ? "?download" : ""}`;

const applyHref = (job: JobRow) => job.applyUrl ?? job.url;

const place = (job: JobRow) =>
  job.location.replace(/,?\s*United Arab Emirates/i, "") || "UAE";

function Salary({ job }: { job: JobRow }) {
  return (
    <div className="text-xs leading-relaxed whitespace-nowrap">
      {job.salary ? (
        <p className="text-fg" title={job.salary.text}>
          {job.salary.min === job.salary.max
            ? formatAed(job.salary.min ?? 0)
            : `${formatAed(job.salary.min ?? 0)}–${formatAed(job.salary.max ?? 0)}`}
        </p>
      ) : (
        <p className="text-muted/70">Not posted</p>
      )}
      <p className="text-muted">ask {formatAed(job.expectedSalary)}</p>
    </div>
  );
}

function ApplyButton({ job }: { job: JobRow }) {
  return (
    <a
      href={applyHref(job)}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "px-3.5 py-1.5 text-xs whitespace-nowrap",
        job.status === "new" ? "btn-primary" : "btn-ghost",
      )}
    >
      {job.status === "applied" ? "Posting" : "Apply"} <FiArrowUpRight />
    </a>
  );
}

export const resumeStatus = (job: JobRow) =>
  job.resume?.status ?? (job.tailoring ? "ready" : null);

/** The resume as a little job: generate → queued → tailoring → download, with retry/regenerate. */
function ResumeCell({
  job,
  busy,
  onAction,
}: {
  job: JobRow;
  busy: boolean;
  onAction: OnAction;
}) {
  const status = resumeStatus(job);
  const queue = (fresh: boolean) => onAction(job, { type: "resume", fresh });

  if (status === "queued" || status === "generating")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs whitespace-nowrap text-muted">
        {status === "generating" ? (
          <FiLoader className="animate-spin text-brand" />
        ) : (
          <FiClock />
        )}
        {status === "generating" ? "Tailoring…" : "Queued"}
      </span>
    );

  if (status === "ready")
    return (
      <span className="flex items-center gap-1.5">
        <a
          href={resumeHref(job.id, true)}
          className="btn-ghost px-3.5 py-1.5 text-xs whitespace-nowrap"
          title="Download the resume tailored for this job"
        >
          <FiDownload /> Resume
        </a>
        <a
          href={resumeHref(job.id)}
          target="_blank"
          rel="noreferrer"
          className={iconBtn}
          title="Preview"
        >
          <FiEye />
        </a>
        <button
          className={iconBtn}
          disabled={busy}
          title="Regenerate with fresh wording"
          onClick={() => queue(true)}
        >
          <FiRefreshCw />
        </button>
      </span>
    );

  if (status === "failed")
    return (
      <span className="flex items-center gap-2">
        <span
          className="text-xs text-brand-soft"
          title={job.resume?.error ?? undefined}
        >
          Failed
        </span>
        <button
          className="btn-ghost px-3 py-1.5 text-xs whitespace-nowrap"
          disabled={busy}
          onClick={() => queue(job.resume?.fresh ?? false)}
        >
          <FiRotateCcw /> Retry
        </button>
      </span>
    );

  return (
    <button
      className="btn-ghost px-3.5 py-1.5 text-xs whitespace-nowrap"
      disabled={busy}
      onClick={() => queue(false)}
    >
      <FiFileText /> Generate
    </button>
  );
}

function StatusActions({
  job,
  busy,
  onAction,
}: {
  job: JobRow;
  busy: boolean;
  onAction: OnAction;
}) {
  const set = (status: JobStatus) => onAction(job, { type: "status", status });
  if (job.status === "new")
    return (
      <>
        <button
          className={iconBtn}
          disabled={busy}
          title="I applied"
          onClick={() => set("applied")}
        >
          <FiCheck />
        </button>
        <button
          className={iconBtn}
          disabled={busy}
          title="Dismiss"
          onClick={() => set("dismissed")}
        >
          <FiX />
        </button>
      </>
    );
  return (
    <button
      className={iconBtn}
      disabled={busy}
      title={job.status === "applied" ? "Undo — not applied" : "Restore"}
      onClick={() => set("new")}
    >
      <FiRotateCcw />
    </button>
  );
}

function Details({
  job,
  busy,
  onAction,
}: {
  job: JobRow;
  busy: boolean;
  onAction: OnAction;
}) {
  return (
    <div className="grid gap-6 border-t border-line bg-white/2 px-5 py-5 text-sm md:grid-cols-5">
      <div className="space-y-4 md:col-span-3">
        {job.lowMatch && (
          <p>
            <span className="text-muted">Why low match · </span>
            {job.lowMatch}
          </p>
        )}
        <p>
          <span className="text-muted">If asked for expected salary · </span>
          {formatAed(job.expectedSalary)} AED / month
          {job.salary && (
            <span className="text-muted"> (posted: {job.salary.text})</span>
          )}
        </p>
        {job.applyOptions && job.applyOptions.length > 1 && (
          <div>
            <p className="text-muted">Also listed on</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {job.applyOptions.map((o) => (
                <a
                  key={o.url}
                  href={o.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted transition hover:border-white/25 hover:text-fg"
                >
                  {o.publisher} <FiArrowUpRight className="inline" />
                </a>
              ))}
            </div>
          </div>
        )}
        <div>
          <p className="text-muted">From the posting</p>
          <p className="mt-1.5 leading-relaxed text-fg/80">
            {job.excerpt || "No description captured."}
          </p>
        </div>
      </div>
      <div className="space-y-4 md:col-span-2">
        {job.tailoring ? (
          <>
            <div>
              <p className="text-muted">
                Tailored as ·{" "}
                <span className="text-fg">{job.tailoring.headline}</span>
                {job.tailoring.aiUsed && (
                  <span className="ml-2 rounded bg-white/8 px-1.5 py-0.5 text-[10px]">
                    AI-polished
                  </span>
                )}
              </p>
              <p className="mt-1.5 leading-relaxed text-fg/80">
                {job.tailoring.summary}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {job.tailoring.matchedKeywords.slice(0, 14).map((k) => (
                <span
                  key={k}
                  className="rounded-full border border-line px-2 py-0.5 text-xs text-muted"
                >
                  {k}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="text-muted">
            No tailored resume yet — hit Generate.
          </p>
        )}
        {job.resume?.status === "failed" && job.resume.error && (
          <p className="text-xs text-brand-soft">
            Last attempt failed: {job.resume.error}
          </p>
        )}
        <ResumeCell job={job} busy={busy} onAction={onAction} />
      </div>
    </div>
  );
}

function ExpandButton({
  expanded,
  onClick,
}: {
  expanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={expanded ? "Collapse" : "Details"}
      className="text-muted transition hover:text-fg"
    >
      <FiChevronDown className={cn("transition", expanded && "rotate-180")} />
    </button>
  );
}

export default function JobsTable({
  jobs,
  busyId,
  onAction,
}: {
  jobs: JobRow[];
  busyId: string | null;
  onAction: OnAction;
}) {
  const [tab, setTab] = useState("todo");
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"all" | JobRow["source"]>("all");
  const [sort, setSort] = useState<keyof typeof sorts>("posted");
  const [open, setOpen] = useState<string | null>(null);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        tabs.map((t) => [t.id, jobs.filter(t.match).length]),
      ),
    [jobs],
  );

  const rows = useMemo(() => {
    const active = tabs.find((t) => t.id === tab)!;
    const q = query.trim().toLowerCase();
    return jobs
      .filter(active.match)
      .filter((j) => source === "all" || j.source === source)
      .filter(
        (j) =>
          !q ||
          `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q),
      )
      .sort(sorts[sort].fn);
  }, [jobs, tab, query, source, sort]);

  const toggle = (id: string) => setOpen(open === id ? null : id);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm whitespace-nowrap transition",
                tab === t.id
                  ? "bg-white/10 text-fg"
                  : "text-muted hover:text-fg",
              )}
            >
              {t.label}
              <span
                className={cn(
                  "rounded-full px-1.5 font-mono text-[11px]",
                  t.id === "todo" && counts.todo
                    ? "bg-brand text-white"
                    : "bg-white/8 text-muted",
                )}
              >
                {counts[t.id]}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative w-full sm:w-auto">
            <FiSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search role or company"
              className="w-full rounded-full border border-line bg-white/3 py-1.5 pr-3 pl-9 text-sm outline-none focus:border-white/25 sm:w-56"
            />
          </label>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as typeof source)}
            className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm outline-none"
          >
            <option value="all">All sources</option>
            <option value="jsearch">Google Jobs</option>
            <option value="linkedin">LinkedIn</option>
            <option value="indeed">Indeed</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as keyof typeof sorts)}
            className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm outline-none"
          >
            {Object.entries(sorts).map(([id, s]) => (
              <option key={id} value={id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Phone: cards */}
      <ul className="divide-y divide-line md:hidden">
        {rows.map((job) => (
          <li
            key={job.id}
            className={cn(job.status === "dismissed" && "opacity-50")}
          >
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium"
                  >
                    {job.title}
                  </a>
                  <p className="text-sm text-muted">
                    {job.company} · {place(job)}
                  </p>
                </div>
                <ExpandButton
                  expanded={open === job.id}
                  onClick={() => toggle(job.id)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <SourceBadge job={job} />
                <WorkplaceChip workplace={job.workplace} />
                <MatchMeter score={job.score} />
                <span className="text-muted" suppressHydrationWarning>
                  {timeAgo(posted(job))}
                </span>
                {job.salary && (
                  <span className="text-fg">
                    {formatAed(job.salary.min ?? 0)}
                    {job.salary.max !== job.salary.min &&
                      `–${formatAed(job.salary.max ?? 0)}`}{" "}
                    AED
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ApplyButton job={job} />
                <ResumeCell
                  job={job}
                  busy={busyId === job.id}
                  onAction={onAction}
                />
                <span className="ml-auto flex gap-1.5">
                  <StatusActions
                    job={job}
                    busy={busyId === job.id}
                    onAction={onAction}
                  />
                </span>
              </div>
            </div>
            {open === job.id && (
              <Details
                job={job}
                busy={busyId === job.id}
                onAction={onAction}
              />
            )}
          </li>
        ))}
      </ul>

      {/* Desktop: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="text-xs tracking-wide text-muted uppercase">
            <tr className="border-b border-line">
              <th className="w-8 py-3 pl-4" />
              <th className="py-3 pr-4 font-medium">Posted</th>
              <th className="py-3 pr-4 font-medium">Role</th>
              <th className="py-3 pr-4 font-medium">Source</th>
              <th className="py-3 pr-4 font-medium">Where</th>
              <th className="py-3 pr-4 font-medium">AED / month</th>
              <th className="py-3 pr-4 font-medium">Match</th>
              <th className="py-3 pr-4 font-medium">Status</th>
              <th className="py-3 pr-4 font-medium">Resume</th>
              <th className="py-3 pr-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((job) => {
              const expanded = open === job.id;
              return (
                <Fragment key={job.id}>
                  <tr
                    className={cn(
                      "border-b border-line align-top transition hover:bg-white/2",
                      job.status === "dismissed" && "opacity-50",
                    )}
                  >
                    <td className="py-4 pl-4">
                      <ExpandButton
                        expanded={expanded}
                        onClick={() => toggle(job.id)}
                      />
                    </td>
                    <td className="py-4 pr-4 whitespace-nowrap">
                      <p suppressHydrationWarning>{timeAgo(posted(job))}</p>
                      <p
                        className="text-xs text-muted"
                        suppressHydrationWarning
                      >
                        found {timeAgo(job.foundAt)}
                      </p>
                    </td>
                    <td className="max-w-[300px] py-4 pr-4">
                      <a
                        href={job.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium hover:text-brand-soft"
                      >
                        {job.title}
                      </a>
                      <p className="text-muted">{job.company}</p>
                    </td>
                    <td className="py-4 pr-4">
                      <SourceBadge job={job} />
                    </td>
                    <td className="max-w-[160px] py-4 pr-4">
                      <p className="truncate" title={job.location}>
                        {place(job)}
                      </p>
                      <WorkplaceChip workplace={job.workplace} />
                    </td>
                    <td className="py-4 pr-4">
                      <Salary job={job} />
                    </td>
                    <td className="py-4 pr-4">
                      <MatchMeter score={job.score} />
                    </td>
                    <td className="max-w-[180px] py-4 pr-4">
                      <StatusBadge job={job} />
                      {job.status === "applied" && job.appliedAt && (
                        <p
                          className="mt-1 text-xs text-muted"
                          suppressHydrationWarning
                        >
                          {timeAgo(job.appliedAt)}
                        </p>
                      )}
                      {job.status === "new" && job.lowMatch && (
                        <p
                          className="mt-1 line-clamp-2 text-xs text-muted"
                          title={job.lowMatch}
                        >
                          {job.lowMatch}
                        </p>
                      )}
                    </td>
                    <td className="py-4 pr-4">
                      <ResumeCell
                        job={job}
                        busy={busyId === job.id}
                        onAction={onAction}
                      />
                    </td>
                    <td className="py-4 pr-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <ApplyButton job={job} />
                        <StatusActions
                          job={job}
                          busy={busyId === job.id}
                          onAction={onAction}
                        />
                      </div>
                    </td>
                  </tr>
                  {expanded && (
                    <tr>
                      <td colSpan={10} className="p-0">
                        <Details
                          job={job}
                          busy={busyId === job.id}
                          onAction={onAction}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && (
        <div className="px-6 py-20 text-center">
          <p className="font-serif text-2xl italic">Nothing here yet.</p>
          <p className="mt-2 text-sm text-muted">
            {jobs.length
              ? "Try another tab or clear the search."
              : "Hit “Search now” to pull in the latest postings."}
          </p>
        </div>
      )}
    </div>
  );
}
