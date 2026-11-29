import type { Job, JobSource, Workplace } from "../types";

/**
 * Thrown when a site refuses us: rate limiting, a verification page, or a
 * sign-in wall. That source stops for this run and the dashboard says why;
 * the tool never tries to get past these.
 */
export class BlockedError extends Error {
  constructor(
    public source: JobSource,
    message: string,
  ) {
    super(message);
  }
}

export type Posting = Pick<
  Job,
  | "source"
  | "externalId"
  | "title"
  | "company"
  | "location"
  | "workplace"
  | "url"
  | "applyUrl"
  | "easyApply"
  | "description"
  | "postedAt"
  | "salary"
  | "publisher"
  | "applyOptions"
>;

export type FetchContext = {
  warn: (msg: string) => void;
  /** Postings already saved; their details aren't fetched again. */
  known: Set<string>;
  /** Wall-clock deadline (ms) — serverless functions have a time limit. */
  deadline: number;
};

export const outOfTime = (ctx: FetchContext) => Date.now() > ctx.deadline;

/** Best guess at the work arrangement from the posting text. */
export function workplaceFromText(text: string): Workplace {
  if (/\bhybrid\b/i.test(text)) return "hybrid";
  if (
    /\b(fully remote|100% remote|remote[\s-]first|work from home)\b/i.test(text)
  )
    return "remote";
  if (/\b(on[\s-]?site|in[\s-]office)\b/i.test(text)) return "onsite";
  return "unknown";
}

export const clean = (s: string | null | undefined) =>
  (s ?? "").replace(/\s+/g, " ").trim();

export const pace = (min = 300, max = 900) =>
  new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
};

/** GET a page as text. 404 → null; refusals → BlockedError. */
export async function getPage(source: JobSource, url: string) {
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  const name = source === "linkedin" ? "LinkedIn" : "Indeed";
  if (res.status === 429 || res.status === 999)
    throw new BlockedError(
      source,
      `${name} is rate-limiting requests — try again in an hour or two.`,
    );
  if (res.status === 403)
    throw new BlockedError(source, `${name} refused requests from this server.`);
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  const html = await res.text();
  if (
    /<title>[^<]*(just a moment|attention required|security check|sign in)[^<]*<\/title>/i.test(
      html,
    ) ||
    /\/authwall|challenges\.cloudflare\.com/.test(res.url + html.slice(0, 4000))
  )
    throw new BlockedError(
      source,
      `${name} showed a verification or sign-in page instead of results.`,
    );
  return html;
}

/** Runs `fn` over `items`, `size` at a time. */
export async function inBatches<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>,
) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/**
 * Wraps one search-page load: a failure is noted and that search skipped,
 * but three failures in a row stop the source (something is clearly wrong).
 */
export function searchGuard(ctx: FetchContext) {
  let failures = 0;
  return async <T>(
    label: string,
    load: () => Promise<T>,
  ): Promise<T | null> => {
    try {
      const result = await load();
      failures = 0;
      return result;
    } catch (error) {
      if (error instanceof BlockedError) throw error;
      const message = (error as Error).message;
      if (++failures >= 3)
        throw new Error(`stopped after 3 failed searches (${message})`);
      ctx.warn(`${label}: couldn't load (${message})`);
      return null;
    }
  };
}

/**
 * Pulls the JSON object assigned after `marker` out of an HTML page.
 * Walks braces (respecting strings) instead of trusting a regex.
 */
export function extractJson(html: string, marker: string): unknown {
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = html.indexOf("{", at + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}
