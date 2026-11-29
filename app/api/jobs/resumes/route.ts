import { processResumes } from "@/lib/jobs/resume/queue";
import { requireSession } from "@/lib/jobs/session";

export const maxDuration = 60;

/**
 * An open dashboard calls this while resumes are pending: a short slice of
 * queue work, so it keeps moving even if a background worker was cut off.
 * A route rather than a server action, because actions run one at a time
 * and this would hold up your clicks.
 */
export async function POST() {
  try {
    await requireSession();
  } catch {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json({ done: await processResumes({ budgetMs: 25_000 }) });
}
