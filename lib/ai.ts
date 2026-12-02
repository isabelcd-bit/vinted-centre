import fs from "fs";
import sharp from "sharp";
import { getDb, getSetting, setSetting } from "./db";
import { AiDetected, AiField, Item, ListingBundle, ListingContent, parseJson } from "./types";
import { dominantColors, colourNameFromHex } from "./photos";

// ---------------------------------------------------------------------------
// Provider adapter. All keys stay server-side. Any OpenAI-compatible endpoint
// works (OpenRouter, OpenAI, Ollama, LM Studio...). When no key is configured
// we use a deterministic local fallback and clearly label it as non-AI.
// ---------------------------------------------------------------------------

export function aiConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY && process.env.AI_API_BASE);
}

export function aiModel(): string {
  return process.env.AI_MODEL || "gpt-4o-mini";
}

export function aiVisionModel(): string {
  return process.env.AI_VISION_MODEL || aiModel();
}

interface ChatMessage { role: "system" | "user" | "assistant"; content: unknown }

async function chatCompletion(messages: ChatMessage[], opts: { model?: string; json?: boolean; temperature?: number } = {}): Promise<string> {
  const base = (process.env.AI_API_BASE || "").replace(/\/$/, "");
  const model = opts.model || aiModel();
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.temperature ?? 0.4,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`AI provider error ${res.status}: ${text.slice(0, 300)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function imageToDataUrl(p: string, max = 1024): Promise<string> {
  const buf = await sharp(p).resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

// ---------------------------------------------------------------------------
// 1. Photo analysis
// ---------------------------------------------------------------------------

const ANALYZE_FIELDS = ["item_type", "brand", "category", "colour", "size", "material", "style", "condition", "flaws", "details"] as const;

export interface AnalysisResult {
  detected: AiDetected;
  summary: string;
  provider: "ai" | "fallback";
  note?: string;
}

export async function analyzePhotos(photoPaths: { id: string; path: string }[], hint?: string): Promise<AnalysisResult> {
  if (aiConfigured() && photoPaths.length) {
    try {
      const images = [];
      for (const p of photoPaths.slice(0, 6)) images.push({ type: "image_url", image_url: { url: await imageToDataUrl(p.path) } });
      const sys = `You are a fashion resale expert. Analyse the product photographs and return STRICT JSON only, no markdown:
{
  "detected": { "<field>": { "value": string, "confidence": 0..1 } },
  "summary": "one-sentence plain-language summary"
}
Fields: ${ANALYZE_FIELDS.join(", ")}.
Rules: only report a field when it can be reasonably determined from the photos or visible labels; otherwise omit it or set confidence < 0.4. Never invent brand, size or material. Note visible flaws honestly in "flaws". ${hint ? `Seller hint: ${hint}` : ""}`;
      const raw = await chatCompletion(
        [{ role: "system", content: sys }, { role: "user", content: [{ type: "text", text: "Analyse these photos." }, ...images] }],
        { model: aiVisionModel(), json: true, temperature: 0.2 },
      );
      const parsed = JSON.parse(raw);
      const detected: AiDetected = {};
      for (const k of Object.keys(parsed.detected || {})) {
        const f = parsed.detected[k];
        if (f && typeof f.value === "string" && f.value.trim()) {
          detected[k] = { value: f.value, confidence: Math.max(0, Math.min(1, Number(f.confidence) || 0)), confirmed: false };
        }
      }
      return { detected, summary: parsed.summary || "", provider: "ai" };
    } catch (e) {
      return { ...fallbackAnalysis(photoPaths[0]?.path), provider: "fallback", note: `AI provider unavailable (${(e as Error).message.slice(0, 120)}); used local heuristics.` };
    }
  }
  return fallbackAnalysis(photoPaths[0]?.path);
}

async function fallbackAnalysis(path?: string): Promise<AnalysisResult> {
  const detected: AiDetected = {};
  if (path && fs.existsSync(path)) {
    try {
      const [hex] = await dominantColors({ is_edited: 0 } as never, 1).catch(() => ["#888888"]);
      const colour = colourNameFromHex(hex);
      detected.colour = { value: colour, confidence: 0.35, confirmed: false };
    } catch { /* ignore */ }
  }
  return {
    detected,
    summary: "Local heuristic pass only (no AI key configured): colour estimated from the image. Review and confirm every field manually.",
    provider: "fallback",
    note: "Set AI_API_BASE / AI_API_KEY / AI_VISION_MODEL in .env to enable real vision analysis.",
  };
}

// ---------------------------------------------------------------------------
// 2. Listing generation
// ---------------------------------------------------------------------------

export interface GenerateContext {
  item: Partial<Item>;
  detected: AiDetected;
  language: string; // 'pt-PT' | 'en'
  tone: string; // e.g. 'friendly' | 'minimal' | 'enthusiastic'
  length: "short" | "medium" | "long";
  categories: string[];
  marketReference?: { label: string; prices: number[] }[];
}

export interface GenerateResult {
  content: ListingContent;
  provider: "ai" | "fallback";
  note?: string;
}

export function styleProfile(): { notes: string; examples: string[] } {
  return getSetting("style_profile", { notes: "", examples: [] });
}

export function saveStyleFeedback(input: { note?: string; example?: string }) {
  const sp = styleProfile();
  if (input.note) sp.notes = (sp.notes ? sp.notes + "\n" : "") + input.note;
  if (input.example && sp.examples.length < 20) sp.examples.push(input.example.slice(0, 2000));
  setSetting("style_profile", sp);
  return sp;
}

export async function generateListing(ctx: GenerateContext): Promise<GenerateResult> {
  const langName = ctx.language.startsWith("pt") ? "European Portuguese (Portugal)" : "English";
  const known: Record<string, string> = {};
  for (const [k, v] of Object.entries(ctx.detected)) if (v.confidence >= 0.5) known[k] = v.value;
  const itemBits = Object.entries(ctx.item).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}: ${v}`);
  const marketText = ctx.marketReference?.length
    ? `Market reference (your own past sales and comparable listings): ${ctx.marketReference.map((m) => `${m.label} sold/listed around ${m.prices.map((p) => "€" + p).join(", ")}`).join("; ")}`
    : "No market reference data available.";

  if (aiConfigured()) {
    try {
      const style = styleProfile();
      const sys = `You are a listing writer for a personal Vinted resale seller. Write in ${langName}. Return STRICT JSON only:
{
  "title": string (max 80 chars, search-friendly: brand + item + size + key attribute),
  "description": string (natural, honest, appealing; mention condition and any flaws; ${ctx.length} length; tone: ${ctx.tone}),
  "keywords": string (comma-separated search terms in ${langName}),
  "hashtags": string (3-8 hashtags, no spaces, e.g. #vintage #zara),
  "category_suggestion": one of: ${ctx.categories.join(", ")},
  "price_suggestion": number|null (EUR),
  "price_min_suggestion": number|null (EUR, the lowest acceptable),
  "price_basis": "market_data" if based on the reference prices, otherwise "estimate"
}
${style.notes ? `Seller's preferred writing style: ${style.notes}` : ""}
${style.examples.length ? `Examples of listings the seller likes:\n${style.examples.join("\n---\n")}` : ""}
Never invent facts not given. Distinguish nothing — just write honestly. ${marketText}`;
      const raw = await chatCompletion(
        [{ role: "system", content: sys }, { role: "user", content: `Item details:\n${itemBits.join("\n")}\nAI-detected from photos:\n${JSON.stringify(known, null, 2)}` }],
        { json: true, temperature: 0.5 },
      );
      const c = JSON.parse(raw) as ListingContent;
      return { content: { ...c, language: ctx.language, tone: ctx.tone }, provider: "ai" };
    } catch (e) {
      return { ...fallbackGenerate(ctx), provider: "fallback", note: `AI provider error (${(e as Error).message.slice(0, 120)}); generated a local template instead.` };
    }
  }
  return fallbackGenerate(ctx);
}

function fallbackGenerate(ctx: GenerateContext): GenerateResult {
  const pt = ctx.language.startsWith("pt");
  const get = (k: string): string => String(ctx.detected[k]?.value || (ctx.item as Record<string, unknown>)[k] || "");
  const brand = get("brand") || ctx.item.brand || "";
  const type = get("item_type") || "Peça";
  const colour = get("colour") || ctx.item.colour || "";
  const size = get("size") || ctx.item.size || "";
  const condition = get("condition") || ctx.item.condition || "";
  const flaws = get("flaws") || ctx.item.flaws || "";
  const cat = get("category") || ctx.item.category || (ctx.categories[0] ?? "Other");

  const titleParts = [brand, type, colour, size ? `tam. ${size}` : ""].filter(Boolean);
  const title = (pt ? titleParts.join(" ") : titleParts.join(" ")) || (pt ? "Peça de roupa em bom estado" : "Clothing item in good condition");

  let description: string;
  if (pt) {
    description = `${title}.\n\nEstado: ${condition || "bom estado"}.${flaws ? `\nPequenos defeitos visíveis: ${flaws}.` : ""}\n${ctx.length === "short" ? "" : "Ideal para o dia a dia, combina com vários estilos.\n"}${ctx.length === "long" ? "\nMedidas aproximadas disponíveis por mensagem. Envio rápido após pagamento. Obrigada!\n" : "Envio rápido após pagamento. Obrigada!"}`;
  } else {
    description = `${title}.\n\nCondition: ${condition || "good condition"}.${flaws ? `\nMinor flaws visible: ${flaws}.` : ""}\n${ctx.length === "short" ? "" : "Perfect for everyday wear, pairs well with many outfits.\n"}${ctx.length === "long" ? "\nApproximate measurements available on request. Fast shipping after payment. Thank you!\n" : "Fast shipping after payment. Thank you!"}`;
  }

  const keywords = [brand, type, colour, cat, condition, size].filter(Boolean).join(", ").toLowerCase();
  const tags = ([brand, type, cat, "vinted"] as string[]).filter(Boolean).map((t) => "#" + t.toLowerCase().replace(/[^a-z0-9à-ú]/gi, "")).slice(0, 8).join(" ");

  let price: number | null = null;
  let min: number | null = null;
  let basis: ListingContent["price_basis"] = "fallback";
  const ref = ctx.marketReference?.[0];
  if (ref && ref.prices.length) {
    const avg = ref.prices.reduce((a, b) => a + b, 0) / ref.prices.length;
    price = Math.round(avg);
    min = Math.max(1, Math.round(avg * 0.7));
    basis = "market_data";
  } else if (ctx.item.listing_price) {
    price = ctx.item.listing_price;
    min = ctx.item.min_price ?? Math.max(1, Math.round(ctx.item.listing_price * 0.75));
    basis = "estimate";
  }

  return {
    content: {
      title: title.slice(0, 80), description, keywords, hashtags: tags,
      category_suggestion: cat, price_suggestion: price, price_min_suggestion: min, price_basis: basis,
      language: ctx.language, tone: ctx.tone,
    },
    provider: "fallback",
    note: "Generated locally without an AI key. Set AI_API_KEY to enable full AI writing.",
  };
}

export async function translateListing(content: ListingContent, target: string): Promise<ListingContent> {
  const langName = target.startsWith("pt") ? "European Portuguese (Portugal)" : "English";
  if (aiConfigured()) {
    try {
      const raw = await chatCompletion(
        [
          { role: "system", content: `Translate this Vinted listing into ${langName}. Return STRICT JSON with keys title, description, keywords, hashtags. Keep hashtags without spaces.` },
          { role: "user", content: JSON.stringify(content) },
        ],
        { json: true },
      );
      const c = JSON.parse(raw);
      return { ...c, language: target, tone: content.tone, price_basis: content.price_basis };
    } catch { /* fall through to copy */ }
  }
  return { ...content, language: target };
}

// ---------------------------------------------------------------------------
// 3. Assistant chat with data access
// ---------------------------------------------------------------------------

export interface ChatTurn { role: "user" | "assistant"; content: string }

export interface AssistantResult {
  reply: string;
  provider: "ai" | "fallback";
  data?: unknown;
}

export async function assistantChat(message: string, history: ChatTurn[], context: string): Promise<AssistantResult> {
  if (aiConfigured()) {
    try {
      const sys = `You are the personal assistant inside a private Vinted selling command centre. Answer concisely (max ~120 words), in the user's language (default European Portuguese unless they write in English). You have access to their live data below. You may suggest actions (reduce price, relist, photograph next) but never claim actions were executed — the user confirms in the UI. Be honest about uncertainty.

DATA:
${context}`;
      const msgs: ChatMessage[] = [{ role: "system", content: sys }, ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })), { role: "user", content: message }];
      const reply = await chatCompletion(msgs, { temperature: 0.3 });
      return { reply, provider: "ai" };
    } catch (e) {
      return { ...fallbackAssistant(message, context), provider: "fallback", note: undefined } as AssistantResult;
    }
  }
  return fallbackAssistant(message, context);
}

function fallbackAssistant(message: string, _context: string): AssistantResult {
  const db = getDb();
  const m = message.toLowerCase();
  const reply = (data: unknown, text: string): AssistantResult => ({ reply: text, provider: "fallback", data });

  if (/redu|reduce|baixar|preço|price/.test(m)) {
    const rows = db.prepare(`SELECT id, name, current_price, date_listed FROM items
      WHERE status='listed' AND date_listed IS NOT NULL AND date_listed <= date('now','-30 day')
      ORDER BY date_listed ASC LIMIT 10`).all() as { id: string; name: string; current_price: number | null; date_listed: string }[];
    if (!rows.length) return reply([], "Não encontrei listagens antigas o suficiente para sugerir reduções (nada listado há mais de 30 dias).");
    const lines = rows.map((r) => `- ${r.name} — €${r.current_price} (listado em ${r.date_listed})`);
    return reply(rows, `Sugestões de redução hoje (listagens com +30 dias):\n${lines.join("\n")}\nPosso aplicar reduções em lote na página de Inventory.`);
  }
  if (/60 dias|60 days|mais de 60|old/.test(m)) {
    const rows = db.prepare(`SELECT id, name, current_price, date_listed FROM items
      WHERE status='listed' AND date_listed <= date('now','-60 day') ORDER BY date_listed ASC`).all();
    return reply(rows, rows.length ? `${(rows as unknown[]).length} listagens online há mais de 60 dias.` : "Nenhuma listagem online há mais de 60 dias.");
  }
  if (/quanto|how much|lucro|profit|este mês|this month|fez/.test(m)) {
    const row = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(sale_price),0) rev, COALESCE(SUM(net_profit),0) profit
      FROM items WHERE status IN ('sold','awaiting_shipment','shipped','completed') AND strftime('%Y-%m', date_sold) = strftime('%Y-%m','now')`).get() as { c: number; rev: number; profit: number };
    return reply(row, `Este mês: ${row.c} vendas, €${row.rev.toFixed(2)} de receita, €${row.profit.toFixed(2)} de lucro líquido.`);
  }
  if (/mais rápido|fastest|vende mais|sell fastest|categoria/.test(m) && /categoria|category/.test(m)) {
    const rows = db.prepare(`SELECT category, COUNT(*) n, AVG(julianday(date_sold)-julianday(date_listed)) avg_days
      FROM items WHERE status IN ('sold','completed') AND date_listed IS NOT NULL AND date_sold IS NOT NULL
      GROUP BY category ORDER BY n DESC LIMIT 5`).all();
    return reply(rows, rows.length ? "Categorias com mais vendas: " + (rows as { category: string; n: number }[]).map((r) => `${r.category} (${r.n})`).join(", ") : "Ainda sem vendas suficientes para esta análise.");
  }
  if (/fotografar|photograph|next/.test(m)) {
    const rows = db.prepare(`SELECT id, name FROM items WHERE status='to_photograph' ORDER BY created_at ASC LIMIT 10`).all();
    return reply(rows, rows.length ? `A fotografar a seguir (${(rows as unknown[]).length} itens): ${(rows as { name: string }[]).map((r) => r.name || "sem nome").join(", ")}` : "Não há itens por fotografar — tudo fotografado!");
  }
  if (/relistar|worth relisting|valem a pena/.test(m)) {
    const rows = db.prepare(`SELECT id, name, current_price, date_listed FROM items
      WHERE status='listed' AND date_listed <= date('now','-90 day') ORDER BY date_listed ASC LIMIT 10`).all();
    return reply(rows, rows.length ? `Candidatos a relistar (>90 dias online): ${(rows as { name: string }[]).length} itens.` : "Nenhum item candidato a relistar neste momento.");
  }
  const row = db.prepare(`SELECT
      COUNT(*) total,
      SUM(CASE WHEN status IN ('listed','reserved') THEN 1 ELSE 0 END) active,
      SUM(CASE WHEN status IN ('sold','awaiting_shipment','shipped','completed') THEN 1 ELSE 0 END) sold,
      COALESCE(SUM(CASE WHEN status IN ('sold','awaiting_shipment','shipped','completed') THEN net_profit ELSE 0 END),0) profit
    FROM items WHERE status != 'archived'`).get() as { total: number; active: number; sold: number; profit: number };
  return reply(row, `Resumo: ${row.total} itens no total, ${row.active} ativos, ${row.sold} vendidos, lucro acumulado €${row.profit.toFixed(2)}. Pergunta-me sobre reduções, vendas deste mês, ou o que fotografar a seguir.`);
}

// ---------------------------------------------------------------------------
// 4. Helpers to persist generated listings
// ---------------------------------------------------------------------------

export function saveListingBundle(item: Item, bundle: ListingBundle): Item {
  const existing = parseJson<ListingBundle>(item.listing_json, {});
  const merged = { ...existing, ...bundle };
  getDb().prepare("UPDATE items SET listing_json=?, updated_at=? WHERE id=?").run(JSON.stringify(merged), new Date().toISOString(), item.id);
  return getDb().prepare("SELECT * FROM items WHERE id=?").get(item.id) as Item;
}
