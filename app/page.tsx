"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/components/api";
import { StatCard, StatusChip, ItemCard, Spinner, Empty } from "@/components/ui";
import { fmtMoney, fmtDate, daysBetween } from "@/lib/format";

interface Dash {
  items: number; active_listings: number; pending_sales: number; awaiting_shipment: number;
  to_photograph: number; drafts: number; sold: number; revenue: number; profit: number;
  inventory_value: number; avg_sale: number | null; avg_days_to_sell: number | null;
  attention: { id: string; name: string; status: string; current_price: number | null; date_listed: string | null }[];
  toPhotograph: { id: string; name: string; created_at: string }[];
}

export default function Dashboard() {
  const [d, setD] = useState<Dash | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api<Dash>("/api/stats/dashboard").then(setD).catch((e) => setErr(e.message));
  }, []);

  if (err) return <div className="card p-6 text-rust text-sm">{err}</div>;
  if (!d) return <div className="p-6"><Spinner label="A carregar o painel…" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="serif text-3xl">Olá.</h1>
          <p className="text-taupe text-sm mt-1">Aqui está o estado da tua venda no Vinted hoje.</p>
        </div>
        <Link href="/create" className="btn-primary hidden sm:inline-flex">＋ Nova peça</Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Receita total" value={fmtMoney(d.revenue)} sub={`${d.sold} vendas concluídas`} href="/sales" />
        <StatCard label="Lucro líquido" value={fmtMoney(d.profit)} sub={d.avg_days_to_sell != null ? `venda média em ${d.avg_days_to_sell} dias` : undefined} href="/sales" />
        <StatCard label="Listagens ativas" value={String(d.active_listings)} sub={`${d.pending_sales} reservadas`} href="/inventory?status=listed" />
        <StatCard label="Valor do stock" value={fmtMoney(d.inventory_value)} sub={`${d.items} peças no total`} href="/inventory" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Por fotografar" value={String(d.to_photograph)} href="/inventory?status=to_photograph" />
        <StatCard label="Rascunhos" value={String(d.drafts)} href="/inventory?status=draft" />
        <StatCard label="A enviar" value={String(d.awaiting_shipment)} href="/inventory?status=awaiting_shipment" />
        <StatCard label="Preço médio de venda" value={fmtMoney(d.avg_sale)} />
      </div>

      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="serif text-xl">Requer a tua atenção</h2>
          <Link href="/inventory" className="text-sm text-taupe hover:text-ink">Ver tudo →</Link>
        </div>
        {!d.attention.length ? (
          <Empty text="Nada pendente — está tudo em dia. ✦" />
        ) : (
          <div className="space-y-2">
            {d.attention.map((a) => (
              <Link key={a.id} href={`/items/${a.id}`} className="card p-3 flex items-center gap-3 hover:shadow-lift transition">
                <StatusChip status={a.status} />
                <span className="flex-1 truncate font-medium">{a.name || "Sem nome"}</span>
                <span className="text-xs text-taupe">
                  {a.status === "listed" && a.date_listed ? `${daysBetween(a.date_listed)} dias online` : fmtMoney(a.current_price)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="serif text-xl">A fotografar a seguir</h2>
          <Link href="/create" className="text-sm text-moss hover:underline">Abrir estúdio →</Link>
        </div>
        {!d.toPhotograph.length ? (
          <Empty text="Não há peças por fotografar." />
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            {d.toPhotograph.slice(0, 6).map((t) => (
              <Link key={t.id} href={`/items/${t.id}`} className="card p-3 flex items-center gap-3 hover:shadow-lift transition">
                <span className="serif text-lg">◌</span>
                <span className="flex-1 truncate text-sm font-medium">{t.name || "Sem nome"}</span>
                <span className="text-xs text-taupe">{fmtDate(t.created_at)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
