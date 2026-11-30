"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, uploadFiles } from "@/components/api";
import { Spinner, Field } from "@/components/ui";
import { fmtMoney } from "@/lib/format";

interface Photo { id: string; original_filename: string; is_edited: number; item_id: string | null }
interface Detected { [k: string]: { value: string; confidence: number; confirmed: boolean } }
interface Listing { title: string; description: string; keywords: string; hashtags: string; category_suggestion?: string; price_suggestion?: number | null; price_min_suggestion?: number | null; price_basis?: string }

const FIELD_LABELS: Record<string, string> = {
  item_type: "Tipo de peça", brand: "Marca", category: "Categoria", colour: "Cor", size: "Tamanho",
  material: "Material", style: "Estilo", condition: "Estado", flaws: "Defeitos", details: "Detalhes",
};

export default function Create() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [detected, setDetected] = useState<Detected | null>(null);
  const [analysisNote, setAnalysisNote] = useState("");
  const [provider, setProvider] = useState<"ai" | "fallback" | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [genNote, setGenNote] = useState("");
  const [language, setLanguage] = useState("pt-PT");
  const [tone, setTone] = useState("friendly");
  const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [categories, setCategories] = useState<string[]>([]);
  const [conditions, setConditions] = useState<string[]>([]);
  const [form, setForm] = useState<Record<string, string>>({
    name: "", brand: "", category: "", size: "", colour: "", material: "", style: "",
    condition: "", flaws: "", listing_price: "", min_price: "", purchase_price: "", notes: "",
  });
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    api<{ categories: string[]; conditions: string[]; aiConfigured: boolean }>("/api/settings").then((s) => {
      setCategories(s.categories || []);
      setConditions(s.conditions || []);
    }).catch(() => {});
    refreshStaging();
  }, []);

  async function refreshStaging() {
    const r = await api<{ items: never[] }>("/api/items").catch(() => null);
    void r;
    const list = await fetch("/api/photos?staging=1").catch(() => null);
    if (list && list.ok) {
      const j = await list.json();
      setPhotos(j.photos || []);
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy("A enviar fotos…");
    try {
      const r = await uploadFiles("/api/photos", Array.from(files)) as { photos: Photo[] };
      setPhotos((p) => [...p, ...r.photos]);
      setPicked(new Set(r.photos.map((p) => p.id)));
    } catch (e) { alert((e as Error).message); }
    finally { setBusy(""); }
  }

  async function analyze() {
    const ids = [...picked];
    if (!ids.length) return alert("Seleciona pelo menos uma foto.");
    setBusy("A analisar fotos…");
    setDetected(null); setListing(null);
    try {
      const r = await api<{ detected: Detected; summary: string; provider: "ai" | "fallback"; note?: string }>("/api/ai/analyze", {
        method: "POST", json: { photoIds: ids },
      });
      setDetected(r.detected);
      setProvider(r.provider);
      setAnalysisNote((r.provider === "fallback" ? "⚠ " : "") + (r.note || r.summary || ""));
      const d = r.detected;
      setForm((f) => ({
        ...f,
        brand: d.brand?.value || f.brand,
        category: d.category?.value || f.category,
        colour: d.colour?.value || f.colour,
        size: d.size?.value || f.size,
        material: d.material?.value || f.material,
        style: d.style?.value || f.style,
        condition: d.condition?.value || f.condition,
        flaws: d.flaws?.value || f.flaws,
        name: d.item_type?.value || f.name,
      }));
    } catch (e) { alert((e as Error).message); }
    finally { setBusy(""); }
  }

  async function generate() {
    if (!picked.size && !detected) return alert("Faz upload e análise primeiro.");
    setBusy("A gerar listagem…");
    setGenNote("");
    try {
      const r = await api<{ content: Listing; provider: string; note?: string; aiConfigured: boolean }>("/api/ai/generate", {
        method: "POST",
        json: {
          detected: detected || {},
          language, tone, length,
          fields: { ...form, listing_price: form.listing_price ? Number(form.listing_price) : null, min_price: form.min_price ? Number(form.min_price) : null },
          apply: false,
        },
      });
      setListing(r.content);
      setGenNote((r.provider === "fallback" ? "⚠ modo local (sem chave AI) — " : "") + (r.note || ""));
      if (r.content.price_suggestion != null && !form.listing_price) {
        setForm((f) => ({ ...f, listing_price: String(r.content.price_suggestion) }));
      }
      if (r.content.price_min_suggestion != null && !form.min_price) {
        setForm((f) => ({ ...f, min_price: String(r.content.price_min_suggestion) }));
      }
      if (r.content.category_suggestion && !form.category) {
        setForm((f) => ({ ...f, category: r.content.category_suggestion || f.category }));
      }
    } catch (e) { alert((e as Error).message); }
    finally { setBusy(""); }
  }

  async function save() {
    setBusy("A guardar…");
    setSavedMsg("");
    try {
      const payload = {
        ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, k.includes("price") && v !== "" ? Number(v) : v])),
        name: listing?.title || form.name || "Sem nome",
        description: listing?.description || "",
        keywords: listing?.keywords || "",
        hashtags: listing?.hashtags || "",
        ai_detected: detected ? JSON.stringify(detected) : null,
        listing_json: listing ? JSON.stringify({ [language]: listing }) : null,
        status: "draft",
        platform: "vinted",
      };
      const r = await api<{ item: { id: string } }>("/api/items", { method: "POST", json: payload });
      if (picked.size) {
        const fd = new FormData();
        for (const pid of picked) fd.append("photoIds", pid);
        await api(`/api/items/${r.item.id}/photos`, { method: "POST", body: fd });
        await api(`/api/items/${r.item.id}`, { method: "PATCH", json: { status: "photographed" } });
      }
      setSavedMsg("Guardado! A ir para a peça…");
      router.push(`/items/${r.item.id}`);
    } catch (e) { alert((e as Error).message); setBusy(""); }
  }

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-6">
      <h1 className="serif text-3xl">Create</h1>
      <p className="text-sm text-taupe -mt-4">Fotografa → a IA cria a listagem → tu aprovas → guardado no inventário. Em lote: carrega várias fotos e repete.</p>

      {/* Step 1: photos */}
      <section className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">1 · Fotos</h2>
          <button className="btn-primary" onClick={() => fileRef.current?.click()} disabled={!!busy}>＋ Adicionar fotos</button>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
        </div>
        {busy && <Spinner label={busy} />}
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <button key={p.id} onClick={() => setPicked((s) => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })}
              className={`relative w-20 h-20 rounded-xl overflow-hidden border-2 ${picked.has(p.id) ? "border-moss" : "border-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/photos/${p.id}`} className="w-full h-full object-cover" alt={p.original_filename} />
              {picked.has(p.id) && <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-moss text-cream text-[10px] flex items-center justify-center">✓</span>}
            </button>
          ))}
          {!photos.length && <p className="text-sm text-taupe">Nenhuma foto. Usa a câmara do telemóvel — as fotos ficam só no teu servidor.</p>}
        </div>
        {photos.length > 0 && (
          <div className="flex gap-2">
            <button className="btn-soft" onClick={() => setPicked(new Set(photos.map((p) => p.id)))}>Selecionar todas</button>
            <button className="btn-primary" onClick={analyze} disabled={!!busy || !picked.size}>2 · Analisar com IA ({picked.size})</button>
          </div>
        )}
      </section>

      {/* Step 2: detected */}
      {detected && (
        <section className="card p-4 space-y-3 fade-in">
          <h2 className="font-semibold">2 · O que a IA detetou <span className={`chip ml-2 ${provider === "ai" ? "bg-moss/20 text-moss" : "bg-gold/25 text-ink"}`}>{provider === "ai" ? "IA" : "heurística local"}</span></h2>
          {analysisNote && <p className="text-xs text-taupe">{analysisNote}</p>}
          <div className="grid sm:grid-cols-2 gap-2">
            {Object.entries(detected).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 bg-sand/60 rounded-xl px-3 py-2">
                <span className="text-[11px] uppercase tracking-wide text-taupe w-24 shrink-0">{FIELD_LABELS[k] || k}</span>
                <span className="flex-1 text-sm truncate" title={v.value}>{v.value}</span>
                <span className={`chip ${v.confidence >= 0.7 ? "bg-moss/20 text-moss" : v.confidence >= 0.4 ? "bg-gold/25 text-ink" : "bg-sand text-taupe"}`}>{Math.round(v.confidence * 100)}%</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-taupe">⚠ Valores detetados pela IA não estão confirmados — revê e edita abaixo antes de gerar.</p>
        </section>
      )}

      {/* Step 3: generate */}
      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">3 · Gerar listagem</h2>
          <select className="select !w-auto" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="pt-PT">🇵🇹 Português (PT)</option>
            <option value="en">🇬🇧 English</option>
          </select>
          <select className="select !w-auto" value={tone} onChange={(e) => setTone(e.target.value)}>
            <option value="friendly">Tom amigável</option>
            <option value="minimal">Tom minimalista</option>
            <option value="enthusiastic">Tom entusiasta</option>
            <option value="professional">Tom profissional</option>
          </select>
          <select className="select !w-auto" value={length} onChange={(e) => setLength(e.target.value as "short" | "medium" | "long")}>
            <option value="short">Curta</option>
            <option value="medium">Média</option>
            <option value="long">Longa</option>
          </select>
          <button className="btn-primary" onClick={generate} disabled={!!busy}>✦ Gerar</button>
        </div>
        {genNote && <p className="text-xs text-taupe">{genNote}</p>}
        {listing && (
          <div className="space-y-3 fade-in">
            <Field label="Título"><input className="input" value={listing.title} onChange={(e) => setListing({ ...listing, title: e.target.value })} maxLength={80} /></Field>
            <Field label="Descrição"><textarea className="textarea" value={listing.description} onChange={(e) => setListing({ ...listing, description: e.target.value })} /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Palavras-chave"><input className="input" value={listing.keywords} onChange={(e) => setListing({ ...listing, keywords: e.target.value })} /></Field>
              <Field label="Hashtags"><input className="input" value={listing.hashtags} onChange={(e) => setListing({ ...listing, hashtags: e.target.value })} /></Field>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              {listing.category_suggestion && <span className="chip bg-sand">Categoria sugerida: {listing.category_suggestion}</span>}
              {listing.price_suggestion != null && (
                <span className="chip bg-moss/15 text-moss">
                  Preço sugerido: {fmtMoney(listing.price_suggestion)} · mín {fmtMoney(listing.price_min_suggestion)}
                  <em className="not-italic opacity-70 ml-1">({listing.price_basis === "market_data" ? "dados de mercado reais" : listing.price_basis === "estimate" ? "estimativa da IA" : "estimativa local"})</em>
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Step 4: details */}
      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">4 · Detalhes da peça</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Nome"><input className="input" value={form.name} onChange={set("name")} placeholder={listing?.title || "Nome da peça"} /></Field>
          <Field label="Marca"><input className="input" value={form.brand} onChange={set("brand")} /></Field>
          <Field label="Categoria">
            <select className="select" value={form.category} onChange={set("category")}>
              <option value="">Escolher…</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Tamanho"><input className="input" value={form.size} onChange={set("size")} /></Field>
          <Field label="Cor"><input className="input" value={form.colour} onChange={set("colour")} /></Field>
          <Field label="Material"><input className="input" value={form.material} onChange={set("material")} /></Field>
          <Field label="Estilo"><input className="input" value={form.style} onChange={set("style")} /></Field>
          <Field label="Estado">
            <select className="select" value={form.condition} onChange={set("condition")}>
              <option value="">Escolher…</option>
              {conditions.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Preço de listagem (€)"><input className="input" inputMode="decimal" value={form.listing_price} onChange={set("listing_price")} /></Field>
          <Field label="Preço mínimo (€)"><input className="input" inputMode="decimal" value={form.min_price} onChange={set("min_price")} /></Field>
          <Field label="Preço de compra original (€)"><input className="input" inputMode="decimal" value={form.purchase_price} onChange={set("purchase_price")} /></Field>
          <Field label="Defeitos / notas de estado"><input className="input" value={form.flaws} onChange={set("flaws")} /></Field>
        </div>
        <Field label="Notas privadas"><textarea className="textarea" value={form.notes} onChange={set("notes")} /></Field>
        <div className="flex items-center gap-3">
          <button className="btn-primary" onClick={save} disabled={!!busy || (!form.name && !listing)}>5 · Guardar no inventário</button>
          {savedMsg && <span className="text-sm text-moss">{savedMsg}</span>}
        </div>
      </section>
    </div>
  );
}
