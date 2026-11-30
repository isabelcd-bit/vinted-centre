import { NextRequest, NextResponse } from "next/server";
import { parseCsv, importRows } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "file required" }, { status: 400 });
    const text = await file.text();
    const rows = parseCsv(text);
    if (!rows.length) return NextResponse.json({ error: "No rows parsed" }, { status: 400 });
    const result = importRows(rows);
    return NextResponse.json({ ...result, rows: rows.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
