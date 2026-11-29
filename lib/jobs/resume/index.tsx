import { renderToBuffer } from "@react-pdf/renderer";

import { candidate } from "../profile";
import { getJob, updateJob } from "../store";
import { polishSummary, tailorResume, type TailoredResume } from "../tailor";
import type { Job } from "../types";
import { ResumeDocument } from "./document";

export const resumeFilename = `${candidate.firstName}-${candidate.lastName}-Resume.pdf`;

/**
 * The tailored content for a job. The first call tailors (plus the optional AI
 * polish) and saves the result, so later downloads are identical and free;
 * `retailor` rotates to a fresh phrasing.
 */
async function tailoredFor(
  job: Job,
  { retailor = false } = {},
): Promise<TailoredResume> {
  if (job.tailoring && !retailor) {
    const { headline, summary, aiUsed } = job.tailoring;
    return {
      ...tailorResume(job, job.tailoring.variant),
      headline,
      summary,
      aiUsed,
    };
  }
  const variant = retailor ? (job.tailoring?.variant ?? 0) + 1 : 0;
  const resume = await polishSummary(tailorResume(job, variant), job.title);
  const { headline, summary, matchedKeywords, focus, aiUsed, generatedAt } =
    resume;
  await updateJob(job.id, {
    tailoring: {
      headline,
      summary,
      matchedKeywords,
      focus,
      aiUsed,
      variant,
      generatedAt,
    },
  });
  return resume;
}

const pageCount = (pdf: Buffer) =>
  (pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;

/** Drops the least relevant bullet from the longest role (older roles first on ties). */
function trim(resume: TailoredResume): TailoredResume | null {
  let target = -1;
  resume.roles.forEach((role, i) => {
    if (
      role.bullets.length > 2 &&
      (target < 0 ||
        role.bullets.length >= resume.roles[target].bullets.length)
    )
      target = i;
  });
  if (target < 0) return null;
  return {
    ...resume,
    roles: resume.roles.map((role, i) =>
      i === target ? { ...role, bullets: role.bullets.slice(0, -1) } : role,
    ),
  };
}

/** Renders, trimming bullets until it fits on one page. */
export async function renderPdf(resume: TailoredResume) {
  let pdf = await renderToBuffer(<ResumeDocument resume={resume} />);
  for (let next = trim(resume); next && pageCount(pdf) > 1; next = trim(next))
    pdf = await renderToBuffer(<ResumeDocument resume={next} />);
  return pdf;
}

export async function renderResume(id: string) {
  const job = await getJob(id);
  if (!job) throw new Error(`Unknown job ${id}`);
  return renderPdf(await tailoredFor(job));
}

/** Re-tailors without rendering (the dashboard's "Re-tailor" button). */
export async function retailorResume(id: string) {
  const job = await getJob(id);
  if (!job) throw new Error(`Unknown job ${id}`);
  return tailoredFor(job, { retailor: true });
}
