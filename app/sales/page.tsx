"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/components/api";
import { Spinner, Empty, StatusChip } from "@/components/ui";
import { fmtMoney, fmtDate, daysBetween } from "@/lib/format";

interface ItemRow {
  id: string; name: string; status: string; brand: string; category: string;
  sale_price: number | null; purchase_price: number | null; fees: number | null;
  packaging_cost: number | null; other_costs: number | null; net_profit: number | null;
  date_sold: string | null; date_listed: string | null; order_ref: string | null; cover_photo_id: string | null;
}

const SOLD = "sold,awaiting_shipment,shipped,completed";

export default function Sales() {
  const [items, setItems] = useState<ItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<{ items: ItemRow[] }>(`/api/items?status=${SOLD}&sort=updated&includeArchived=1`)
      .then((r) => setItems(r.items)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const rev = items.reduce((a, i) => a + (i.sale_price || 0), 0);
  const profit = items.reduce((a, i) => a + (i.net_profit || 0), 0);
  const costs = items.reduce((a, i) => a + (i.purchase_price || 0) + (i.fees || 0) + (i.packaging_cost || 0) + (i.other_costs || 0), 0);

  return (
    <div className="space-y-5">
      <h1 className="serif text-3xl">Sales</h1>
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Receita bruta</div><div className="serif text-2xl mt-1">{fmtMoney(rev)}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Custos totais</div><div className="serif text-2xl mt-1">{fmtMoney(costs)}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Lucro líquido</div><div className={`serif text-2xl mt-1 ${profit >= 0 ? "text-moss" : "text-rust"}`}>{fmtMoney(profit)}</div><div className="text-xs text-taupe">{items.length} vendas</div></div>
      </div>
      {loading ? <Spinner /> : items.length === 0 ? <Empty text="Ainda sem vendas registadas. Marca uma peça como Sold no inventário." /> : (
        <div className="space-y-2">
          {items.map((i) => (
            <Link key={i.id} href={`/items/${i.id}`} className="card p-3 flex gap-3 items-center hover:shadow-lift transition">
              <div className="w-14 h-14 rounded-xl bg-sand overflow-hidden shrink-0">
                {i.cover_photo_id
                  ? <img src={`/api/photos/${i.cover_photo_id}`} alt="" className="w-full h-full object-cover" loading="lazy" />
                  : <div className="w-full h-full flex items-center justify-center serif text-taupe">V</div>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2"><StatusChip status={i.status} /><span className="text-xs text-taupe">{i.brand}</span></div>
                <div className="font-medium truncate">{i.name}</div>
                <div className="text-xs text-taupe flex gap-2 flex-wrap">
                  <span>vendido {fmtDate(i.date_sold)}</span>
                  {i.date_listed && <span>{daysBetween(i.date_listed, i.date_sold || undefined)} dias</span>}
                  {i.order_ref && <span>enc. {i.order_ref}</span>}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-semibold">{fmtMoney(i.sale_price)}</div>
                <div className={`text-xs ${i.net_profit != null && i.net_profit >= 0 ? "text-moss" : "text-rust"}`}>{fmtMoney(i.net_profit)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
