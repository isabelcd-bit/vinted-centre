import { Item } from "./types";
import { ItemInputLike } from "./csv-types";
import { createItem, getItem, updateItem } from "./items";
import { getDb, uid, todayIso } from "./db";

const HEADERS: Record<string, string> = {
  id: "id", "internal id": "id", vinted_id: "vinted_id", "vinted id": "vinted_id", "listing id": "vinted_id",
  name: "name", title: "name", "item name": "name",
  description: "description", desc: "description",
  keywords: "keywords", hashtags: "hashtags",
  category: "category", brand: "brand", size: "size", colour: "colour", color: "colour",
  material: "material", style: "style", condition: "condition", flaws: "flaws",
  "purchase price": "purchase_price", "original price": "purchase_price", cost: "purchase_price",
  "purchase date": "purchase_date",
  "listing price": "listing_price", price: "listing_price", "current price": "current_price",
  "min price": "min_price", "minimum price": "min_price",
  "date listed": "date_listed", listed: "date_listed", "date sold": "date_sold", sold: "date_sold",
  "sale price": "sale_price", fees: "fees", "packaging cost": "packaging_cost", packaging: "packaging_cost",
  "other costs": "other_costs", "net profit": "net_profit",
  "listing url": "listing_url", url: "listing_url",
  "order ref": "order_ref", "buyer ref": "order_ref", "shipping status": "shipping_status",
  notes: "notes", platform: "platform", status: "status",
};

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cur: string[] = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { cur.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cur.push(field); field = "";
      if (cur.length > 1 || cur[0] !== "") rows.push(cur);
      cur = [];
    } else field += c;
  }
  if (field !== "" || cur.length) { cur.push(field); rows.push(cur); }
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/^﻿/, ""));
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {};
    head.forEach((h, i) => { o[h] = (r[i] ?? "").trim(); });
    return o;
  });
}

const NUM_FIELDS = new Set(["purchase_price", "listing_price", "current_price", "min_price", "sale_price", "fees", "packaging_cost", "other_costs", "net_profit"]);
const DATE_FIELDS = new Set(["purchase_date", "date_listed", "date_sold"]);

export function rowToItemInput(row: Record<string, string>): ItemInputLike {
  const out: Record<string, unknown> = {};
  for (const [h, raw] of Object.entries(row)) {
    const key = HEADERS[h];
    if (!key || raw === "") continue;
    if (NUM_FIELDS.has(key)) {
      const n = Number(raw.replace(/[^0-9.,-]/g, "").replace(",", "."));
      if (!Number.isNaN(n)) out[key] = n;
    } else if (DATE_FIELDS.has(key)) {
      const d = raw.match(/\d{4}-\d{2}-\d{2}/) || raw.match(/\d{2}\/\d{2}\/\d{4}/);
      if (d) {
        let v = d[0];
        if (v.includes("/")) { const [dd, mm, yy] = v.split("/"); v = `${yy}-${mm}-${dd}`; }
        out[key] = v;
      }
    } else out[key] = raw;
  }
  if (out.current_price == null && out.listing_price != null) out.current_price = out.listing_price;
  if (!out.status) out.status = out.date_sold ? "completed" : out.date_listed ? "listed" : "draft";
  return out as ItemInputLike;
}

export interface ImportResult { created: number; updated: number; skipped: number; errors: string[] }

export function importRows(rows: Record<string, string>[]): ImportResult {
  const res: ImportResult = { created: 0, updated: 0, skipped: 0, errors: [] };
  for (const row of rows) {
    try {
      const input = rowToItemInput(row);
      if (!input.name && !input.vinted_id) { res.skipped++; continue; }
      const raw = input as Record<string, unknown>;
      let existing = null;
      if (input.vinted_id) existing = getDb_findByVinted(String(input.vinted_id));
      if (!existing && raw.id) existing = getItem(String(raw.id));
      if (existing) {
        const { id: _omit, ...rest } = raw;
        updateItem(existing.id, rest as ItemInputLike);
        res.updated++;
      } else {
        createItem({ ...input, id: raw.id ? String(raw.id) : undefined });
        res.created++;
      }
    } catch (e) {
      res.errors.push((e as Error).message.slice(0, 120));
    }
  }
  return res;
}

function getDb_findByVinted(vintedId: string) {
  return getDb().prepare("SELECT * FROM items WHERE vinted_id=?").get(vintedId) as Item | undefined;
}

const EXPORT_COLS: [string, string][] = [
  ["id", "id"], ["vinted_id", "vinted_id"], ["name", "name"], ["description", "description"],
  ["keywords", "keywords"], ["hashtags", "hashtags"], ["category", "category"], ["brand", "brand"],
  ["size", "size"], ["colour", "colour"], ["material", "material"], ["style", "style"],
  ["condition", "condition"], ["flaws", "flaws"], ["purchase_price", "purchase_price"],
  ["purchase_date", "purchase_date"], ["listing_price", "listing_price"], ["current_price", "current_price"],
  ["min_price", "min_price"], ["date_listed", "date_listed"], ["date_sold", "date_sold"],
  ["sale_price", "sale_price"], ["fees", "fees"], ["packaging_cost", "packaging_cost"],
  ["other_costs", "other_costs"], ["net_profit", "net_profit"], ["listing_url", "listing_url"],
  ["order_ref", "order_ref"], ["shipping_status", "shipping_status"], ["notes", "notes"],
  ["platform", "platform"], ["status", "status"], ["created_at", "created_at"], ["updated_at", "updated_at"],
];

export function toCsv(items: Item[]): string {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [EXPORT_COLS.map(([, h]) => esc(h)).join(",")];
  for (const it of items) {
    lines.push(EXPORT_COLS.map(([k]) => esc((it as unknown as Record<string, unknown>)[k])).join(","));
  }
  return lines.join("\n");
}

export function today(): string { return todayIso(); }
export { uid };
