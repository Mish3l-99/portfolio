import path from "node:path";

import type { JobSource } from "./types";

const env = (key: string) => process.env[key]?.trim() || undefined;

const num = (key: string, fallback: number) => {
  const value = Number(env(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const list = (key: string, fallback: string[]) =>
  env(key)
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean) ?? fallback;

const minSalary = num("JOBS_MIN_SALARY", 15000);

/** Serverless hosts have no persistent disk (so they need Redis) and get blocked by job sites. */
export function isServerless() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export const jobsConfig = {
  /** Local storage (db.json) when no Redis is configured. Gitignored. */
  dataDir: path.resolve(env("JOBS_DATA_DIR") ?? ".jobs"),

  /** Monthly AED floor — never asked for less; postings capped below it are marked low match. */
  minSalary,
  /** Asked for when a posting doesn't show a range. */
  defaultSalary: Math.max(minSalary, num("JOBS_DEFAULT_SALARY", 18000)),

  searches: list("JOBS_KEYWORDS", [
    "Full Stack Developer",
    "Frontend Developer",
    "React Developer",
    "Next.js Developer",
    "Senior Frontend Engineer",
    "Software Engineer JavaScript",
    "Node.js Developer",
    "Laravel Developer",
  ]),
  location: "United Arab Emirates",
  /** Only look at postings from the last N days. */
  maxAgeDays: num("JOBS_MAX_AGE_DAYS", 7),
  /** Result pages per keyword (LinkedIn: 10 jobs/page, Indeed: ~15). */
  pagesPerSearch: num("JOBS_PAGES", 2),
  /**
   * JSearch works anywhere. LinkedIn/Indeed block data-centre IPs, so on a
   * server only JSearch runs; from home LinkedIn is searched directly too.
   */
  sources: list(
    "JOBS_SOURCES",
    env("JSEARCH_API_KEY")
      ? ["jsearch", ...(isServerless() ? [] : ["linkedin"])]
      : ["linkedin", "indeed"],
  ) as JobSource[],

  /** OpenWeb Ninja JSearch (Google for Jobs). One query = one request; the free plan is ~200/month. */
  jsearch: {
    apiKey: env("JSEARCH_API_KEY"),
    /** Hard cap on requests per day (UAE time). 7/day ≈ the free plan's 200/month. */
    dailyLimit: num("JOBS_JSEARCH_DAILY_LIMIT", 7),
    queries: list("JOBS_JSEARCH_QUERIES", [
      "Frontend Developer React",
      "Full Stack Developer",
    ]),
    /** Requests per search. Extra queries rotate across searches instead of adding requests. */
    perSearch: 2,
  },

  /** Postings scoring below this are marked low match. */
  minScore: num("JOBS_MIN_SCORE", 3),
  /** Never listed — matched case-insensitively against the company name. */
  excludedCompanies: list("JOBS_EXCLUDE_COMPANIES", ["Evolvex"]),
  /** Postings older than this are dropped from storage (applied ones are kept). */
  keepDays: num("JOBS_KEEP_DAYS", 60),

  ai: {
    apiKey: env("OPENAI_API_KEY"),
    model: env("JOBS_OPENAI_MODEL") ?? "gpt-5-mini",
    /** One short call per resume to polish the summary. Set to "false" for zero AI. */
    enabled: env("JOBS_AI") !== "false" && Boolean(env("OPENAI_API_KEY")),
  },

  /** Upstash Redis (or Vercel KV, which is Upstash) — needed to store jobs on a serverless host. */
  redis: {
    url: env("KV_REST_API_URL") ?? env("UPSTASH_REDIS_REST_URL"),
    token: env("KV_REST_API_TOKEN") ?? env("UPSTASH_REDIS_REST_TOKEN"),
  },
};

export const jobsPaths = {
  db: path.join(jobsConfig.dataDir, "db.json"),
  lock: path.join(jobsConfig.dataDir, "db.lock"),
};
