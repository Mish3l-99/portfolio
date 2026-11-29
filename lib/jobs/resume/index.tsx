import { renderToBuffer } from "@react-pdf/renderer";

import { candidate } from "../profile";
import { getJob, updateJob } from "../store";
import { polishSummary, tailorResume, type TailoredResume } from "../tailor";
import type { Job, Tailoring } from "../types";
import { ResumeDocument } from "./document";

export const resumeFilename = `${candidate.firstName}-${candidate.lastName}-Resume.pdf`;

/**
 * Tailors a job's resume (plus the optional AI polish). `fresh` rotates to new
 * phrasing; otherwise the saved variant is reused.
 */
export async function tailor(job: Job, { fresh = false } = {}) {
  const variant = fresh
    ? (job.tailoring?.variant ?? 0) + 1
    : (job.tailoring?.variant ?? 0);
  const resume = await polishSummary(tailorResume(job, variant), job.title);
  const { headline, summary, matchedKeywords, focus, aiUsed, generatedAt } =
    resume;
  const tailoring: Tailoring = {
    headline,
    summary,
    matchedKeywords,
    focus,
    aiUsed,
    variant,
    generatedAt,
  };
  return { resume, tailoring };
}

/** Rebuilds the full resume from the saved tailoring — no AI, instant. */
function fromSaved(job: Job & { tailoring: Tailoring }): TailoredResume {
  const { headline, summary, aiUsed, variant } = job.tailoring;
  return { ...tailorResume(job, variant), headline, summary, aiUsed };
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

/** The PDF for a job: from the saved tailoring when ready, otherwise tailored on the spot. */
export async function renderResume(id: string) {
  const job = await getJob(id);
  if (!job) throw new Error(`Unknown job ${id}`);
  if (job.tailoring) return renderPdf(fromSaved({ ...job, tailoring: job.tailoring }));
  const { resume, tailoring } = await tailor(job);
  await updateJob(id, {
    tailoring,
    resume: {
      status: "ready",
      fresh: false,
      error: null,
      updatedAt: new Date().toISOString(),
    },
  });
  return renderPdf(resume);
}
