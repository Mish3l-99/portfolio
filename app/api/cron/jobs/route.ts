import { after } from "next/server";

import { jobsAuthConfigured } from "@/lib/jobs/auth";
import { refreshJobs } from "@/lib/jobs/refresh";
import { processResumes } from "@/lib/jobs/resume/queue";

export const maxDuration = 300;

/**
 * Daily search, triggered by Vercel Cron (see vercel.json). Vercel sends
 * `Authorization: Bearer $CRON_SECRET`; without that secret set, this route doesn't exist.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !jobsAuthConfigured())
    return new Response("Not Found", { status: 404 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`)
    return new Response("Unauthorized", { status: 401 });
  try {
    const run = await refreshJobs({ trigger: "cron", budgetMs: 120_000 });
    after(() => processResumes({ budgetMs: 150_000 }));
    return Response.json(run);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
