import { NextRequest, NextResponse } from "next/server";
import { importFromUrl } from "@/lib/vinted";
import { createItem, getItem, updateItem } from "@/lib/items";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// body: { url, save?: boolean } — imports public metadata of a single listing URL.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const url = String(body.url || "").trim();
    if (!url) return NextResponse.json({ error: "url required" }, { status: 400 });
    const data = await importFromUrl(url);
    if (body.save) {
      const existing = data.vinted_id
        ? (getDb().prepare("SELECT * FROM items WHERE vinted_id=?").get(data.vinted_id) as never)
        : undefined;
      const input = {
        vinted_id: data.vinted_id,
        name: data.name || `Vinted item ${data.vinted_id ?? ""}`,
        description: data.description,
        listing_price: data.price,
        current_price: data.price,
        listing_url: data.listing_url,
        status: "listed",
        platform: "vinted",
      };
      if (existing) updateItem((existing as { id: string }).id, input);
      else createItem(input);
    }
    return NextResponse.json({ data });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
