"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/components/api";
import { Spinner, Empty, Field } from "@/components/ui";
import { fmtMoney, fmtDate } from "@/lib/format";

interface Range {
  from: string; to: string; sales: number; revenue: number; profit: number;
  byMonth: { month: string; revenue: number; profit: number; sales: number }[];
  byCategory: { category: string; revenue: number; profit: number; sales: number; avg_price: number }[];
  byBrand: { brand: string; revenue: number; profit: number; sales: number }[];
  sellThrough: number; avgDaysToSell: number | null; avgPrice: number | null;
  slowMovers: { id: string; name: string; days: number; price: number | null }[];
  ageing: { bucket: string; count: number }[];
}

function BarChart({ data, format }: { data: { label: string; value: number; sub?: string }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-1.5">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-2 text-sm">
          <span className="w-24 truncate text-xs text-taupe shrink-0">{d.label}</span>
          <div className="flex-1 h-5 bg-sand rounded-full overflow-hidden">
            <div className="h-full bg-moss rounded-full" style={{ width: `${(d.value / max) * 100}%` }} />
          </div>
          <span className="w-20 text-right text-xs shrink-0">{format(d.value)}</span>
          {d.sub && <span className="w-24 text-right text-[11px] text-taupe shrink-0">{d.sub}</span>}
        </div>
      ))}
    </div>
  );
}

export default function Insights() {
  const now = new Date();
  const [from, setFrom] = useState(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(now.toISOString().slice(0, 10));
  const [r, setR] = useState<Range | null>(null);
  const [loading, setLoading] = useState(true);
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [q, setQ] = useState("");
  const [thinking, setThinking] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);

  function load() {
    setLoading(true);
    api<Range>(`/api/stats/range?from=${from}&to=${to}`).then(setR).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(load, [from, to]);

  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight }); }, [chat, thinking]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim() || thinking) return;
    const msg = q.trim();
    setQ("");
    const history = [...chat];
    setChat([...chat, { role: "user", content: msg }]);
    setThinking(true);
    try {
      const res = await api<{ reply: string; provider: string }>("/api/ai/chat", { method: "POST", json: { message: msg, history } });
      setChat([...history, { role: "user", content: msg }, { role: "assistant", content: res.reply + (res.provider === "fallback" ? "  _(modo local)_" : "") }]);
    } catch (err) {
      setChat([...history, { role: "user", content: msg }, { role: "assistant", content: "Erro: " + (err as Error).message }]);
    } finally { setThinking(false); }
  }

  const setRange = (mode: "month" | "year" | "all") => {
    const n = new Date();
    if (mode === "month") { setFrom(new Date(n.getFullYear(), n.getMonth(), 1).toISOString().slice(0, 10)); setTo(n.toISOString().slice(0, 10)); }
    if (mode === "year") { setFrom(`${n.getFullYear()}-01-01`); setTo(n.toISOString().slice(0, 10)); }
    if (mode === "all") { setFrom("2000-01-01"); setTo(n.toISOString().slice(0, 10)); }
  };

  return (
    <div className="space-y-5">
      <h1 className="serif text-3xl">Insights</h1>

      <div className="flex flex-wrap gap-2 items-center">
        <button className="btn-soft !py-1.5 text-xs" onClick={() => setRange("month")}>This month</button>
        <button className="btn-soft !py-1.5 text-xs" onClick={() => setRange("year")}>Este ano</button>
        <button className="btn-soft !py-1.5 text-xs" onClick={() => setRange("all")}>Sempre</button>
        <input type="date" className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-taupe text-sm">→</span>
        <input type="date" className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {loading || !r ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Vendas</div><div className="serif text-2xl mt-1">{r.sales}</div></div>
            <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Receita</div><div className="serif text-2xl mt-1">{fmtMoney(r.revenue)}</div></div>
            <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Lucro</div><div className={`serif text-2xl mt-1 ${r.profit >= 0 ? "text-moss" : "text-rust"}`}>{fmtMoney(r.profit)}</div></div>
            <div className="card p-4"><div className="text-[11px] uppercase tracking-wider text-taupe font-semibold">Sell-through</div><div className="serif text-2xl mt-1">{r.sellThrough}%</div><div className="text-xs text-taupe">avg time: {r.avgDaysToSell != null ? `${r.avgDaysToSell} days` : "—"}</div></div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <section className="card p-4">
              <h2 className="font-semibold mb-3">Revenue per month</h2>
              {r.byMonth.length ? <BarChart data={r.byMonth.map((m) => ({ label: m.month, value: m.revenue, sub: `${m.sales} sales` }))} format={(n) => fmtMoney(n)} /> : <Empty text="No sales in this period." />}
            </section>
            <section className="card p-4">
              <h2 className="font-semibold mb-3">Lucro por categoria</h2>
              {r.byCategory.length ? <BarChart data={r.byCategory.slice(0, 8).map((c) => ({ label: c.category, value: c.profit, sub: `${c.sales} vend.` }))} format={(n) => fmtMoney(n)} /> : <Empty text="Sem dados." />}
            </section>
            <section className="card p-4">
              <h2 className="font-semibold mb-3">Melhores marcas</h2>
              {r.byBrand.length ? <BarChart data={r.byBrand.slice(0, 8).map((b) => ({ label: b.brand, value: b.revenue, sub: `${b.sales} vend.` }))} format={(n) => fmtMoney(n)} /> : <Empty text="Sem dados." />}
            </section>
            <section className="card p-4">
              <h2 className="font-semibold mb-3">Stock aging (dias online)</h2>
              {r.ageing.length ? <BarChart data={r.ageing.map((a) => ({ label: a.bucket, value: a.count }))} format={(n) => String(n)} /> : <Empty text="Sem stock." />}
              {r.slowMovers.length > 0 && (
                <div className="mt-3 border-t border-clay pt-2">
                  <div className="label">Mais paradas — reduzidas primeiro</div>
                  {r.slowMovers.slice(0, 5).map((s) => (
                    <div key={s.id} className="text-sm flex justify-between"><span className="truncate">{s.name || "Sem nome"}</span><span className="text-taupe text-xs shrink-0 ml-2">{s.days} days · {fmtMoney(s.price)}</span></div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Assistant */}
      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Assistente ✦</h2>
        <div ref={chatRef} className="max-h-80 overflow-y-auto space-y-2 pr-1">
          {chat.length === 0 && <p className="text-sm text-taupe">Ask me: “what should I discount today?”, “how much did I make this month?”, “which items should I photograph next?”, “how much profit did I make on bags?”…</p>}
          {chat.map((c, i) => (
            <div key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${c.role === "user" ? "ml-auto bg-ink text-cream" : "bg-sand"}`}>{c.content}</div>
          ))}
          {thinking && <div className="text-sm text-taupe"><Spinner label="A pensar…" /></div>}
        </div>
        <form onSubmit={ask} className="flex gap-2">
          <input className="input flex-1" placeholder="Escreve a tua pergunta…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={thinking}>Enviar</button>
        </form>
      </section>
    </div>
  );
}
