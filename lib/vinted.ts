import AdmZip from "adm-zip";
import { createItem, updateItem } from "./items";
import { getDb } from "./db";
import { Item } from "./types";

// ---------------------------------------------------------------------------
// Vinted integration reality (as of research):
//  - No public API for personal sellers. "Vinted Pro Integrations" is allowlist-
//    only for registered Pro businesses.
//  - The internal web/app API is undocumented, protected by DataDome + TLS
//    fingerprinting + rate limits, and Vinted's ToS prohibits scraping /
//    reverse engineering. We deliberately do NOT use it.
//  - Legitimate data sources we DO support:
//      1. GDPR "Download your data" ZIP (Profile -> Settings -> Privacy ->
//         Download your data) — contains listings, photos, sales history.
//      2. Public listing page metadata (Open Graph / JSON-LD) for a single
//         URL the user pastes — one-off fetch of their own public listing.
//      3. Manual CSV/JSON import.
//  This module is the adapter point: a future official integration can be
//  added here without touching the rest of the app.
// ---------------------------------------------------------------------------

export interface UrlImport {
  vinted_id: string | null;
  name: string;
  description: string;
  price: number | null;
  currency: string | null;
  image_url: string | null;
  listing_url: string;
  extra: Record<string, string>;
}

function metaTag(html: string, key: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]+content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "i");
  return (html.match(re)?.[1] || html.match(re2)?.[1] || null)?.trim() || null;
}

export function extractVintedId(url: string): string | null {
  const m = url.match(/vinted\.[a-z.]+\/items\/(\d+)/i) || url.match(/\/items\/(\d+)/i);
  return m ? m[1] : null;
}

export async function importFromUrl(url: string): Promise<UrlImport> {
  if (!/^https:\/\/(www\.)?vinted\.[a-z.]+\//i.test(url)) {
    throw new Error("URL must be a vinted.* listing page (e.g. https://www.vinted.pt/items/123456789-...)");
  }
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; VintedCommandCentre/1.0; personal single-user fetch)",
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Could not fetch listing page (HTTP ${res.status}). The listing may be private/sold, or Vinted blocked the request.`);
  const html = await res.text();
  const name = metaTag(html, "og:title") || metaTag(html, "twitter:title") || "";
  const description = metaTag(html, "og:description") || metaTag(html, "description") || "";
  const image = metaTag(html, "og:image") || metaTag(html, "twitter:image") || null;
  let price: number | null = null;
  let currency: string | null = null;
  const p = metaTag(html, "product:price:amount") || metaTag(html, "og:price:amount");
  const c = metaTag(html, "product:price:currency") || metaTag(html, "og:price:currency");
  if (p) { const n = Number(p.replace(",", ".")); if (!Number.isNaN(n)) price = n; currency = c; }
  // JSON-LD Product (present on item pages: name, description, image, brand, offers.price)
  let brand = "";
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (ld) {
    try {
      const j = JSON.parse(ld[1]);
      const offer = j?.offers || j?.item?.offers;
      if (offer) {
        const n = Number(String(offer.price ?? offer.lowPrice ?? "").replace(",", "."));
        if (price == null && !Number.isNaN(n)) price = n;
        currency = currency || offer.priceCurrency || null;
      }
      const b = j?.brand?.name || j?.brand;
      if (typeof b === "string") brand = b;
      if (!image && typeof j?.image === "string") {
        // image is set below from og; keep JSON-LD as fallback
      }
      if (!description && typeof j?.description === "string") {
        // already set from og:description normally
      }
    } catch { /* ignore */ }
  }
  return {
    vinted_id: extractVintedId(url),
    name: name.replace(/\s*\|\s*Vinted\s*$/i, "").trim(),
    description: description.trim(),
    price, currency, image_url: image, listing_url: url,
    extra: { brand },
  };
}

// ---------------------------------------------------------------------------
// GDPR "Download your data" ZIP import (best-effort, structure varies).
// Scans every .json/.csv/.jsonl inside the archive for objects that look like
// listings (title/name + price) or sales.
// ---------------------------------------------------------------------------

export interface GdprImportResult {
  created: number; updated: number; scanned: number; notes: string[];
}

function* walkJson(value: unknown, out: Record<string, unknown>[], depth = 0): Generator<Record<string, unknown>> {
  if (depth > 8 || value == null) return;
  if (Array.isArray(value)) { for (const v of value) yield* walkJson(v, out, depth + 1); return; }
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    out.push(o);
    yield o;
    for (const v of Object.values(o)) yield* walkJson(v, out, depth + 1);
  }
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") { const n = Number(v.replace(/[^0-9.,-]/g, "").replace(",", ".")); return Number.isNaN(n) ? null : n; }
  return null;
}

function pickStr(o: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) { const v = o[k]; if (typeof v === "string" && v.trim()) return v.trim(); }
  return "";
}

export function importGdprZip(buffer: Buffer): GdprImportResult {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries().filter((e) => !e.isDirectory && /\.(json|jsonl|csv|txt)$/i.test(e.entryName));
  const res: GdprImportResult = { created: 0, updated: 0, scanned: entries.length, notes: [] };
  const db = getDb();
  const findByVinted = db.prepare("SELECT * FROM items WHERE vinted_id=?");

  for (const e of entries) {
    let text = "";
    try { text = e.getData().toString("utf8"); } catch { continue; }
    if (e.entryName.endsWith(".csv")) {
      res.notes.push(`${e.entryName}: CSV inside ZIP — use the CSV import on the Settings page for full control.`);
      continue;
    }
    const lines = e.entryName.endsWith(".jsonl") ? text.split(/\r?\n/) : [text];
    for (const line of lines) {
      if (!line.trim()) continue;
      let data: unknown;
      try { data = JSON.parse(line); } catch { continue; }
      const objs: Record<string, unknown>[] = [];
      for (const o of walkJson(data, objs)) { /* collected */ }
      for (const o of objs) {
        const title = pickStr(o, ["title", "name", "item_title", "label"]);
        const price = num(o.price) ?? num(o.amount) ?? num(o.sale_price) ?? num(o["price_amount"]);
        const vid = pickStr(o, ["id", "item_id", "listing_id"]) || (typeof o.id === "number" ? String(o.id) : "");
        if (!title && price == null) continue;
        if (!title) continue;
        const sold = pickStr(o, ["status", "state"]).toLowerCase().includes("sold") || num(o.sale_price) != null || pickStr(o, ["sold_at", "date_sold"]) !== "";
        const existing = vid ? (findByVinted.get(vid) as Item | undefined) : undefined;
        const input = {
          vinted_id: vid || null,
          name: title.slice(0, 200),
          description: pickStr(o, ["description", "desc"]),
          listing_url: pickStr(o, ["url", "link", "share_url"]) || (vid ? `https://www.vinted.pt/items/${vid}` : null),
          listing_price: price,
          current_price: price,
          status: sold ? "sold" : "listed",
          date_sold: sold ? (pickStr(o, ["sold_at", "date_sold"]) || null) : null,
          sale_price: sold ? (num(o.sale_price) ?? price) : null,
          platform: "vinted",
        };
        if (existing) { updateItem(existing.id, input); res.updated++; }
        else {
          try { createItem(input); res.created++; } catch { /* dup */ }
        }
      }
    }
  }
  if (res.created + res.updated === 0) {
    res.notes.push("No recognisable listing records found. If the ZIP contains CSV files, import them via Settings -> Import CSV.");
  }
  return res;
}
