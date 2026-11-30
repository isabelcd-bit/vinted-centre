"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/components/api";
import { ItemCard, StatusChip, Spinner, Empty } from "@/components/ui";
import { statusLabel } from "@/lib/format";

interface ItemRow {
  id: string; name: string; status: string; current_price: number | null; listing_price: number | null;
  cover_photo_id: string | null; brand: string; category: string; date_listed: string | null; date_sold: string | null;
  sale_price: number | null; net_profit: number | null; updated_at: string;
}

function InventoryInner() {
  const sp = useSearchParams();
  const [items, setItems] = useState<ItemRow[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(sp.get("status") || "");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("updated");
  const [view, setView] = useState<"list" | "board">("list");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ statuses: string[]; categories: string[] }>("/api/settings").then((s) => {
      setStatuses(s.statuses || []);
      setCategories(s.categories || []);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (status) p.set("status", status);
    if (category) p.set("category", category);
    p.set("sort", sort);
    api<{ items: ItemRow[] }>(`/api/items?${p}`).then((r) => setItems(r.items)).catch(() => {}).finally(() => setLoading(false));
  }, [q, status, category, sort]);

  const byStatus = useMemo(() => {
    const m = new Map<string, ItemRow[]>();
    for (const it of items) {
      const arr = m.get(it.status) || [];
      arr.push(it);
      m.set(it.status, arr);
    }
    return m;
  }, [items]);

  const toggle = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  async function bulk(action: string, extra: Record<string, unknown> = {}) {
    if (!selected.size) return;
    if (action === "delete" && !confirm(`Apagar ${selected.size} peça(s)? Esta ação é permanente.`)) return;
    setBusy(true);
    try {
      await api("/api/items/bulk", { method: "POST", json: { ids: [...selected], action, ...extra } });
      setSelected(new Set());
      const p = new URLSearchParams();
      if (q) p.set("q", q);
      if (status) p.set("status", status);
      if (category) p.set("category", category);
      p.set("sort", sort);
      const r = await api<{ items: ItemRow[] }>(`/api/items?${p}`);
      setItems(r.items);
    } finally { setBusy(false); }
  }

  async function moveStatus(id: string, to: string) {
    await api(`/api/items/${id}`, { method: "PATCH", json: { status: to } });
    setItems((arr) => arr.map((i) => (i.id === id ? { ...i, status: to } : i)));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="serif text-3xl">Inventory</h1>
        <div className="flex gap-2 text-sm">
          <button className={`btn-soft !py-1.5 ${view === "list" ? "!bg-ink !text-cream" : ""}`} onClick={() => setView("list")}>Lista</button>
          <button className={`btn-soft !py-1.5 ${view === "board" ? "!bg-ink !text-cream" : ""}`} onClick={() => setView("board")}>Pipeline</button>
          <Link href="/create" className="btn-primary">＋ Nova</Link>
        </div>
      </div>

      <div className="card p-3 flex flex-wrap gap-2 items-center">
        <input className="input !w-auto flex-1 min-w-[180px]" placeholder="Pesquisar nome, marca, categoria, ID…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="select !w-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="updated">Recentes</option>
          <option value="newest">Criadas (novas)</option>
          <option value="oldest">Criadas (antigas)</option>
          <option value="price_asc">Preço ↑</option>
          <option value="price_desc">Preço ↓</option>
          <option value="days_listed_desc">Mais tempo online</option>
          <option value="name">Nome A–Z</option>
        </select>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button className={`chip whitespace-nowrap ${!status ? "bg-ink text-cream" : "bg-sand text-ink"}`} onClick={() => setStatus("")}>Todas</button>
        {statuses.map((s) => (
          <button key={s} className={`chip whitespace-nowrap ${status === s ? "bg-ink text-cream" : "bg-sand text-ink"}`} onClick={() => setStatus(status === s ? "" : s)}>
            {statusLabel(s)}
          </button>
        ))}
      </div>

      {selected.size > 0 && (
        <div className="card p-3 flex flex-wrap items-center gap-2 bg-ink text-cream">
          <span className="text-sm font-medium">{selected.size} selecionada(s)</span>
          <select className="select !w-auto !bg-white/10 !text-cream !border-white/20 text-sm" defaultValue="" onChange={(e) => { if (e.target.value) bulk("set_status", { value: e.target.value }); e.target.value = ""; }}>
            <option value="">Mudar estado…</option>
            {statuses.map((s) => <option key={s} value={s} className="text-ink">{statusLabel(s)}</option>)}
          </select>
          <button className="btn bg-white/10 text-cream !py-1.5" disabled={busy} onClick={() => bulk("set_price_percent", { percent: -10 })}>−10% preço</button>
          <button className="btn bg-white/10 text-cream !py-1.5" disabled={busy} onClick={() => bulk("set_price_percent", { percent: -20 })}>−20% preço</button>
          <button className="btn bg-rust/80 text-cream !py-1.5 ml-auto" disabled={busy} onClick={() => bulk("delete")}>Apagar</button>
        </div>
      )}

      {loading ? <div className="p-6"><Spinner /></div> : items.length === 0 ? <Empty text="Nenhuma peça encontrada. Cria a primeira em Create →" /> : view === "list" ? (
        <div className="space-y-2">
          {items.map((it) => (
            <div key={it.id} className="flex items-center gap-2">
              <input type="checkbox" className="w-4 h-4 accent-[#26221C]" checked={selected.has(it.id)} onChange={() => toggle(it.id)} />
              <div className="flex-1"><ItemCard item={it} /></div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2 items-start">
          {statuses.filter((s) => s !== "archived").map((s) => (
            <div key={s} className="min-w-[240px] w-[240px] shrink-0 bg-sand/60 rounded-2xl p-2"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain"); if (id) moveStatus(id, s); }}
            >
              <div className="flex items-center justify-between px-1 py-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-taupe">{statusLabel(s)}</span>
                <span className="text-xs text-taupe">{byStatus.get(s)?.length || 0}</span>
              </div>
              <div className="space-y-2">
                {(byStatus.get(s) || []).slice(0, 30).map((it) => (
                  <div key={it.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", it.id)} className="cursor-grab">
                    <ItemCard item={it} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Inventory() {
  return (
    <Suspense fallback={<div className="p-6"><Spinner /></div>}>
      <InventoryInner />
    </Suspense>
  );
}
