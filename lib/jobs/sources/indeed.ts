import * as cheerio from "cheerio";

import { jobsConfig } from "../config";
import { parseSalary, salaryFrom } from "../salary";
import type { Workplace } from "../types";
import {
  BlockedError,
  clean,
  extractJson,
  getPage,
  inBatches,
  outOfTime,
  pace,
  searchGuard,
  type FetchContext,
  type Posting,
} from "./common";

/**
 * ae.indeed.com search results. Indeed is stricter than LinkedIn about plain
 * HTTP clients; when it refuses, the run says so and carries on with LinkedIn.
 */

const BASE = "https://ae.indeed.com";

type IndeedResult = {
  jobkey: string;
  title?: string;
  displayTitle?: string;
  company?: string;
  formattedLocation?: string;
  pubDate?: number;
  indeedApplyEnabled?: boolean;
  indeedApplyable?: boolean;
  thirdPartyApplyUrl?: string;
  extractedSalary?: { min?: number; max?: number; type?: string };
  salarySnippet?: { text?: string };
  remoteWorkModel?: { type?: string; text?: string };
};

function workplaceOf(r: IndeedResult, text: string): Workplace {
  const model =
    `${r.remoteWorkModel?.type ?? ""} ${r.remoteWorkModel?.text ?? ""}`.toLowerCase();
  if (/hybrid/.test(model)) return "hybrid";
  if (/remote/.test(model)) return "remote";
  if (/\bhybrid\b/i.test(text)) return "hybrid";
  if (
    /\b(fully remote|100% remote|remote[\s-]first|work from home)\b/i.test(text)
  )
    return "remote";
  if (/\b(on[\s-]?site|in[\s-]office)\b/i.test(text)) return "onsite";
  return "unknown";
}

async function results(q: string, start: number) {
  const params = new URLSearchParams({
    q,
    l: jobsConfig.location,
    fromage: String(jobsConfig.maxAgeDays),
    sort: "date",
    start: String(start),
  });
  const html = await getPage("indeed", `${BASE}/jobs?${params}`);
  if (!html) return [];
  // Indeed ships the result list as JSON inside the page.
  const data = extractJson(
    html,
    'window.mosaic.providerData["mosaic-provider-jobcards"]',
  ) as {
    metaData?: { mosaicProviderJobCardsModel?: { results?: IndeedResult[] } };
  } | null;
  const list = data?.metaData?.mosaicProviderJobCardsModel?.results;
  if (!Array.isArray(list))
    throw new Error("results page didn't have the expected layout");
  return list.filter((r) => r.jobkey);
}

async function details(r: IndeedResult): Promise<Posting> {
  const url = `${BASE}/viewjob?jk=${r.jobkey}`;
  const html = await getPage("indeed", url).catch((error) => {
    if (error instanceof BlockedError) throw error;
    return null;
  });
  const description = html
    ? clean(cheerio.load(html)("#jobDescriptionText").text())
    : "";

  const s = r.extractedSalary;
  const salaryText = r.salarySnippet?.text ?? "";
  const salary =
    (s && (s.min || s.max)
      ? salaryFrom(s.min ?? null, s.max ?? null, s.type ?? "", salaryText)
      : null) ?? parseSalary(`${salaryText}\n${description}`);
  const indeedApply = Boolean(r.indeedApplyEnabled || r.indeedApplyable);

  return {
    source: "indeed",
    externalId: r.jobkey,
    title: clean(r.displayTitle ?? r.title),
    company: clean(r.company),
    location: clean(r.formattedLocation) || jobsConfig.location,
    url,
    applyUrl: indeedApply ? null : (r.thirdPartyApplyUrl ?? null),
    easyApply: indeedApply,
    description,
    postedAt: r.pubDate ? new Date(r.pubDate).toISOString() : null,
    workplace: workplaceOf(r, description),
    salary,
  };
}

async function search(ctx: FetchContext, found: Map<string, Posting>) {
  const guard = searchGuard(ctx);
  for (const q of jobsConfig.searches) {
    for (let p = 0; p < jobsConfig.pagesPerSearch; p++) {
      if (outOfTime(ctx)) return;
      const list = await guard(`Indeed “${q}”`, () => results(q, p * 10));
      if (!list) break;
      const fresh = list.filter(
        (r) => !found.has(r.jobkey) && !ctx.known.has(`indeed:${r.jobkey}`),
      );
      for (const posting of await inBatches(fresh, 3, details))
        found.set(posting.externalId, posting);
      if (list.length < 10) break;
      await pace();
    }
  }
}

export async function fetchIndeed(ctx: FetchContext) {
  const found = new Map<string, Posting>();
  try {
    await search(ctx, found);
  } catch (error) {
    // Keep whatever was collected before Indeed pushed back.
    ctx.warn(
      error instanceof BlockedError
        ? error.message
        : `Indeed ${(error as Error).message}`,
    );
  }
  return [...found.values()];
}
