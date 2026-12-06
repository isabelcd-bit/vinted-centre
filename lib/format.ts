export function currencySymbol(): string {
  const c = process.env.APP_CURRENCY || "EUR";
  return c === "EUR" ? "€" : c === "GBP" ? "£" : c === "USD" ? "$" : c + " ";
}

export function fmtMoney(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "—";
  return `${currencySymbol()}${v.toFixed(2)}`;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? iso + "T00:00:00" : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function daysBetween(a: string | null | undefined, b?: string): number | null {
  if (!a) return null;
  const d1 = new Date(a.length <= 10 ? a + "T00:00:00" : a).getTime();
  const d2 = b ? new Date(b.length <= 10 ? b + "T00:00:00" : b).getTime() : Date.now();
  return Math.round((d2 - d1) / 86400000);
}

export const STATUS_LABELS: Record<string, string> = {
  to_photograph: "To photograph",
  photographed: "Photographed",
  draft: "Draft",
  listed: "Listed",
  reserved: "Reserved",
  sold: "Sold",
  awaiting_shipment: "Awaiting shipment",
  shipped: "Shipped",
  completed: "Completed",
  archived: "Archived",
};

export function statusLabel(s: string): string {
  return STATUS_LABELS[s] || s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const STATUS_COLORS: Record<string, string> = {
  to_photograph: "bg-clay text-ink",
  photographed: "bg-sand text-ink",
  draft: "bg-gold/20 text-gold",
  listed: "bg-olive/20 text-moss",
  reserved: "bg-gold/30 text-ink",
  sold: "bg-moss text-cream",
  awaiting_shipment: "bg-rust/15 text-rust",
  shipped: "bg-moss/30 text-moss",
  completed: "bg-ink text-cream",
  archived: "bg-sand text-taupe",
};
