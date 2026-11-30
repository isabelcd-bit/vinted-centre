import crypto from "crypto";
import { getDb, logActivity, nowIso, todayIso } from "./db";
import { createItem, getItem, updateItem, getPhotos } from "./items";
import { storeUpload } from "./photos";
import { Item } from "./types";

// ---------------------------------------------------------------------------
// Sync receiver for the Chrome extension (browser-assisted, user's own
// logged-in session on an always-on machine). Payload comes from the
// extension over loopback with a shared SYNC_TOKEN.
// ---------------------------------------------------------------------------

export interface SyncedItem {
  id: string | number;
  title?: string;
  description?: string;
  price?: number | null;
  currency?: string | null;
  status?: string; // 'active' | 'reserved' | 'sold' | 'hidden' | ...
  url?: string;
  photos?: string[];
  brand?: string;
  size?: string;
  condition?: string;
  category?: string;
  colour?: string;
  uploaded_at?: string;
  sold_at?: string;
  sale_price?: number | null;
  order_id?: string;
  favourite_count?: number | null;
  views?: number | null;
}

export interface SyncPayload {
  source?: string;
  collectedAt?: string;
  user?: string;
  items?: SyncedItem[];
  notes?: string[];
}

export function syncTokenConfigured(): boolean {
  return Boolean(process.env.SYNC_TOKEN);
}

export function checkSyncToken(token: string | null): boolean {
  const expected = process.env.SYNC_TOKEN;
  if (!expected) return true; // no token configured -> only safe behind APP_PASSWORD/localhost
  if (!token) return false;
  const a = crypto.createHash("sha256").update(token).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

const STATUS_MAP: Record<string, string> = {
  active: "listed",
  listed: "listed",
  reserved: "reserved",
  sold: "sold",
  hidden: "draft",
  draft: "draft",
  deleted: "archived",
};

function mapStatus(s?: string): string | undefined {
  if (!s) return undefined;
  return STATUS_MAP[s.toLowerCase()] || undefined;
}

function findByVinted(vintedId: string): Item | undefined {
  return getDb().prepare("SELECT * FROM items WHERE vinted_id=?").get(vintedId) as Item | undefined;
}

async function downloadPhotoIfNew(url: string, itemId: string): Promise<boolean> {
  const db = getDb();
  const exists = db.prepare("SELECT id FROM photos WHERE remote_url=?").get(url);
  if (exists) return false;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VintedCommandCentre/1.0)" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2000) return false;
    const photo = await storeUpload(buf, url.split("/").pop() || "photo.webp", itemId);
    db.prepare("UPDATE photos SET remote_url=? WHERE id=?").run(url, photo.id);
    const item = getItem(itemId);
    if (item && !item.cover_photo_id) {
      db.prepare("UPDATE photos SET is_cover=1 WHERE id=?").run(photo.id);
    }
    return true;
  } catch {
    return false;
  }
}

export async function applySync(payload: SyncPayload): Promise<{
  created: number; updated: number; priceChanges: number; statusChanges: number; newSales: number; photosAdded: number; errors: string[];
}> {
  const res = { created: 0, updated: 0, priceChanges: 0, statusChanges: 0, newSales: 0, photosAdded: 0, errors: [] as string[] };
  const items = Array.isArray(payload.items) ? payload.items : [];
  for (const raw of items) {
    try {
      const vid = String(raw.id ?? "").trim();
      if (!vid) continue;
      const price = raw.price != null ? Number(raw.price) : null;
      const status = mapStatus(raw.status);
      const existing = findByVinted(vid);
      if (!existing) {
        const item = createItem({
          vinted_id: vid,
          name: (raw.title || `Vinted ${vid}`).slice(0, 200),
          description: raw.description || "",
          brand: raw.brand || "",
          size: raw.size || "",
          condition: raw.condition || "",
          category: raw.category || "",
          colour: raw.colour || "",
          listing_price: price,
          current_price: price,
          min_price: null,
          listing_url: raw.url || `https://www.vinted.pt/items/${vid}`,
          date_listed: raw.uploaded_at ? raw.uploaded_at.slice(0, 10) : todayIso(),
          status: status || "listed",
          platform: "vinted",
          order_ref: raw.order_id || null,
        });
        if (status === "sold") {
          updateItem(item.id, {
            status: "sold",
            date_sold: raw.sold_at ? raw.sold_at.slice(0, 10) : todayIso(),
            sale_price: raw.sale_price ?? price,
            order_ref: raw.order_id || null,
          });
          res.newSales++;
        }
        for (const u of raw.photos || []) if (await downloadPhotoIfNew(u, item.id)) res.photosAdded++;
        res.created++;
      } else {
        const patch: Record<string, unknown> = {};
        if (raw.title && raw.title !== existing.name && !existing.name) patch.name = raw.title.slice(0, 200);
        if (raw.description && !existing.description) patch.description = raw.description;
        if (raw.brand && !existing.brand) patch.brand = raw.brand;
        if (raw.size && !existing.size) patch.size = raw.size;
        if (raw.condition && !existing.condition) patch.condition = raw.condition;
        if (raw.url && !existing.listing_url) patch.listing_url = raw.url;
        if (price != null && price !== existing.current_price) {
          patch.current_price = price;
          patch.price_source = "vinted_sync";
          res.priceChanges++;
        }
        if (status && status !== existing.status) {
          patch.status = status;
          res.statusChanges++;
          if (status === "sold") {
            patch.date_sold = raw.sold_at ? raw.sold_at.slice(0, 10) : todayIso();
            if (existing.sale_price == null) patch.sale_price = raw.sale_price ?? price;
            if (raw.order_id) patch.order_ref = raw.order_id;
            if (existing.status !== "sold") res.newSales++;
          }
        }
        if (Object.keys(patch).length) {
          updateItem(existing.id, patch as never);
          res.updated++;
        }
        for (const u of raw.photos || []) {
          if (await downloadPhotoIfNew(u, existing.id)) res.photosAdded++;
        }
      }
    } catch (e) {
      res.errors.push(`${raw.id}: ${(e as Error).message.slice(0, 100)}`);
    }
  }
  logActivity(null, "vinted_sync", {
    source: payload.source || "extension",
    collectedAt: payload.collectedAt || nowIso(),
    user: payload.user,
    items: items.length,
    ...res,
    notes: payload.notes || [],
  });
  return res;
}

export function lastSyncInfo(): Record<string, unknown> {
  const row = getDb()
    .prepare("SELECT detail, created_at FROM activity WHERE action='vinted_sync' ORDER BY id DESC LIMIT 1")
    .get() as { detail: string; created_at: string } | undefined;
  if (!row) return { lastSync: null };
  try {
    return { lastSync: row.created_at, ...JSON.parse(row.detail) };
  } catch {
    return { lastSync: row.created_at };
  }
}
