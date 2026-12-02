import { NextRequest, NextResponse } from "next/server";
import { getItem, updateItem, deleteItem, getPhotos } from "@/lib/items";
import { deletePhotoFile } from "@/lib/photos";
import { getDb, logActivity } from "@/lib/db";

export const dynamic = "force-dynamic";

// body: { ids: string[], action: 'set_status'|'delete'|'set_price'|'set_min_price', value?: unknown, percent?: number }
export async function POST(req: NextRequest) {
  const body = await req.json();
  const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
  if (!ids.length) return NextResponse.json({ error: "No ids" }, { status: 400 });
  const results = { done: 0, failed: 0 };
  for (const id of ids) {
    const item = getItem(id);
    if (!item) { results.failed++; continue; }
    try {
      if (body.action === "set_status") {
        updateItem(id, { status: String(body.value) });
      } else if (body.action === "set_price") {
        const p = Number(body.value);
        if (!Number.isNaN(p)) updateItem(id, { current_price: p, price_source: "bulk" } as never);
      } else if (body.action === "set_price_percent") {
        const pct = Number(body.percent ?? -10);
        const base = item.current_price ?? item.listing_price;
        if (base != null) {
          const np = Math.max(0.5, Math.round(base * (1 + pct / 100) * 100) / 100);
          updateItem(id, { current_price: np, price_source: "bulk_reduction" } as never);
        }
      } else if (body.action === "set_min_price") {
        const p = Number(body.value);
        if (!Number.isNaN(p)) updateItem(id, { min_price: p });
      } else if (body.action === "delete") {
        const photos = getPhotos(id);
        deleteItem(id);
        for (const p of photos) deletePhotoFile(p);
        getDb().prepare("DELETE FROM photos WHERE item_id=?").run(id);
      }
      results.done++;
    } catch { results.failed++; }
  }
  logActivity(null, "bulk", { action: body.action, ids: ids.length, results });
  return NextResponse.json(results);
}
