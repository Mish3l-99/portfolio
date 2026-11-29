import type { NextRequest } from "next/server";

import { renderResume, resumeFilename } from "@/lib/jobs/resume";
import { requireSession } from "@/lib/jobs/session";

/** Renders the tailored resume for one posting. `?download` saves instead of previewing. */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/jobs/[id]/resume">,
) {
  try {
    await requireSession();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }
  const { id } = await ctx.params;
  try {
    const pdf = await renderResume(decodeURIComponent(id));
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${request.nextUrl.searchParams.has("download") ? "attachment" : "inline"}; filename="${resumeFilename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response((error as Error).message, { status: 404 });
  }
}
