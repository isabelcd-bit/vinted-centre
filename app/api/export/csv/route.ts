import { NextRequest, NextResponse } from "next/server";
import { listItems } from "@/lib/items";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const items = listItems({
    q: sp.get("q") || undefined,
    status: sp.get("status") || undefined,
    includeArchived: true,
  });
  const csv = toCsv(items);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vinted-inventory-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
