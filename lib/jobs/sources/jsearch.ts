import { jobsConfig } from "../config";
import { parseSalary, salaryFrom } from "../salary";
import { updateDb } from "../store";
import type { JSearchUsage, Workplace } from "../types";
import {
  BlockedError,
  clean,
  type FetchContext,
  type Posting,
  workplaceFromText,
} from "./common";

/**
 * Google for Jobs through OpenWeb Ninja's JSearch API. An official API, so it
 * works from a server, and in the UAE it also covers Bayt, GulfTalent,
 * Naukrigulf and company career pages — not just LinkedIn.
 * Each query costs one request; a daily cap keeps it inside the free plan.
 */

const ENDPOINT = "https://api.openwebninja.com/jsearch/search";

type JSearchJob = {
  job_id: string;
  job_title?: string;
  employer_name?: string;
  job_publisher?: string;
  job_apply_link?: string;
  job_google_link?: string;
  apply_options?: { publisher?: string; apply_link?: string }[];
  job_description?: string;
  job_is_remote?: boolean;
  job_posted_at_datetime_utc?: string;
  job_posted_at_timestamp?: number;
  job_location?: string;
  job_city?: string;
  job_state?: string;
  job_country?: string;
  job_min_salary?: number | null;
  job_max_salary?: number | null;
  job_salary_period?: string | null;
  job_salary_currency?: string | null;
};

const datePosted = (days: number) =>
  days <= 1 ? "today" : days <= 3 ? "3days" : days <= 7 ? "week" : "month";

async function search(query: string): Promise<JSearchJob[]> {
  const params = new URLSearchParams({
    query: `${query} in ${jobsConfig.location}`,
    country: "ae",
    page: "1",
    num_pages: "1",
    date_posted: datePosted(jobsConfig.maxAgeDays),
  });
  const res = await fetch(`${ENDPOINT}?${params}`, {
    headers: { "x-api-key": jobsConfig.jsearch.apiKey! },
    signal: AbortSignal.timeout(45_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as {
    data?: JSearchJob[];
    error?: { message?: string };
  } | null;
  const message = body?.error?.message ?? `HTTP ${res.status}`;
  if (res.status === 401 || res.status === 403)
    throw new BlockedError(
      "jsearch",
      /subscribed/i.test(message)
        ? "JSearch: your OpenWeb Ninja account isn't subscribed to JSearch yet — pick the free plan in the dashboard."
        : `JSearch rejected the API key (${message}).`,
    );
  if (res.status === 429)
    throw new BlockedError(
      "jsearch",
      "JSearch: monthly request quota used up — it resets next month, or upgrade the plan.",
    );
  if (!res.ok) throw new Error(`JSearch ${message}`);
  return body?.data ?? [];
}

function toPosting(j: JSearchJob): Posting {
  const description = clean(j.job_description);
  const workplace: Workplace = j.job_is_remote
    ? "remote"
    : workplaceFromText(description);
  const options = (j.apply_options ?? [])
    .filter((o) => o.apply_link)
    .map((o) => ({ publisher: o.publisher ?? "Apply", url: o.apply_link! }));
  const url = j.job_apply_link ?? options[0]?.url ?? j.job_google_link ?? "";
  const salaryText = [j.job_min_salary, j.job_max_salary]
    .filter(Boolean)
    .join("–");
  return {
    source: "jsearch",
    externalId: j.job_id,
    title: clean(j.job_title),
    company: clean(j.employer_name),
    location:
      clean(j.job_location) ||
      [j.job_city, j.job_country].filter(Boolean).join(", ") ||
      jobsConfig.location,
    workplace,
    url,
    applyUrl: null,
    publisher: j.job_publisher,
    applyOptions: options,
    easyApply: null,
    description,
    postedAt:
      j.job_posted_at_datetime_utc ??
      (j.job_posted_at_timestamp
        ? new Date(j.job_posted_at_timestamp * 1000).toISOString()
        : null),
    salary:
      salaryFrom(
        j.job_min_salary ?? null,
        j.job_max_salary ?? null,
        j.job_salary_period ?? "",
        `${salaryText} ${j.job_salary_currency ?? ""} / ${(j.job_salary_period ?? "").toLowerCase()}`.trim(),
        j.job_salary_currency ?? "AED",
      ) ?? parseSalary(description),
  };
}

/** Today's date in the UAE, e.g. "2026-11-29". The daily cap resets at UAE midnight. */
const uaeDay = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

export function usageToday(usage?: JSearchUsage): JSearchUsage {
  const day = uaeDay();
  return usage?.day === day ? usage : { day, used: 0, next: usage?.next ?? 0 };
}

/**
 * Claims one request from today's budget before it's sent, so the dashboard
 * and the daily cron can never overshoot together. Returns the query index
 * to run, or null when the budget is spent.
 */
function reserve() {
  const { queries, dailyLimit } = jobsConfig.jsearch;
  return updateDb((db) => {
    const usage = usageToday(db.jsearch);
    if (usage.used >= dailyLimit) return null;
    const index = usage.next % queries.length;
    db.jsearch = { ...usage, used: usage.used + 1, next: index + 1 };
    return index;
  });
}

/** Rejected requests (bad key, no subscription) aren't billed, so give the slots back. */
function refund(count: number, next: number) {
  return updateDb((db) => {
    const usage = usageToday(db.jsearch);
    db.jsearch = { ...usage, used: Math.max(0, usage.used - count), next };
  });
}

export async function fetchJSearch(ctx: FetchContext) {
  const { apiKey, queries, dailyLimit, perSearch } = jobsConfig.jsearch;
  if (!apiKey) return [];
  const wanted = Math.min(perSearch, queries.length);

  // Claim today's slots first, then send the requests together — far faster than one by one.
  const slots: number[] = [];
  while (slots.length < wanted) {
    const index = await reserve();
    if (index === null) break;
    slots.push(index);
  }
  if (slots.length < wanted)
    ctx.warn(
      `JSearch: daily limit reached (${dailyLimit}/${dailyLimit} requests)${slots.length ? `, searched ${slots.length} of ${wanted} terms` : ""} — resets at midnight UAE time.`,
    );

  const found = new Map<string, Posting>();
  const results = await Promise.allSettled(
    slots.map((index) => search(queries[index])),
  );
  let blocked: BlockedError | null = null;
  const refunded: number[] = [];
  for (const [i, result] of results.entries()) {
    if (result.status === "fulfilled") {
      for (const job of result.value)
        if (job.job_id && job.job_title && !found.has(job.job_id))
          found.set(job.job_id, toPosting(job));
      continue;
    }
    const error = result.reason as Error;
    if (error instanceof BlockedError) {
      blocked = error;
      if (!/quota/.test(error.message)) refunded.push(slots[i]);
    } else ctx.warn(`JSearch “${queries[slots[i]]}”: ${error.message}`);
  }
  if (refunded.length) await refund(refunded.length, refunded[0]);
  if (blocked) ctx.warn(blocked.message);
  return [...found.values()];
}
