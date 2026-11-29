# Meshaal Noureldien — Portfolio

Personal portfolio built with Next.js 16 (App Router), React 19, Tailwind CSS 4 and Motion, with an AI "twin" chat powered by OpenAI ChatKit.

## Getting started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment

Create `.env.local` for the AI chat:

```
OPENAI_API_KEY=...
NEXT_PUBLIC_CHATKIT_WORKFLOW_ID=...
```

## Structure

| Path                           | What lives there                                  |
| ------------------------------ | ------------------------------------------------- |
| `app/`                         | Routes: home, `projects/[id]`, 404                |
| `components/`                  | Page sections (`Main` hero, `About`, `Skills`, …) |
| `components/ui/`               | Shared building blocks (`Reveal`, `BrowserFrame`) |
| `components/chat/`             | AI twin button + drawer                           |
| `lib/site.ts`                  | Name, email, social links, nav                    |
| `lib/skills.ts`                | Skill groups and icons                            |
| `data.json`, `lib/projects.ts` | Project content and typed helpers                 |
| `app/jobs/`, `lib/jobs/`       | Private job board + tailored resumes (see below)  |

To add a project, append it to `data.json` and drop its screenshot in `public/assets/projects/`.

## Job board (`/jobs`)

A private dashboard that collects UAE roles from LinkedIn and Indeed and builds a
one-page resume tailored to each posting. You apply yourself: open the posting,
download its resume, then tick it off.

No browser automation is involved. Jobs come from the JSearch API (Google for Jobs:
LinkedIn, Bayt, GulfTalent, company sites…) and, when run from home, LinkedIn's public
listings. The PDF is rendered with `@react-pdf/renderer`, so it runs locally or on Vercel.
LinkedIn and Indeed block data-centre IPs, so on Vercel only JSearch is used.
Without `JOBS_USERNAME`/`JOBS_PASSWORD` set, `/jobs` returns 404.

```
JOBS_USERNAME=...
JOBS_PASSWORD=...
JSEARCH_API_KEY=...            # OpenWeb Ninja key, subscribed to JSearch (free plan ≈ 200 requests/month)
# optional
JOBS_JSEARCH_QUERIES=Frontend Developer React,Full Stack Developer   # 2 used per search; extras rotate
JOBS_JSEARCH_DAILY_LIMIT=7     # hard cap on JSearch requests per day (UAE time)
JOBS_MIN_SALARY=15000          # monthly AED floor, never asked below this
JOBS_DEFAULT_SALARY=18000      # suggested ask when a posting shows no range
JOBS_KEYWORDS=React Developer,Full Stack Developer
JOBS_EXCLUDE_COMPANIES=Evolvex # never listed
JOBS_AI=false                  # turn off the one small summary-polish call per resume
```

**On Vercel** add the variables above, plus:

- **Storage:** Vercel → Storage → Upstash Redis (free). It sets `KV_REST_API_URL` /
  `KV_REST_API_TOKEN`; without it the server can't save jobs. Locally, jobs go to `.jobs/db.json`.
- **Daily search (optional):** set `CRON_SECRET` to any random string. `vercel.json`
  runs a search every day at 08:00 UAE time.

| Path                       | What lives there                                       |
| -------------------------- | ------------------------------------------------------ |
| `lib/jobs/profile.ts`      | Structured resume the tailoring picks from             |
| `lib/jobs/tailor.ts`       | Per-job tailoring (bullet order, skills, summary)      |
| `lib/jobs/resume/`         | PDF layout                                             |
| `lib/jobs/sources/`        | JSearch / LinkedIn / Indeed search                     |
| `lib/jobs/store.ts`        | Storage (Redis or `.jobs/db.json`)                     |

## Scripts

- `pnpm dev` — start the dev server
- `pnpm build` — production build
- `pnpm start` — serve the production build
- `pnpm lint` — run ESLint
