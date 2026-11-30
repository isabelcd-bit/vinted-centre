import { getDb } from "./db";

const SOLD = "('sold','awaiting_shipment','shipped','completed')";

export function dashboardStats() {
  const db = getDb();
  const one = (sql: string) => db.prepare(sql).get() as Record<string, number | string | null>;

  const totals = one(`SELECT
    COUNT(*) items,
    COALESCE(SUM(CASE WHEN status IN ('listed') THEN 1 ELSE 0 END),0) active_listings,
    COALESCE(SUM(CASE WHEN status='reserved' THEN 1 ELSE 0 END),0) pending_sales,
    COALESCE(SUM(CASE WHEN status='awaiting_shipment' THEN 1 ELSE 0 END),0) awaiting_shipment,
    COALESCE(SUM(CASE WHEN status='to_photograph' THEN 1 ELSE 0 END),0) to_photograph,
    COALESCE(SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END),0) drafts,
    COALESCE(SUM(CASE WHEN status IN ${SOLD} THEN 1 ELSE 0 END),0) sold,
    COALESCE(SUM(CASE WHEN status IN ${SOLD} THEN sale_price ELSE 0 END),0) revenue,
    COALESCE(SUM(CASE WHEN status IN ${SOLD} THEN net_profit ELSE 0 END),0) profit,
    COALESCE(SUM(CASE WHEN status IN ('listed','draft','photographed','to_photograph','reserved') THEN COALESCE(current_price, listing_price, 0) ELSE 0 END),0) inventory_value
    FROM items WHERE status != 'archived'`);

  const avg = one(`SELECT
    AVG(sale_price) avg_sale,
    AVG(julianday(date_sold)-julianday(date_listed)) avg_days_to_sell
    FROM items WHERE status IN ${SOLD} AND date_listed IS NOT NULL AND date_sold IS NOT NULL`);

  const attention = db.prepare(`SELECT id, name, status, current_price, date_listed FROM items
    WHERE status IN ('awaiting_shipment','reserved') OR (status='listed' AND date_listed <= date('now','-45 day'))
    ORDER BY date_listed ASC LIMIT 20`).all();

  const toPhotograph = db.prepare(`SELECT id, name, created_at FROM items WHERE status='to_photograph' ORDER BY created_at ASC LIMIT 20`).all();

  return { ...totals, ...avg, attention, toPhotograph };
}

export interface RangeStats {
  from: string;
  to: string;
  sales: number;
  revenue: number;
  profit: number;
  byMonth: { month: string; revenue: number; profit: number; sales: number }[];
  byCategory: { category: string; revenue: number; profit: number; sales: number; avg_price: number }[];
  byBrand: { brand: string; revenue: number; profit: number; sales: number }[];
  sellThrough: number; // sold / (sold + active listed)
  avgDaysToSell: number | null;
  avgPrice: number | null;
  slowMovers: { id: string; name: string; days: number; price: number | null }[];
  ageing: { bucket: string; count: number }[];
}

export function rangeStats(from: string, to: string): RangeStats {
  const db = getDb();
  const params = [from + "T00:00:00", to + "T23:59:59"];
  const sold = db.prepare(`SELECT * FROM items WHERE status IN ${SOLD} AND date_sold BETWEEN ? AND ?`).all(...params) as {
    sale_price: number; net_profit: number; category: string; brand: string; date_sold: string; date_listed: string | null;
  }[];

  const byMonthMap = new Map<string, { revenue: number; profit: number; sales: number }>();
  const byCatMap = new Map<string, { revenue: number; profit: number; sales: number; prices: number[] }>();
  const byBrandMap = new Map<string, { revenue: number; profit: number; sales: number }>();
  let revenue = 0, profit = 0, daysSum = 0, daysN = 0, priceSum = 0;
  for (const s of sold) {
    revenue += s.sale_price || 0;
    profit += s.net_profit || 0;
    priceSum += s.sale_price || 0;
    const month = (s.date_sold || "").slice(0, 7);
    const bm = byMonthMap.get(month) || { revenue: 0, profit: 0, sales: 0 };
    bm.revenue += s.sale_price || 0; bm.profit += s.net_profit || 0; bm.sales += 1;
    byMonthMap.set(month, bm);
    const cat = s.category || "Other";
    const bc = byCatMap.get(cat) || { revenue: 0, profit: 0, sales: 0, prices: [] };
    bc.revenue += s.sale_price || 0; bc.profit += s.net_profit || 0; bc.sales += 1; bc.prices.push(s.sale_price || 0);
    byCatMap.set(cat, bc);
    const brand = s.brand || "Unknown";
    const bb = byBrandMap.get(brand) || { revenue: 0, profit: 0, sales: 0 };
    bb.revenue += s.sale_price || 0; bb.profit += s.net_profit || 0; bb.sales += 1;
    byBrandMap.set(brand, bb);
    if (s.date_listed) {
      const d = (new Date(s.date_sold).getTime() - new Date(s.date_listed).getTime()) / 86400000;
      if (d >= 0) { daysSum += d; daysN += 1; }
    }
  }

  const active = db.prepare(`SELECT COUNT(*) c FROM items WHERE status IN ('listed','reserved')`).get() as { c: number };
  const soldAll = db.prepare(`SELECT COUNT(*) c FROM items WHERE status IN ${SOLD}`).get() as { c: number };

  const slow = db.prepare(`SELECT id, name, current_price, date_listed, CAST(julianday('now')-julianday(date_listed) AS INTEGER) days
    FROM items WHERE status='listed' AND date_listed IS NOT NULL ORDER BY days DESC LIMIT 10`).all() as RangeStats["slowMovers"];

  const ageingRows = db.prepare(`
    SELECT CASE
      WHEN date_listed IS NULL THEN 'not listed'
      WHEN julianday('now')-julianday(date_listed) < 30 THEN '0-30d'
      WHEN julianday('now')-julianday(date_listed) < 60 THEN '30-60d'
      WHEN julianday('now')-julianday(date_listed) < 90 THEN '60-90d'
      ELSE '90d+' END bucket, COUNT(*) count
    FROM items WHERE status IN ('listed','draft','photographed','to_photograph') GROUP BY bucket`).all() as { bucket: string; count: number }[];

  return {
    from, to,
    sales: sold.length,
    revenue: round2(revenue),
    profit: round2(profit),
    byMonth: [...byMonthMap.entries()].map(([month, v]) => ({ month, ...v })).sort((a, b) => a.month.localeCompare(b.month)),
    byCategory: [...byCatMap.entries()].map(([category, v]) => ({
      category, revenue: round2(v.revenue), profit: round2(v.profit), sales: v.sales,
      avg_price: round2(v.prices.reduce((a, b) => a + b, 0) / (v.prices.length || 1)),
    })).sort((a, b) => b.revenue - a.revenue),
    byBrand: [...byBrandMap.entries()].map(([brand, v]) => ({ brand, revenue: round2(v.revenue), profit: round2(v.profit), sales: v.sales })).sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    sellThrough: soldAll.c + active.c > 0 ? round2((soldAll.c / (soldAll.c + active.c)) * 100) : 0,
    avgDaysToSell: daysN ? Math.round(daysSum / daysN) : null,
    avgPrice: sold.length ? round2(priceSum / sold.length) : null,
    slowMovers: slow,
    ageing: ageingRows,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function marketReference(category: string, brand: string): { label: string; prices: number[] }[] {
  const db = getDb();
  const refs: { label: string; prices: number[] }[] = [];
  const cat = db.prepare(`SELECT sale_price p FROM items WHERE status IN ${SOLD} AND category=? AND sale_price IS NOT NULL ORDER BY date_sold DESC LIMIT 20`).all(category) as { p: number }[];
  if (cat.length >= 3) refs.push({ label: `sold ${category}`, prices: cat.map((r) => r.p) });
  if (brand) {
    const br = db.prepare(`SELECT sale_price p FROM items WHERE status IN ${SOLD} AND brand=? AND sale_price IS NOT NULL ORDER BY date_sold DESC LIMIT 20`).all(brand) as { p: number }[];
    if (br.length >= 3) refs.push({ label: `sold ${brand}`, prices: br.map((r) => r.p) });
  }
  return refs;
}

export function buildAssistantContext(): string {
  const db = getDb();
  const byStatus = db.prepare(`SELECT status, COUNT(*) c FROM items WHERE status!='archived' GROUP BY status`).all() as { status: string; c: number }[];
  const month = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(sale_price),0) rev, COALESCE(SUM(net_profit),0) profit FROM items
    WHERE status IN ${SOLD} AND strftime('%Y-%m', date_sold)=strftime('%Y-%m','now')`).get() as { c: number; rev: number; profit: number };
  const stale = db.prepare(`SELECT id, name, current_price, date_listed FROM items WHERE status='listed' AND date_listed <= date('now','-60 day') ORDER BY date_listed ASC LIMIT 10`).all() as unknown[];
  const zara = db.prepare(`SELECT id, name, status FROM items WHERE brand LIKE '%zara%' AND status NOT IN ('completed','archived')`).all();
  const handbags = db.prepare(`SELECT COALESCE(SUM(net_profit),0) profit FROM items WHERE status IN ${SOLD} AND (category LIKE '%bag%' OR name LIKE '%bag%' OR description LIKE '%bag%')`).get() as { profit: number };
  const topCats = db.prepare(`SELECT category, COUNT(*) n FROM items WHERE status IN ${SOLD} GROUP BY category ORDER BY n DESC LIMIT 5`).all();
  return JSON.stringify({ byStatus, thisMonth: month, staleListings: stale, zaraExample: zara, handbagProfit: handbags, topCategories: topCats }, null, 1);
}
