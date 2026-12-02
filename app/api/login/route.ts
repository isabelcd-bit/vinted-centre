import { NextRequest, NextResponse } from "next/server";
import { checkPassword, setSessionCookie, authEnabled } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authEnabled()) return NextResponse.json({ ok: true, auth: false });
  const body = await req.json().catch(() => ({}));
  if (checkPassword(String(body.password || ""))) {
    setSessionCookie();
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: false, error: "Wrong password" }, { status: 401 });
}
