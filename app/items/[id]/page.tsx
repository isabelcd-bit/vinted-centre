"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, uploadFiles } from "@/components/api";
import { StatusChip, Spinner, Field } from "@/components/ui";
import { fmtMoney, fmtDate, daysBetween, statusLabel } from "@/lib/format";

interface Item {
  id: string; vinted_id: string | null; name: string; description: string; keywords: string; hashtags: string;
  category: string; brand: string; size: string; colour: string; material: string; style: string; condition: string; flaws: string;
  purchase_price: number | null; purchase_date: string | null; listing_price: number | null; current_price: number | null;
  min_price: number | null; date_listed: string | null; date_sold: string | null; sale_price: number | null;
  fees: number | null; packaging_cost: number | null; other_costs: number | null; net_profit: number | null;
  listing_url: string | null; order_ref: string | null; shipping_status: string; notes: string; platform: string; status: string;
  ai_detected: Record<string, { value: string; confidence: number; confirmed: boolean }> | null;
  listing_json: Record<string, { title: string; description: string; keywords: string; hashtags: string; price_suggestion?: number | null; price_basis?: string }> | null;
  cover_photo_id: string | null; created_at: string; updated_at: string;
}
interface Photo { id: string; item_id: string | null; original_filename: string; is_edited: number; is_cover: number; position: number }
interface Ph { id: number; price: number; date: string; source: string }

const NUM = ["purchase_price", "listing_price", "current_price", "min_price", "sale_price", "fees", "packaging_cost", "other_costs"];

export default function ItemPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [ph, setPh] = useState<Ph[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [conditions, setConditions] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [edits, setEdits] = useState({ brightness: 0, contrast: 0 });
  const [genLang, setGenLang] = useState("pt-PT");
  const [gen, setGen] = useState("");

  async function load() {
    const r = await api<{ item: Item; photos: Photo[]; priceHistory: Ph[] }>(`/api/items/${id}`);
    setItem(r.item); setPhotos(r.photos); setPh(r.priceHistory);
    const s = await api<{ statuses: string[]; categories: string[]; conditions: string[] }>("/api/settings");
    setStatuses(s.statuses || []); setCategories(s.categories || []); setConditions(s.conditions || []);
  }
  useEffect(() => { load().catch((e) => setMsg(e.message)); }, [id]);

  const patch = async (body: Record<string, unknown>, silent = false) => {
    setBusy(silent ? "" : "A guardar…");
    try {
      const r = await api<{ item: Item }>(`/api/items/${id}`, { method: "PATCH", json: body });
      setItem(r.item);
      if (!silent) setMsg("Guardado ✓");
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(""); setTimeout(() => setMsg(""), 2500); }
  };

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const v = NUM.includes(k) ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value;
    setItem((it) => it && { ...it, [k]: v });
  };

  async function saveAll() {
    if (!item) return;
    const { id: _id, created_at, updated_at, ai_detected, listing_json, cover_photo_id, ...rest } = item;
    await patch({ ...rest, ai_detected: JSON.stringify(ai_detected), listing_json: JSON.stringify(listing_json) });
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy("A enviar fotos…");
    try {
      const r = await uploadFiles(`/api/items/${id}/photos`, Array.from(files)) as { photos: Photo[] };
      setPhotos(r.photos);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(""); }
  }

  async function photoOp(pid: string, body: Record<string, unknown>) {
    setBusy("A editar foto…");
    try {
      await api(`/api/photos/${pid}`, { method: "PATCH", json: body });
      const r = await api<{ photos: Photo[] }>(`/api/items/${id}`);
      setPhotos(r.photos.map((p) => ({ ...p })));
      await load();
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(""); }
  }

  async function analyze() {
    if (!photos.length) return;
    setBusy("A analisar fotos com IA…");
    try {
      const r = await api<{ detected: Item["ai_detected"]; note?: string; provider: string }>("/api/ai/analyze", {
        method: "POST", json: { photoIds: photos.map((p) => p.id) },
      });
      setItem((it) => it && { ...it, ai_detected: r.detected });
      setMsg(r.provider === "ai" ? "Análise IA concluída — confirma os campos." : "⚠ Sem chave AI: análise heurística local. " + (r.note || ""));
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(""); setTimeout(() => setMsg(""), 4000); }
  }

  async function generate() {
    setBusy("A gerar listagem…");
    try {
      const r = await api<{ content: Record<string, unknown>; item: Item; aiConfigured: boolean }>("/api/ai/generate", {
        method: "POST", json: { itemId: id, language: genLang, tone: "friendly", length: "medium" },
      });
      setItem(r.item);
      setGen(JSON.stringify(r.content, null, 1));
      setMsg("Listagem gerada — revê e guarda.");
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(""); setTimeout(() => setMsg(""), 3000); }
  }

  async function translate(target: string) {
    setBusy("A traduzir…");
    try {
      const r = await api<{ content: unknown }>("/api/ai/translate", { method: "POST", json: { itemId: id, target } });
      setGen(JSON.stringify(r.content, null, 1));
      await load();
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(""); }
  }

  if (!item) return <div className="p-6"><Spinner label={msg || "A carregar…"} /></div>;

  const days = item.date_listed ? daysBetween(item.date_listed, item.date_sold || undefined) : null;
  const bundle = item.listing_json || {};
  const activeListing = bundle[genLang] || bundle[Object.keys(bundle)[0]];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 flex-wrap">
        <Link href="/inventory" className="btn-ghost !px-2">←</Link>
        <h1 className="serif text-2xl flex-1 min-w-[200px]">{item.name || "Sem nome"}</h1>
        <StatusChip status={item.status} />
        <select className="select !w-auto" value={item.status} onChange={(e) => patch({ status: e.target.value })}>
          {statuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
      </div>
      {busy && <Spinner label={busy} />}
      {msg && <div className="text-sm text-moss">{msg}</div>}

      {/* Photos */}
      <section className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Fotos ({photos.length})</h2>
          <button className="btn-soft" onClick={() => fileRef.current?.click()}>＋ Adicionar</button>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <div key={p.id} className={`relative w-24 ${p.is_cover ? "ring-2 ring-moss rounded-xl" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/photos/${p.id}?v=${p.is_edited}`} className="w-24 h-24 object-cover rounded-xl" alt={p.original_filename} />
              <div className="absolute bottom-1 inset-x-1 flex justify-center gap-1">
                <button title="Capa" className="chip bg-cream/90 !px-1.5 !py-0 text-[10px]" onClick={() => photoOp(p.id, { setCover: true })}>capa</button>
                <button title="Rodar 90°" className="chip bg-cream/90 !px-1.5 !py-0 text-[10px]" onClick={() => photoOp(p.id, { ops: { rotate: 90 } })}>⟳</button>
                <button title="Apagar" className="chip bg-rust/90 text-cream !px-1.5 !py-0 text-[10px]" onClick={async () => { if (confirm("Apagar foto?")) { await api(`/api/photos/${p.id}`, { method: "DELETE" }); load(); } }}>✕</button>
              </div>
              {p.is_cover && <span className="absolute top-1 left-1 chip bg-moss text-cream !text-[10px]">capa</span>}
              <span className="absolute top-1 right-1 chip bg-ink/70 text-cream !text-[10px]">{i + 1}</span>
            </div>
          ))}
        </div>
        {photos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-clay pt-3">
            <span className="text-xs text-taupe">Estúdio:</span>
            <button className="btn-soft !py-1 text-xs" onClick={() => photoOp(photos.find((p) => p.is_cover)?.id || photos[0].id, { ops: { brightness: edits.brightness, contrast: edits.contrast, sharpen: true } })}>Aplicar brilho/contraste/nitidez</button>
            <label className="text-xs text-taupe">brilho <input type="range" min={-50} max={50} value={edits.brightness} onChange={(e) => setEdits({ ...edits, brightness: Number(e.target.value) / 100 })} className="align-middle" /></label>
            <label className="text-xs text-taupe">contraste <input type="range" min={-50} max={50} value={edits.contrast} onChange={(e) => setEdits({ ...edits, contrast: Number(e.target.value) / 100 })} className="align-middle" /></label>
            <span className="text-xs text-taupe">capas:</span>
            {(["white", "sand", "lifestyle", "original"] as const).map((c) => (
              <button key={c} className="btn-soft !py-1 text-xs" onClick={() => photoOp(photos.find((p) => p.is_cover)?.id || photos[0].id, { cover: c })}>{c}</button>
            ))}
            <span className="text-[11px] text-taupe">As edições criam uma versão nova; o original nunca é alterado.</span>
          </div>
        )}
      </section>

      {/* AI */}
      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">IA</h2>
          <button className="btn-soft" onClick={analyze} disabled={!!busy || !photos.length}>Analisar fotos</button>
          <select className="select !w-auto" value={genLang} onChange={(e) => setGenLang(e.target.value)}>
            <option value="pt-PT">PT</option><option value="en">EN</option>
          </select>
          <button className="btn-soft" onClick={generate} disabled={!!busy}>Gerar listagem</button>
          <button className="btn-soft" onClick={() => translate(genLang === "pt-PT" ? "en" : "pt-PT")} disabled={!!busy}>Traduzir</button>
        </div>
        {item.ai_detected && Object.keys(item.ai_detected).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(item.ai_detected).map(([k, v]) => (
              <span key={k} className={`chip ${v.confirmed ? "bg-moss/20 text-moss" : "bg-gold/20 text-ink"}`} title={`${k}: ${v.value} (${Math.round(v.confidence * 100)}%)`}>
                {k}={v.value} · {Math.round(v.confidence * 100)}%{v.confirmed ? " ✓" : ""}
              </span>
            ))}
          </div>
        )}
        {activeListing && (
          <div className="bg-sand/50 rounded-xl p-3 space-y-1 text-sm">
            <div className="font-medium">{activeListing.title}</div>
            <div className="whitespace-pre-wrap text-taupe">{activeListing.description}</div>
            <div className="text-xs text-taupe">{activeListing.keywords} · {activeListing.hashtags}</div>
            <div className="flex gap-2 mt-2">
              <button className="btn-soft !py-1 text-xs" onClick={() => navigator.clipboard.writeText(`${activeListing.title}\n\n${activeListing.description}\n\n${activeListing.keywords}\n${activeListing.hashtags}`)}>Copiar listagem</button>
            </div>
          </div>
        )}
        {gen && <pre className="text-xs bg-ink text-cream rounded-xl p-3 overflow-x-auto max-h-48">{gen}</pre>}
      </section>

      {/* Details */}
      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Detalhes</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Nome"><input className="input" value={item.name} onChange={set("name")} /></Field>
          <Field label="Marca"><input className="input" value={item.brand} onChange={set("brand")} /></Field>
          <Field label="Categoria"><select className="select" value={item.category} onChange={set("category")}><option value="">—</option>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Tamanho"><input className="input" value={item.size} onChange={set("size")} /></Field>
          <Field label="Cor"><input className="input" value={item.colour} onChange={set("colour")} /></Field>
          <Field label="Material"><input className="input" value={item.material} onChange={set("material")} /></Field>
          <Field label="Estilo"><input className="input" value={item.style} onChange={set("style")} /></Field>
          <Field label="Estado"><select className="select" value={item.condition} onChange={set("condition")}><option value="">—</option>{conditions.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Defeitos"><input className="input" value={item.flaws} onChange={set("flaws")} /></Field>
          <Field label="ID Vinted"><input className="input" value={item.vinted_id || ""} onChange={set("vinted_id")} /></Field>
          <Field label="URL da listagem"><input className="input" value={item.listing_url || ""} onChange={set("listing_url")} /></Field>
          <Field label="Plataforma"><input className="input" value={item.platform} onChange={set("platform")} /></Field>
        </div>
        <Field label="Descrição"><textarea className="textarea" value={item.description} onChange={set("description")} /></Field>
        <Field label="Notas"><textarea className="textarea" value={item.notes} onChange={set("notes")} /></Field>
      </section>

      {/* Pricing & financials */}
      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Preços e finanças</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Preço de compra"><input className="input" inputMode="decimal" value={item.purchase_price ?? ""} onChange={set("purchase_price")} /></Field>
          <Field label="Preço de listagem"><input className="input" inputMode="decimal" value={item.listing_price ?? ""} onChange={set("listing_price")} /></Field>
          <Field label="Preço atual"><input className="input" inputMode="decimal" value={item.current_price ?? ""} onChange={set("current_price")} /></Field>
          <Field label="Preço mínimo"><input className="input" inputMode="decimal" value={item.min_price ?? ""} onChange={set("min_price")} /></Field>
          <Field label="Data de listagem"><input type="date" className="input" value={item.date_listed || ""} onChange={set("date_listed")} /></Field>
          <Field label="Data de venda"><input type="date" className="input" value={item.date_sold || ""} onChange={set("date_sold")} /></Field>
          <Field label="Preço de venda"><input className="input" inputMode="decimal" value={item.sale_price ?? ""} onChange={set("sale_price")} /></Field>
          <Field label="Referência da encomenda"><input className="input" value={item.order_ref || ""} onChange={set("order_ref")} /></Field>
          <Field label="Taxas"><input className="input" inputMode="decimal" value={item.fees ?? ""} onChange={set("fees")} /></Field>
          <Field label="Embalagem"><input className="input" inputMode="decimal" value={item.packaging_cost ?? ""} onChange={set("packaging_cost")} /></Field>
          <Field label="Outros custos"><input className="input" inputMode="decimal" value={item.other_costs ?? ""} onChange={set("other_costs")} /></Field>
          <Field label="Estado do envio"><input className="input" value={item.shipping_status} onChange={set("shipping_status")} /></Field>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {item.date_listed && <span className="chip bg-sand">{days != null ? `${days} dias até vender` : "listada " + fmtDate(item.date_listed)}</span>}
          {item.sale_price != null && <span className="chip bg-sand">venda {fmtMoney(item.sale_price)}</span>}
          {item.net_profit != null && <span className={`chip ${item.net_profit >= 0 ? "bg-moss/15 text-moss" : "bg-rust/15 text-rust"}`}>lucro líquido {fmtMoney(item.net_profit)}</span>}
        </div>
        {ph.length > 0 && (
          <div className="border-t border-clay pt-2">
            <div className="label">Histórico de preços</div>
            <div className="flex flex-wrap gap-1.5">
              {ph.map((h) => <span key={h.id} className="chip bg-sand">{fmtMoney(h.price)} · {fmtDate(h.date)} ({h.source})</span>)}
            </div>
          </div>
        )}
        <div className="flex gap-2">
          <button className="btn-primary" onClick={saveAll} disabled={!!busy}>Guardar alterações</button>
          <button className="btn-danger ml-auto" onClick={async () => { if (confirm("Apagar esta peça e as fotos?")) { await api(`/api/items/${id}`, { method: "DELETE" }); router.push("/inventory"); } }}>Apagar peça</button>
        </div>
      </section>
    </div>
  );
}
