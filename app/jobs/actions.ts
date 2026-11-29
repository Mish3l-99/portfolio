"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";

import {
  checkCredentials,
  createSessionToken,
  SESSION_COOKIE,
  SESSION_TTL_S,
} from "@/lib/jobs/auth";
import { refreshJobs } from "@/lib/jobs/refresh";
import { processResumes, queueResumes } from "@/lib/jobs/resume/queue";
import { requireSession } from "@/lib/jobs/session";
import { updateJob } from "@/lib/jobs/store";
import type { JobStatus } from "@/lib/jobs/types";

export type LoginState = { error?: string; username?: string };

export async function login(
  _prev: LoginState,
  form: FormData,
): Promise<LoginState> {
  const username = String(form.get("username") ?? "");
  const ok = await checkCredentials(
    username,
    String(form.get("password") ?? ""),
  );
  if (!ok) {
    // Slow down guessing.
    await new Promise((r) => setTimeout(r, 1200));
    // React resets the form after an action; hand the username back so it survives.
    return { error: "Wrong username or password.", username };
  }
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
  const next = String(form.get("next") ?? "");
  redirect(next.startsWith("/jobs") ? next : "/jobs");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/jobs/login");
}

/** Searches now. New good matches get their resumes prepared in the background. */
export async function refreshAction() {
  await requireSession();
  try {
    const run = await refreshJobs();
    after(() => processResumes());
    return { ok: true as const, run };
  } catch (error) {
    return { ok: false as const, error: (error as Error).message };
  }
}

const STATUSES: JobStatus[] = ["new", "applied", "dismissed"];

export async function setStatusAction(id: string, status: JobStatus) {
  await requireSession();
  if (!STATUSES.includes(status)) throw new Error("Not allowed");
  await updateJob(id, {
    status,
    appliedAt: status === "applied" ? new Date().toISOString() : null,
  });
}

/** Queues resumes (Generate / Retry, or Regenerate with `fresh`) and starts a worker. */
export async function queueResumesAction(ids: string[], fresh = false) {
  await requireSession();
  const queued = await queueResumes(ids, { fresh });
  after(() => processResumes());
  return queued;
}
