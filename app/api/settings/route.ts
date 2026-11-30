import { NextRequest, NextResponse } from "next/server";
import { getSetting, setSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

const KEYS = ["statuses", "categories", "conditions", "prefs", "style_profile"] as const;

export async function GET() {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) out[k] = getSetting(k, null);
  out.aiConfigured = Boolean(process.env.AI_API_KEY && process.env.AI_API_BASE);
  out.authEnabled = Boolean(process.env.APP_PASSWORD);
  out.currency = process.env.APP_CURRENCY || "EUR";
  return NextResponse.json(out);
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  for (const k of KEYS) {
    if (k in body) setSetting(k, body[k]);
  }
  return NextResponse.json({ ok: true });
}
