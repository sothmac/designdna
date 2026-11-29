import { NextResponse } from "next/server";
import { UrlBlockedError } from "@/engines/security/url-validator";
import { ZodError } from "zod";

export function fail(err: unknown): NextResponse {
  if (err instanceof UrlBlockedError) return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
  if (err instanceof ZodError) return NextResponse.json({ error: "Invalid request", issues: err.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
  return NextResponse.json({ error: err instanceof Error ? err.message : "Unexpected error" }, { status: 500 });
}
export const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });
/** Same-origin check for state-changing requests (CSRF defence for a locally exposed port). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("host");
  try { return new URL(origin).host === host; } catch { return false; }
}
