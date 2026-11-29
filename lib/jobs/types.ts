/** jsearch = Google for Jobs via the JSearch API (covers LinkedIn, Bayt, GulfTalent, company sites…). */
export type JobSource = "jsearch" | "linkedin" | "indeed";

export type Workplace = "hybrid" | "remote" | "onsite" | "unknown";

/** new → applied (by you) or dismissed. Either can be undone. */
export type JobStatus = "new" | "applied" | "dismissed";

export type Salary = {
  /** Monthly AED, already normalised from yearly/hourly/USD. */
  min: number | null;
  max: number | null;
  /** The raw text it was parsed from, shown in the table. */
  text: string;
};

export type Tailoring = {
  headline: string;
  summary: string;
  matchedKeywords: string[];
  focus: "frontend" | "fullstack" | "backend";
  aiUsed: boolean;
  /** Bumped by "Re-tailor" to rotate phrasing. */
  variant: number;
  generatedAt: string;
};

/** Background preparation of the tailored resume. */
export type ResumeState = {
  status: "queued" | "generating" | "ready" | "failed";
  /** Rotate to new phrasing when generated (the Regenerate button). */
  fresh: boolean;
  error: string | null;
  updatedAt: string;
};

export type Job = {
  /** `${source}:${externalId}` */
  id: string;
  source: JobSource;
  externalId: string;
  title: string;
  company: string;
  location: string;
  workplace: Workplace;
  /** The posting on LinkedIn / Indeed. */
  url: string;
  /** Company-site application link, when the posting sends you off-site. */
  applyUrl: string | null;
  /** JSearch only: the site the posting comes from, e.g. "LinkedIn" or "Bayt.com". */
  publisher?: string;
  /** JSearch only: every site the same posting can be applied through. */
  applyOptions?: { publisher: string; url: string }[];
  /** Easy Apply / Indeed Apply. null = unknown. */
  easyApply: boolean | null;
  description: string;
  postedAt: string | null;
  foundAt: string;
  salary: Salary | null;
  /** Monthly AED to put in any "expected salary" field. Never below the floor. */
  expectedSalary: number;
  score: number;
  /** Why it looks like a weak fit; null for good matches. */
  lowMatch: string | null;
  status: JobStatus;
  appliedAt: string | null;
  updatedAt: string;
  tailoring: Tailoring | null;
  /** Absent on jobs whose resume was never requested. */
  resume?: ResumeState;
};

export type RunSummary = {
  id: string;
  trigger: "manual" | "cron";
  startedAt: string;
  finishedAt: string | null;
  /** Postings seen this run (before de-duplication against what's saved). */
  seen: number;
  added: number;
  warnings: string[];
};

/** JSearch requests made today (UAE time), to stay inside the free plan. */
export type JSearchUsage = {
  day: string;
  used: number;
  /** Index of the query the next search starts with, so partial searches rotate. */
  next: number;
};

export type Db = {
  version: 2;
  jobs: Record<string, Job>;
  runs: RunSummary[];
  jsearch?: JSearchUsage;
};
