import { NextRequest, NextResponse } from "next/server";
import { getDb, logActivity } from "@/lib/db";

export const dynamic = "force-dynamic";

// Full JSON backup restore. Replaces items/photos/price_history/settings.
// Destructive — the UI asks for confirmation.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body?.app !== "vinted-command-centre" || !Array.isArray(body.items)) {
      return NextResponse.json({ error: "Not a VCC backup file" }, { status: 400 });
    }
    const db = getDb();
    db.exec("BEGIN");
    try {
      db.exec("DELETE FROM activity");
      db.exec("DELETE FROM price_history");
      db.exec("DELETE FROM photos");
      db.exec("DELETE FROM items");
      db.exec("DELETE FROM settings");
      // node:sqlite requires every named parameter to be present — fill missing keys with null
      const fill = (row: Record<string, unknown>, keys: string[]) => {
        const o: Record<string, unknown> = {};
        for (const k of keys) o[k] = row[k] ?? null;
        return o;
      };
      const ITEM_KEYS = ["id","vinted_id","name","description","keywords","hashtags","category","brand","size","colour","material","style","condition","flaws","purchase_price","purchase_date","listing_price","current_price","min_price","date_listed","date_sold","sale_price","fees","packaging_cost","other_costs","net_profit","listing_url","order_ref","shipping_status","notes","platform","status","ai_detected","listing_json","cover_photo_id","created_at","updated_at"];
      const PHOTO_KEYS = ["id","item_id","filename","original_filename","is_edited","edits","position","is_cover","width","height","remote_url","created_at"];
      const PH_KEYS = ["id","item_id","price","date","source"];
      const insItem = db.prepare(`INSERT INTO items (${ITEM_KEYS.join(",")}) VALUES (${ITEM_KEYS.map((k) => "@" + k).join(",")})`);
      for (const it of body.items) insItem.run(fill(it, ITEM_KEYS));
      const insPhoto = db.prepare(`INSERT INTO photos (${PHOTO_KEYS.join(",")}) VALUES (${PHOTO_KEYS.map((k) => "@" + k).join(",")})`);
      for (const p of body.photos || []) insPhoto.run(fill(p, PHOTO_KEYS));
      const insPh = db.prepare(`INSERT INTO price_history (${PH_KEYS.join(",")}) VALUES (${PH_KEYS.map((k) => "@" + k).join(",")})`);
      for (const p of body.price_history || []) insPh.run(fill(p, PH_KEYS));
      const insSet = db.prepare("INSERT INTO settings (key, value) VALUES (@key, @value)");
      for (const s of body.settings || []) insSet.run(fill(s, ["key", "value"]));
      db.exec("COMMIT");
      logActivity(null, "restore", { items: body.items.length });
      return NextResponse.json({ ok: true, items: body.items.length });
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
