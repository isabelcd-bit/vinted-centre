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
      const insItem = db.prepare(`INSERT INTO items (id, vinted_id, name, description, keywords, hashtags, category, brand, size, colour,
        material, style, condition, flaws, purchase_price, purchase_date, listing_price, current_price, min_price,
        date_listed, date_sold, sale_price, fees, packaging_cost, other_costs, net_profit, listing_url, order_ref,
        shipping_status, notes, platform, status, ai_detected, listing_json, cover_photo_id, created_at, updated_at)
        VALUES (@id, @vinted_id, @name, @description, @keywords, @hashtags, @category, @brand, @size, @colour,
        @material, @style, @condition, @flaws, @purchase_price, @purchase_date, @listing_price, @current_price, @min_price,
        @date_listed, @date_sold, @sale_price, @fees, @packaging_cost, @other_costs, @net_profit, @listing_url, @order_ref,
        @shipping_status, @notes, @platform, @status, @ai_detected, @listing_json, @cover_photo_id, @created_at, @updated_at)`);
      for (const it of body.items) insItem.run(it);
      const insPhoto = db.prepare(`INSERT INTO photos (id, item_id, filename, original_filename, is_edited, edits, position, is_cover, width, height, created_at)
        VALUES (@id, @item_id, @filename, @original_filename, @is_edited, @edits, @position, @is_cover, @width, @height, @created_at)`);
      for (const p of body.photos || []) insPhoto.run(p);
      const insPh = db.prepare("INSERT INTO price_history (id, item_id, price, date, source) VALUES (@id, @item_id, @price, @date, @source)");
      for (const p of body.price_history || []) insPh.run(p);
      const insSet = db.prepare("INSERT INTO settings (key, value) VALUES (@key, @value)");
      for (const s of body.settings || []) insSet.run(s);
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
