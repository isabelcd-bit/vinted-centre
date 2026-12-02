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
    setBusy(true); setMsg("A obter a listagem do URL…");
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
      setMsg(`Backup restaurado: ${r.items} peças.`);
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
        <h2 className="font-semibold">Integração com a Vinted — estado real</h2>
        <div className="text-sm text-taupe leading-relaxed space-y-2">
          <p><strong className="text-ink">Não existe API pública para vendedores pessoais.</strong> A única API oficial da Vinted (“Pro Integrations”) é restrita a empresas Pro autorizadas. A API interna usada pelo site/app é não documentada, protegida por sistemas anti-bot (DataDome, fingerprinting TLS) e o uso de scraping/reverse-engineering viola os Termos de Serviço da Vinted — por isso esta app <strong className="text-ink">não a usa</strong>.</p>
          <p>Fluxos suportados e legítimos:</p>
          <ul className="list-disc ml-5 space-y-1">
            <li><strong>Exportação RGPD da Vinted</strong> (Perfil → Definições → Privacidade → “Transferir os meus dados”): descarrega o ZIP e importa-o aqui em baixo — contém listagens, fotos, vendas e pagamentos.</li>
            <li><strong>URL de listagem</strong>: cola o link de uma listagem pública e importamos título, preço, descrição e foto (metadados públicos da própria página).</li>
            <li><strong>CSV/JSON manual</strong> — para dados de outras fontes.</li>
          </ul>
          <p>Publicar automaticamente, detetar vendas novas ou alterar preços na Vinted <strong className="text-ink">não é possível de forma legítima e fiável</strong> para uma conta pessoal hoje; a app foi desenhada para que um método oficial (se a Vinted o disponibilizar) possa ser ligado aqui sem reconstruir nada.</p>
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Sync automático — extensão Chrome na máquina sempre ligada</h2>
        <div className="text-sm text-taupe leading-relaxed space-y-2">
          <p>A forma mais próxima de “ligação direta” que existe hoje: uma <strong className="text-ink">extensão Chrome</strong> (pasta <code>extension/</code>) corre no Chrome dessa máquina, com a tua sessão Vinted já iniciada, e envia as tuas listagens ativas, vendas, preços e fotos para esta app a cada poucos minutos — detetando mudanças de estado e vendas novas automaticamente.</p>
          <p><strong className="text-rust">Aviso:</strong> automatizar a Vinted viola os Termos de Serviço e pode levar a limites ou restrições na conta. Usa intervalo folgado (≥5 min) e por tua conta e risco. A app nunca contorna login nem proteções — usa apenas a tua sessão aberta no browser.</p>
          <ol className="list-decimal ml-5 space-y-1">
            <li>Na máquina sempre ligada: <code>chrome://extensions</code> → modo de programador → “Carregar unpacked” → escolher a pasta <code>extension/</code>.</li>
            <li>Nas opções da extensão: app URL <code>http://localhost:3000</code> (ou o IP da máquina, ex. <code>http://192.168.1.50:3000</code>) e o <code>SYNC_TOKEN</code>.</li>
            <li>Define <code>SYNC_TOKEN</code> no <code>.env</code> da app (valor aleatório) — a extensão envia-o no header <code>x-sync-token</code>; sem ele, o endpoint de sync fica protegido pela palavra-passe da app.</li>
            <li>Deixa o Chrome aberto com a Vinted; o sync corre sozinho e podes fazer “Sync now” no popup.</li>
          </ol>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="chip bg-sand">SYNC_TOKEN: {syncStatus?.syncTokenConfigured ? "configurado ✓" : "não configurado"}</span>
            <span className="chip bg-sand">último sync: {syncStatus?.lastSync ? new Date(syncStatus.lastSync).toLocaleString("pt-PT") : "nunca"}</span>
            {syncStatus?.lastSync && <span className="chip bg-moss/15 text-moss">último ciclo: {syncStatus.items ?? 0} listagens · +{syncStatus.created ?? 0} novas · {syncStatus.updated ?? 0} atualizadas · {syncStatus.priceChanges ?? 0} mudanças de preço · {syncStatus.newSales ?? 0} vendas novas · +{syncStatus.photosAdded ?? 0} fotos</span>}
          </div>
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Importar da Vinted</h2>
        <Field label="URL de uma listagem Vinted (importa metadados públicos)">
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
          <a className="btn-soft" href="/api/export/csv">⬇ CSV do inventário</a>
          <a className="btn-soft" href="/api/export/backup">⬇ Backup completo (JSON)</a>
          <a className="btn-soft" href="/api/export/photos">⬇ Backup das fotos (ZIP)</a>
          <button className="btn-danger" onClick={() => restoreRef.current?.click()} disabled={busy}>⬆ Restaurar backup…</button>
          <input ref={restoreRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ""; }} />
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-semibold">Categorias e estados</h2>
        <Field label="Categorias (separadas por vírgula)">
          <textarea className="textarea" value={cats} onChange={(e) => setCats(e.target.value)} />
        </Field>
        <Field label="Estados (separados por vírgula, em snake_case)">
          <textarea className="textarea" value={stats} onChange={(e) => setStats(e.target.value)} />
        </Field>
        <button className="btn-primary" onClick={saveLists} disabled={busy}>Guardar listas</button>
      </section>

      <section className="card p-4 space-y-2 text-sm">
        <h2 className="font-semibold">App</h2>
        <div className="flex justify-between"><span className="text-taupe">Moeda</span><span>{s?.currency || "EUR"}</span></div>
        <div className="flex justify-between"><span className="text-taupe">IA configurada (chave no servidor)</span><span>{s?.aiConfigured ? "sim ✓" : "não — a app usa modo local etiquetado"}</span></div>
        <div className="flex justify-between"><span className="text-taupe">Proteção por palavra-passe</span><span>{s?.authEnabled ? "ativa" : "inativa"}</span></div>
        {s?.authEnabled && (
          <button className="btn-soft mt-2" onClick={async () => { await api("/api/logout", { method: "POST" }); router.push("/login"); }}>Terminar sessão</button>
        )}
        <p className="text-xs text-taupe pt-2">Chaves de API (AI_API_KEY) ficam apenas no ficheiro .env no servidor — nunca são enviadas para o browser.</p>
      </section>
    </div>
  );
}
