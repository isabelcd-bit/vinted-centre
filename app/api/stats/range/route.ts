import { NextRequest, NextResponse } from "next/server";
import { rangeStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const now = new Date();
  const defFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const defTo = now.toISOString().slice(0, 10);
  const from = sp.get("from") || defFrom;
  const to = sp.get("to") || defTo;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return NextResponse.json({ error: "from/to must be YYYY-MM-DD" }, { status: 400 });
  }
  return NextResponse.json(rangeStats(from, to));
}
