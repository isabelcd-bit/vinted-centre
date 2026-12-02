import { getDb, uid, nowIso, todayIso, logActivity, recomputeNet } from "./db";
import { Item, Photo, PriceHistoryEntry, parseJson } from "./types";

export interface ItemFilters {
  q?: string;
  status?: string; // comma separated or single; empty = all active
  category?: string;
  brand?: string;
  platform?: string;
  minPrice?: number;
  maxPrice?: number;
  listedBefore?: string;
  sort?: string; // newest, oldest, price_asc, price_desc, name, days_listed_desc
  includeArchived?: boolean;
}

const SORTS: Record<string, string> = {
  newest: "i.created_at DESC",
  oldest: "i.created_at ASC",
  price_asc: "i.current_price ASC",
  price_desc: "i.current_price DESC",
  name: "i.name COLLATE NOCASE ASC",
  days_listed_desc: "i.date_listed ASC",
  updated: "i.updated_at DESC",
};

export function listItems(f: ItemFilters = {}) {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (!f.includeArchived) where.push("i.status != 'archived'");
  if (f.status) {
    const statuses = f.status.split(",").map((s) => s.trim()).filter(Boolean);
    if (statuses.length) {
      where.push(`i.status IN (${statuses.map(() => "?").join(",")})`);
      params.push(...statuses);
    }
  }
  if (f.category) { where.push("i.category = ?"); params.push(f.category); }
  if (f.brand) { where.push("i.brand = ?"); params.push(f.brand); }
  if (f.platform) { where.push("i.platform = ?"); params.push(f.platform); }
  if (f.minPrice != null) { where.push("COALESCE(i.current_price, i.listing_price, 0) >= ?"); params.push(f.minPrice); }
  if (f.maxPrice != null) { where.push("COALESCE(i.current_price, i.listing_price, 0) <= ?"); params.push(f.maxPrice); }
  if (f.listedBefore) { where.push("(i.date_listed IS NULL OR i.date_listed <= ?)"); params.push(f.listedBefore); }
  if (f.q) {
    const like = `%${f.q}%`;
    where.push("(i.name LIKE ? OR i.description LIKE ? OR i.brand LIKE ? OR i.category LIKE ? OR i.keywords LIKE ? OR i.vinted_id LIKE ? OR i.notes LIKE ?)");
    params.push(like, like, like, like, like, like, like);
  }
  const order = SORTS[f.sort || "updated"] || SORTS.updated;
  const sql = `
    SELECT i.*,
      (SELECT p.id FROM photos p WHERE p.item_id = i.id AND p.is_cover = 1 ORDER BY p.position LIMIT 1) AS cover_from_cover,
      (SELECT p.id FROM photos p WHERE p.item_id = i.id ORDER BY p.is_cover DESC, p.position ASC LIMIT 1) AS cover_first
    FROM items i
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY ${order}
  `;
  const rows = db.prepare(sql).all(...params) as (Item & { cover_from_cover: string | null; cover_first: string | null })[];
  return rows.map((r) => ({ ...r, cover_photo_id: r.cover_from_cover || r.cover_first || r.cover_photo_id }));
}

export function getItem(id: string): Item | undefined {
  return getDb().prepare("SELECT * FROM items WHERE id=?").get(id) as Item | undefined;
}

export function getPhotos(itemId: string | null): Photo[] {
  if (itemId) return getDb().prepare("SELECT * FROM photos WHERE item_id=? ORDER BY position ASC, created_at ASC").all(itemId) as Photo[];
  return getDb().prepare("SELECT * FROM photos WHERE item_id IS NULL ORDER BY created_at ASC").all() as Photo[];
}

export function getPhoto(id: string): Photo | undefined {
  return getDb().prepare("SELECT * FROM photos WHERE id=?").get(id) as Photo | undefined;
}

export function getPriceHistory(itemId: string): PriceHistoryEntry[] {
  return getDb().prepare("SELECT * FROM price_history WHERE item_id=? ORDER BY date DESC, id DESC").all(itemId) as PriceHistoryEntry[];
}

export type ItemInput = Partial<Omit<Item, "created_at" | "updated_at">> & { price_source?: string };

export function createItem(input: ItemInput): Item {
  const db = getDb();
  const id = input.id || uid();
  const ts = nowIso();
  const row = { ...blankItem(), ...input, id, created_at: ts, updated_at: ts };
  recomputeNet(row);
  db.prepare(`
    INSERT INTO items (id, vinted_id, name, description, keywords, hashtags, category, brand, size, colour,
      material, style, condition, flaws, purchase_price, purchase_date, listing_price, current_price, min_price,
      date_listed, date_sold, sale_price, fees, packaging_cost, other_costs, net_profit, listing_url, order_ref,
      shipping_status, notes, platform, status, ai_detected, listing_json, cover_photo_id, created_at, updated_at)
    VALUES (@id, @vinted_id, @name, @description, @keywords, @hashtags, @category, @brand, @size, @colour,
      @material, @style, @condition, @flaws, @purchase_price, @purchase_date, @listing_price, @current_price, @min_price,
      @date_listed, @date_sold, @sale_price, @fees, @packaging_cost, @other_costs, @net_profit, @listing_url, @order_ref,
      @shipping_status, @notes, @platform, @status, @ai_detected, @listing_json, @cover_photo_id, @created_at, @updated_at)
  `).run(row);
  if (row.current_price != null) addPriceHistory(id, row.current_price, "initial", todayIso());
  logActivity(id, "created", { name: row.name, status: row.status });
  return getItem(id)!;
}

function blankItem(): Item {
  return {
    id: "", vinted_id: null, name: "", description: "", keywords: "", hashtags: "",
    category: "", brand: "", size: "", colour: "", material: "", style: "",
    condition: "", flaws: "", purchase_price: null, purchase_date: null,
    listing_price: null, current_price: null, min_price: null, date_listed: null,
    date_sold: null, sale_price: null, fees: null, packaging_cost: null,
    other_costs: null, net_profit: null, listing_url: null, order_ref: null,
    shipping_status: "", notes: "", platform: "vinted", status: "to_photograph",
    ai_detected: null, listing_json: null, cover_photo_id: null, created_at: "", updated_at: "",
  };
}

const EDITABLE = new Set(Object.keys(blankItem()).filter((k) => !["id", "created_at", "updated_at"].includes(k)));

export function updateItem(id: string, patch: ItemInput): Item | undefined {
  const existing = getItem(id);
  if (!existing) return undefined;
  const db = getDb();
  const merged: Item = { ...existing, ...patch, id, updated_at: nowIso() };
  // status side effects
  if (patch.status && patch.status !== existing.status) {
    if (patch.status === "listed" && !merged.date_listed) merged.date_listed = todayIso();
    if (patch.status === "sold" && !merged.date_sold) merged.date_sold = todayIso();
    logActivity(id, "status", { from: existing.status, to: patch.status });
  }
  if (patch.current_price != null && patch.current_price !== existing.current_price) {
    addPriceHistory(id, patch.current_price, patch.price_source as string || "manual", todayIso());
  }
  recomputeNet(merged);
  const cols = Object.keys(merged).filter((k) => EDITABLE.has(k));
  const sql = `UPDATE items SET ${cols.map((c) => `${c}=@${c}`).join(", ")}, updated_at=@updated_at WHERE id=@id`;
  // pass only real columns (node:sqlite rejects unknown named parameters)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clean: Record<string, any> = { id, updated_at: merged.updated_at };
  for (const c of cols) clean[c] = (merged as unknown as Record<string, unknown>)[c];
  db.prepare(sql).run(clean);
  return getItem(id);
}

export function deleteItem(id: string): boolean {
  const db = getDb();
  const photos = db.prepare("SELECT filename FROM photos WHERE item_id=?").all(id) as { filename: string }[];
  const info = db.prepare("DELETE FROM items WHERE id=?").run(id);
  logActivity(id, "deleted");
  return info.changes > 0;
}

export function addPriceHistory(itemId: string, price: number, source: string, date?: string) {
  getDb().prepare("INSERT INTO price_history(item_id, price, date, source) VALUES (?,?,?,?)")
    .run(itemId, price, date || todayIso(), source);
}

export function attachPhotosToItem(itemId: string, photoIds: string[]) {
  const db = getDb();
  const upd = db.prepare("UPDATE photos SET item_id=?, position=? WHERE id=?");
  photoIds.forEach((pid, i) => upd.run(itemId, i, pid));
  const item = getItem(itemId);
  if (item && !item.cover_photo_id) {
    const first = db.prepare("SELECT id FROM photos WHERE item_id=? ORDER BY position ASC LIMIT 1").get(itemId) as { id: string } | undefined;
    if (first) db.prepare("UPDATE photos SET is_cover=1 WHERE id=?").run(first.id);
  }
}

export function itemToPlain(item: Item) {
  return {
    ...item,
    ai_detected: parseJson(item.ai_detected, null),
    listing_json: parseJson(item.listing_json, null),
  };
}
