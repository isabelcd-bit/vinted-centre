import fs from "fs";
import path from "path";
import crypto from "crypto";
// Use Node's built-in SQLite (node:sqlite, Node >= 22.5). No native modules to
// compile, so `npm install` works on any modern Node version (incl. Apple
// Silicon and new Node releases) without build tools.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, "app.db");
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(DATA_DIR, "uploads");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const uploadDir = UPLOAD_DIR;
export const dbPath = DB_PATH;

// Minimal better-sqlite3-compatible wrapper around DatabaseSync so the rest of
// the codebase keeps using prepare().run/get/all, exec() and pragma().
type Row = Record<string, unknown>;

class Stmt {
  private bare = false;
  constructor(private st: import("node:sqlite").StatementSync) {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private args(args: unknown[]): [any[], any] {
    if (args.length === 1 && typeof args[0] === "object" && args[0] !== null && !Array.isArray(args[0])) {
      if (!this.bare) {
        this.st.setAllowBareNamedParameters(true);
        this.bare = true;
      }
      return [[], args[0]];
    }
    return [args, undefined];
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run(...args: unknown[]): any {
    const [anon, named] = this.args(args);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return named ? this.st.run(...(anon as any[]), named) : this.st.run(...(anon as any[]));
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get(...args: unknown[]): any {
    const [anon, named] = this.args(args);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return named ? this.st.get(...(anon as any[]), named) : this.st.get(...(anon as any[]));
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  all(...args: unknown[]): any[] {
    const [anon, named] = this.args(args);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return named ? this.st.all(...(anon as any[]), named) : this.st.all(...(anon as any[]));
  }
}

export type Db = {
  exec(sql: string): void;
  pragma(s: string): void;
  prepare(sql: string): Stmt;
};

const globalRef = globalThis as unknown as { __vccDb?: Db };

function createDb(): Db {
  const d = new DatabaseSync(DB_PATH);
  const wrap: Db = {
    exec: (sql) => d.exec(sql),
    pragma: (s) => d.exec(`PRAGMA ${s}`),
    prepare: (sql) => new Stmt(d.prepare(sql)),
  };
  wrap.pragma("journal_mode = WAL");
  wrap.pragma("foreign_keys = ON");
  migrate(wrap);
  return wrap;
}

export function getDb(): Db {
  if (!globalRef.__vccDb) globalRef.__vccDb = createDb();
  return globalRef.__vccDb;
}

function migrate(db: Db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      vinted_id TEXT,
      name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '',
      hashtags TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL DEFAULT '',
      colour TEXT NOT NULL DEFAULT '',
      material TEXT NOT NULL DEFAULT '',
      style TEXT NOT NULL DEFAULT '',
      condition TEXT NOT NULL DEFAULT '',
      flaws TEXT NOT NULL DEFAULT '',
      purchase_price REAL,
      purchase_date TEXT,
      listing_price REAL,
      current_price REAL,
      min_price REAL,
      date_listed TEXT,
      date_sold TEXT,
      sale_price REAL,
      fees REAL,
      packaging_cost REAL,
      other_costs REAL,
      net_profit REAL,
      listing_url TEXT,
      order_ref TEXT,
      shipping_status TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL DEFAULT 'vinted',
      status TEXT NOT NULL DEFAULT 'to_photograph',
      ai_detected TEXT,
      listing_json TEXT,
      cover_photo_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
    CREATE INDEX IF NOT EXISTS idx_items_vinted ON items(vinted_id);
    CREATE INDEX IF NOT EXISTS idx_items_created ON items(created_at);

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      item_id TEXT,
      filename TEXT NOT NULL,
      original_filename TEXT NOT NULL DEFAULT '',
      is_edited INTEGER NOT NULL DEFAULT 0,
      edits TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      is_cover INTEGER NOT NULL DEFAULT 0,
      width INTEGER,
      height INTEGER,
      remote_url TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_photos_item ON photos(item_id, position);

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id TEXT NOT NULL,
      price REAL NOT NULL,
      date TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_ph_item ON price_history(item_id, date);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Migration: remote_url on photos (for synced Vinted CDN images)
  const cols = db.prepare("PRAGMA table_info(photos)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "remote_url")) {
    db.exec("ALTER TABLE photos ADD COLUMN remote_url TEXT");
  }

  // Seed default settings
  const hasStatuses = db.prepare("SELECT value FROM settings WHERE key='statuses'").get();
  if (!hasStatuses) {
    const ins = db.prepare("INSERT INTO settings(key, value) VALUES (?, ?)");
    ins.run("statuses", JSON.stringify([
      "to_photograph", "photographed", "draft", "listed", "reserved",
      "sold", "awaiting_shipment", "shipped", "completed", "archived",
    ]));
    ins.run("categories", JSON.stringify([
      "Tops", "T-shirts", "Sweaters & Knitwear", "Shirts & Blouses", "Dresses",
      "Skirts", "Trousers", "Jeans", "Shorts", "Jackets & Coats", "Blazers",
      "Activewear", "Swimwear", "Lingerie & Sleepwear", "Shoes", "Bags & Purses",
      "Accessories", "Jewellery", "Hats & Scarves", "Other",
    ]));
    ins.run("conditions", JSON.stringify([
      "New with tags", "New without tags", "Very good", "Good", "Satisfactory",
    ]));
    ins.run("style_profile", JSON.stringify({ notes: "", examples: [] }));
    ins.run("prefs", JSON.stringify({ language: "pt-PT", currency: process.env.APP_CURRENCY || "EUR" }));
  }
}

export function uid(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function logActivity(itemId: string | null, action: string, detail?: unknown) {
  getDb().prepare("INSERT INTO activity(item_id, action, detail, created_at) VALUES (?,?,?,?)")
    .run(itemId, action, detail ? JSON.stringify(detail) : null, nowIso());
}

export function getSetting<T>(key: string, fallback: T): T {
  const row = getDb().prepare("SELECT value FROM settings WHERE key=?").get(key) as { value: string } | undefined;
  if (!row) return fallback;
  try { return JSON.parse(row.value) as T; } catch { return fallback; }
}

export function setSetting(key: string, value: unknown) {
  getDb().prepare("INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(key, JSON.stringify(value));
}

// Recompute derived financial fields for an item row (mutating object)
export function recomputeNet(row: {
  sale_price: number | null; purchase_price: number | null;
  fees: number | null; packaging_cost: number | null; other_costs: number | null;
  net_profit: number | null;
}): number | null {
  if (row.sale_price == null) { row.net_profit = null; return null; }
  const costs = (row.purchase_price ?? 0) + (row.fees ?? 0) + (row.packaging_cost ?? 0) + (row.other_costs ?? 0);
  row.net_profit = Math.round((row.sale_price - costs) * 100) / 100;
  return row.net_profit;
}
