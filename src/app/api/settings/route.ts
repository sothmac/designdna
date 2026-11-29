import { NextResponse } from "next/server";
import { getSetting, setSetting } from "@/database/analyses";
import { AppSettingsSchema } from "@/lib/settings";
import { fail, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({ settings: AppSettingsSchema.parse(getSetting("app", {})) });
}
export async function PUT(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  try { const s = AppSettingsSchema.parse(await req.json()); setSetting("app", s); return NextResponse.json({ settings: s }); } catch (e) { return fail(e); }
}
