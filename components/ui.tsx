"use client";

import Link from "next/link";
import { fmtMoney, fmtDate, statusLabel, STATUS_COLORS, daysBetween } from "@/lib/format";

export function StatusChip({ status }: { status: string }) {
  return <span className={`chip ${STATUS_COLORS[status] || "bg-sand text-ink"}`}>{statusLabel(status)}</span>;
}

export function StatCard({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const inner = (
    <div className="card p-4 fade-in hover:shadow-lift transition">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-taupe">{label}</div>
      <div className="serif text-2xl mt-1">{value}</div>
      {sub && <div className="text-xs text-taupe mt-0.5">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function ItemCard({ item }: { item: {
  id: string; name: string; status: string; current_price: number | null; listing_price: number | null;
  cover_photo_id: string | null; brand: string; category: string; date_listed: string | null; date_sold: string | null;
  sale_price: number | null; net_profit: number | null;
} }) {
  const price = item.current_price ?? item.listing_price;
  const days = item.date_listed ? daysBetween(item.date_listed) : null;
  return (
    <Link href={`/items/${item.id}`} className="card p-3 flex gap-3 items-center fade-in hover:shadow-lift transition">
      <div className="w-16 h-16 rounded-xl bg-sand overflow-hidden shrink-0">
        {item.cover_photo_id ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/photos/${item.cover_photo_id}`} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-taupe text-xl serif">V</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <StatusChip status={item.status} />
          {item.brand && <span className="text-xs text-taupe truncate">{item.brand}</span>}
        </div>
        <div className="font-medium truncate mt-0.5">{item.name || "Sem nome"}</div>
        <div className="text-xs text-taupe mt-0.5 flex gap-2 flex-wrap">
          {price != null && <span>{fmtMoney(price)}</span>}
          {item.date_sold && <span>vendido {fmtDate(item.date_sold)}</span>}
          {item.net_profit != null && <span className={item.net_profit >= 0 ? "text-moss" : "text-rust"}>profit {fmtMoney(item.net_profit)}</span>}
          {days != null && item.status === "listed" && <span>{days} dias online</span>}
        </div>
      </div>
    </Link>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-taupe">
      <span className="spinner" /> {label || "A processar…"}
    </span>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="card p-8 text-center text-taupe text-sm">{text}</div>;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
