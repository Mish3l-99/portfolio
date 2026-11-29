import * as cheerio from "cheerio";

import { jobsConfig } from "../config";
import { parseSalary } from "../salary";
import type { Workplace } from "../types";
import {
  BlockedError,
  clean,
  getPage,
  inBatches,
  outOfTime,
  pace,
  searchGuard,
  type FetchContext,
  type Posting,
} from "./common";

/**
 * LinkedIn's public job listings — the same pages signed-out visitors see,
 * so no account is involved. One search per keyword × workplace type so every
 * posting gets a reliable hybrid/remote/on-site label.
 */

const UAE_GEO_ID = "104305776";
const WORKPLACES: [string, Workplace][] = [
  ["3", "hybrid"],
  ["2", "remote"],
  ["1", "onsite"],
];

function searchUrl(keywords: string, wt: string, start: number) {
  const params = new URLSearchParams({
    keywords,
    location: jobsConfig.location,
    geoId: UAE_GEO_ID,
    f_TPR: `r${jobsConfig.maxAgeDays * 86400}`,
    f_WT: wt,
    sortBy: "DD",
    start: String(start),
  });
  return `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params}`;
}

type Card = Omit<Posting, "description" | "applyUrl" | "easyApply">;

function parseCards(html: string, workplace: Workplace): Card[] {
  const $ = cheerio.load(html);
  return $("[data-entity-urn*='jobPosting:']")
    .toArray()
    .map((el) => {
      const card = $(el);
      const id = card.attr("data-entity-urn")?.split(":").pop() ?? "";
      const salaryText = clean(
        card.find(".job-search-card__salary-info").text(),
      );
      return {
        source: "linkedin" as const,
        externalId: id,
        title: clean(card.find(".base-search-card__title").text()),
        company: clean(card.find(".base-search-card__subtitle").text()),
        location: clean(card.find(".job-search-card__location").text()),
        url: `https://www.linkedin.com/jobs/view/${id}/`,
        postedAt: card.find("time").attr("datetime") ?? null,
        workplace,
        salary: salaryText ? parseSalary(salaryText) : null,
      };
    })
    .filter((c) => c.externalId && c.title);
}

async function details(card: Card): Promise<Posting> {
  const html = await getPage(
    "linkedin",
    `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${card.externalId}`,
  );
  const $ = cheerio.load(html ?? "");
  const description = clean(
    $(".show-more-less-html__markup, .description__text").first().text(),
  );
  // Off-site postings carry their target URL in a commented-out <code id="applyUrl">.
  const raw = $("code#applyUrl").html() ?? "";
  const wrapped = raw.match(/"(https?:[^"]+)"/)?.[1];
  let applyUrl: string | null = null;
  if (wrapped) {
    const target = new URL(wrapped.replace(/&amp;/g, "&")).searchParams.get(
      "url",
    );
    applyUrl = target ?? wrapped;
  }
  const salaryText = clean($(".salary, .compensation__salary").first().text());
  return {
    ...card,
    description,
    applyUrl,
    easyApply: html ? !applyUrl : null,
    salary: card.salary ?? parseSalary(`${salaryText}\n${description}`),
  };
}

export async function fetchLinkedIn(ctx: FetchContext) {
  const found = new Map<string, Posting>();
  try {
    await search(ctx, found);
  } catch (error) {
    // Keep whatever was collected before LinkedIn pushed back.
    ctx.warn(
      error instanceof BlockedError
        ? error.message
        : `LinkedIn ${(error as Error).message}`,
    );
  }
  return [...found.values()];
}

async function search(ctx: FetchContext, found: Map<string, Posting>) {
  const guard = searchGuard(ctx);
  for (const keywords of jobsConfig.searches) {
    for (const [wt, workplace] of WORKPLACES) {
      for (let p = 0; p < jobsConfig.pagesPerSearch; p++) {
        if (outOfTime(ctx)) return;
        const html = await guard(`LinkedIn “${keywords}” (${workplace})`, () =>
          getPage("linkedin", searchUrl(keywords, wt, p * 10)),
        );
        if (!html) break;
        const cards = parseCards(html, workplace);
        const fresh = cards.filter(
          (c) =>
            !found.has(c.externalId) &&
            !ctx.known.has(`linkedin:${c.externalId}`),
        );
        // Descriptions are what the match score and resume tailoring run on.
        const postings = await inBatches(fresh, 3, async (card) => {
          try {
            return await details(card);
          } catch (error) {
            if (error instanceof BlockedError) throw error;
            return { ...card, description: "", applyUrl: null, easyApply: null };
          }
        });
        for (const posting of postings) found.set(posting.externalId, posting);
        if (cards.length < 10) break;
        await pace();
      }
    }
  }
}
