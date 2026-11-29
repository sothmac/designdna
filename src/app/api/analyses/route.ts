import { NextResponse } from "next/server";
import { z } from "zod";
import { listAnalyses } from "@/database/analyses";
import { startAnalysis } from "@/lib/analysis-service";
import { AnalysisSettingsSchema } from "@/schemas/common";
import { fail, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ analyses: listAnalyses() });
}

const Body = z.object({ url: z.string().min(1).max(2048), settings: AnalysisSettingsSchema.partial().optional() });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  try {
    const body = Body.parse(await req.json());
    let url = body.url.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`; // bare "example.com" → https; any other scheme is validated (and rejected) by the validator
    const row = await startAnalysis(url, body.settings ?? {});
    return NextResponse.json({ id: row.id }, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
