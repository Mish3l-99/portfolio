import type { JobRow } from "@/lib/jobs/view";
import type { JobStatus, Workplace } from "@/lib/jobs/types";
import { cn } from "@/utils";

const statusMeta: Record<
  JobStatus | "lowMatch",
  { label: string; className: string }
> = {
  new: {
    label: "To apply",
    className: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  },
  lowMatch: { label: "Low match", className: "border-line text-muted" },
  applied: {
    label: "Applied",
    className: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  },
  dismissed: {
    label: "Dismissed",
    className: "border-line text-muted/70 line-through",
  },
};

export function StatusBadge({
  job,
}: {
  job: Pick<JobRow, "status" | "lowMatch">;
}) {
  const meta =
    statusMeta[job.status === "new" && job.lowMatch ? "lowMatch" : job.status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        meta.className,
      )}
    >
      {meta.label}
    </span>
  );
}

export function SourceBadge({
  job,
}: {
  job: Pick<JobRow, "source" | "easyApply" | "publisher">;
}) {
  const site =
    job.source === "jsearch"
      ? (job.publisher ?? "Google Jobs")
      : job.source === "linkedin"
        ? "LinkedIn"
        : "Indeed";
  const tone = /linkedin/i.test(site)
    ? "bg-[#0a66c2]/20 text-[#7cb8f5]"
    : /indeed/i.test(site)
      ? "bg-[#2557a7]/20 text-[#9db8f0]"
      : "bg-white/8 text-fg/80";
  const note =
    job.source === "jsearch"
      ? "via Google Jobs"
      : job.easyApply === null
        ? null
        : job.easyApply
          ? job.source === "linkedin"
            ? "Easy Apply"
            : "Indeed Apply"
          : "Company site";
  return (
    <span className="flex flex-col items-start gap-1">
      <span
        className={cn(
          "max-w-[140px] truncate rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium",
          tone,
        )}
        title={site}
      >
        {site}
      </span>
      {note && (
        <span className="text-[11px] whitespace-nowrap text-muted">{note}</span>
      )}
    </span>
  );
}

const workplaceLabel: Record<Workplace, string> = {
  hybrid: "Hybrid",
  remote: "Remote",
  onsite: "On-site",
  unknown: "—",
};

export function WorkplaceChip({ workplace }: { workplace: Workplace }) {
  return (
    <span
      className={cn(
        "text-[11px] font-medium",
        workplace === "hybrid"
          ? "text-emerald-300"
          : workplace === "remote"
            ? "text-sky-300"
            : "text-muted",
      )}
    >
      {workplaceLabel[workplace]}
    </span>
  );
}

/** Score → 0..1 meter. Scores run roughly from 0 to 12. */
export function MatchMeter({ score }: { score: number }) {
  const pct = Math.max(0.04, Math.min(1, score / 11));
  const tone =
    score >= 7 ? "bg-emerald-400" : score >= 4 ? "bg-amber-300" : "bg-muted";
  return (
    <span className="flex items-center gap-2" title={`Match score ${score}`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/8">
        <span
          className={cn("block h-full rounded-full", tone)}
          style={{ width: `${pct * 100}%` }}
        />
      </span>
      <span className="font-mono text-xs text-muted tabular-nums">
        {score.toFixed(1)}
      </span>
    </span>
  );
}

const aed = new Intl.NumberFormat("en-AE", { maximumFractionDigits: 0 });
export const formatAed = (n: number) => aed.format(n);

export function timeAgo(iso: string | null) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
