"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, uploadFiles } from "@/components/api";
import { Field, Spinner } from "@/components/ui";

export default function Settings() {
  const router = useRouter();
  const csvRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const [s, setS] = useState<{
    statuses: string[]; categories: string[]; conditions: string[];
    prefs: { language: string; currency: string }; aiConfigured: boolean; authEnabled: boolean; currency: string;
  } | null>(null);
  const [cats, setCats] = useState("");
  const [stats, setStats] = useState("");
  const [msg, setMsg] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ lastSync: string | null; syncTokenConfigured: boolean; created?: number; updated?: number; priceChanges?: number; newSales?: number; photosAdded?: number; items?: number } | null>(null);

  useEffect(() => {
    api<typeof s>("/api/settings").then((r) => {
      setS(r);
      setCats((r?.categories || []).join(", "));
      setStats((r?.statuses || []).join(", "));
    }).catch((e) => setMsg(e.message));
    api<typeof syncStatus>("/api/import/vinted-sync").then(setSyncStatus).catch(() => {});
  }, []);

  async function saveLists() {
    setBusy(true);
    try {
      await api("/api/settings", {
        method: "PATCH",
        json: {
          categories: cats.split(",").map((x) => x.trim()).filter(Boolean),
          statuses: stats.split(",").map((x) => x.trim().replace(/\s+/g, "_")).filter(Boolean),
        },
      });
      setMsg("Listas guardadas ✓");
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); setTimeout(() => setMsg(""), 3000); }
  }

  async function importCsv(file: File) {
    setBusy(true); setMsg("A importar CSV…");
    try {
      const r = await uploadFiles("/api/import/csv", [], {}, { file }) as { created: number; updated: number; skipped: number; rows: number };
      setMsg(`CSV: ${r.created} criados, ${r.updated} atualizados, ${r.skipped} ignorados (de ${r.rows} linhas).`);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }

  async function importZip(file: File) {
    setBusy(true); setMsg("A processar o ZIP da Vinted (isto pode demorar)…");
    try {
      const r = await uploadFiles("/api/import/gdpr", [], {}, { file }) as { created: number; updated: number; scanned: number; notes: string[] };
      setMsg(`ZIP GDPR: ${r.created} criados, ${r.updated} atualizados (${r.scanned} ficheiros verificados). ${r.notes.join(" ")}`);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }

  async function importUrl() {
    if (!url.trim()) return;
    setBusy(true); setMsg("Fetching the listing from the URL…");
    try {
      const r = await api<{ data: { name: string; price: number | null; vinted_id: string | null } }>("/api/import/vinted-url", {
        method: "POST", json: { url, save: true },
      });
      setMsg(`Importada: ${r.data.name || "—"} ${r.data.price != null ? "€" + r.data.price : ""} (ID ${r.data.vinted_id ?? "—"})`);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); setUrl(""); }
  }

  async function restore(file: File) {
    if (!confirm("ATENÇÃO: isto substitui TODA a base de dados pelos dados do backup. Continuar?")) return;
    setBusy(true); setMsg("A restaurar backup…");
    try {
      const text = await file.text();
      const r = await api<{ ok: boolean; items: number }>("/api/restore", { method: "POST", json: JSON.parse(text) });
      setMsg(`Backup restored: ${r.items} items.`);
      setTimeout(() => router.refresh(), 1500);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <h1 className="serif text-3xl">Settings</h1>
      {busy && <Spinner label={msg || "A processar…"} />}
      {msg && !busy && <div className="card p-3 text-sm text-moss">{msg}</div>}

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Vinted integration — real status</h2>
        <div className="text-sm text-taupe leading-relaxed space-y-2">
          <p><strong className="text-ink">There is no public API for personal sellers.</strong> Vinted's only official API (“Pro Integrations”) is restricted to authorized Pro businesses. The internal API used by the site/app is undocumented, protected by anti-bot systems (DataDome, TLS fingerprinting), and scraping or reverse-engineering it violates Vinted's Terms of Service — that is why this app <strong className="text-ink">does not use it</strong>.</p>
          <p>Supported, legitimate flows:</p>
          <ul className="list-disc ml-5 space-y-1">
            <li><strong>Vinted GDPR export</strong> (Profile → Settings → Privacy → “Download your data”): download the ZIP and import it below — it contains listings, photos, sales and payments.</li>
            <li><strong>Listing URL</strong>: paste a public listing link and we import title, price, description and photo (public metadata from the page itself).</li>
            <li><strong>CSV/JSON manual</strong> — para dados de outras fontes.</li>
          </ul>
          <p>Auto-publishing, detecting new sales or changing prices on Vinted <strong className="text-ink">is not possible legitimately and reliably</strong> for a personal account today; the app is built so an official method (if Vinted ever offers one) can be plugged in here without rebuilding anything.</p>
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Automatic sync — Chrome extension on the always-on machine</h2>
        <div className="text-sm text-taupe leading-relaxed space-y-2">
          <p>The closest thing to a “direct connection” available today: uma <strong className="text-ink">Chrome extension</strong> (pasta <code>extension/</code>) runs in that machine's Chrome, with your Vinted session already signed in, and sends your active listings, sales, prices and photos to this app every few minutes — automatically detecting status changes and new sales.</p>
          <p><strong className="text-rust">Warning:</strong> automating Vinted violates its Terms of Service and can lead to limits or account restrictions. Use a long interval (≥5 min) at your own risk. The app never bypasses login or protections — it only uses your own open browser session.</p>
          <ol className="list-decimal ml-5 space-y-1">
            <li>On the always-on machine: <code>chrome://extensions</code> → Developer mode → “Load unpacked” → select the folder <code>extension/</code>.</li>
            <li>In the extension options: app URL <code>http://localhost:3000</code> (or the machine's IP, e.g. <code>http://192.168.1.50:3000</code>) e o <code>SYNC_TOKEN</code>.</li>
            <li>Define <code>SYNC_TOKEN</code> in the app's <code>.env</code> (random value) — the extension sends it in the <code>x-sync-token</code>; sem ele, the sync endpoint stays protected by the app password.</li>
            <li>Leave Chrome open on Vinted; the sync runs by itself and you can hit “Sync now” in the popup.</li>
          </ol>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="chip bg-sand">SYNC_TOKEN: {syncStatus?.syncTokenConfigured ? "configurado ✓" : "not set"}</span>
            <span className="chip bg-sand">Last sync: {syncStatus?.lastSync ? new Date(syncStatus.lastSync).toLocaleString("en-GB") : "nunca"}</span>
            {syncStatus?.lastSync && <span className="chip bg-moss/15 text-moss">last cycle: {syncStatus.items ?? 0} listings · +{syncStatus.created ?? 0} new · {syncStatus.updated ?? 0} updated · {syncStatus.priceChanges ?? 0} price changes · {syncStatus.newSales ?? 0} new sales · +{syncStatus.photosAdded ?? 0} photos</span>}
          </div>
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Importar da Vinted</h2>
        <Field label="Vinted listing URL (imports public metadata)">
          <div className="flex gap-2">
            <input className="input flex-1" placeholder="https://www.vinted.pt/items/…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="btn-primary" onClick={importUrl} disabled={busy || !url.trim()}>Importar</button>
          </div>
        </Field>
        <div className="flex flex-wrap gap-2">
          <button className="btn-soft" onClick={() => zipRef.current?.click()} disabled={busy}>📦 Importar ZIP RGPD da Vinted</button>
          <input ref={zipRef} type="file" accept=".zip" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importZip(f); e.target.value = ""; }} />
          <button className="btn-soft" onClick={() => csvRef.current?.click()} disabled={busy}>📄 Importar CSV</button>
          <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Exportar e backup</h2>
        <div className="flex flex-wrap gap-2">
          <a className="btn-soft" href="/api/export/csv">⬇ Inventory CSV</a>
          <a className="btn-soft" href="/api/export/backup">⬇ Backup completo (JSON)</a>
          <a className="btn-soft" href="/api/export/photos">⬇ Backup das fotos (ZIP)</a>
          <button className="btn-danger" onClick={() => restoreRef.current?.click()} disabled={busy}>⬆ Restaurar backup…</button>
          <input ref={restoreRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ""; }} />
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Categorias e estados</h2>
        <Field label="Categories (comma-separated)">
          <textarea className="textarea" value={cats} onChange={(e) => setCats(e.target.value)} />
        </Field>
        <Field label="Statuses (comma-separated, snake_case)">
          <textarea className="textarea" value={stats} onChange={(e) => setStats(e.target.value)} />
        </Field>
        <button className="btn-primary" onClick={saveLists} disabled={busy}>Guardar listas</button>
      </section>

      <section className="card p-4 space-y-2 text-sm">
        <h2 className="font-semibold">App</h2>
        <div className="flex justify-between"><span className="text-taupe">Moeda</span><span>{s?.currency || "EUR"}</span></div>
        <div className="flex justify-between"><span className="text-taupe">IA configurada (chave no servidor)</span><span>{s?.aiConfigured ? "sim ✓" : "no — the app uses labelled local mode"}</span></div>
        <div className="flex justify-between"><span className="text-taupe">Password protection</span><span>{s?.authEnabled ? "ativa" : "inativa"}</span></div>
        {s?.authEnabled && (
          <button className="btn-soft mt-2" onClick={async () => { await api("/api/logout", { method: "POST" }); router.push("/login"); }}>Sign out</button>
        )}
        <p className="text-xs text-taupe pt-2">API keys (AI_API_KEY) stay only in the .env file on the server — never sent to the browser.</p>
      </section>
    </div>
  );
}
