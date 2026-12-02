# Vinted Command Centre

A personal, self-hostable, mobile-first PWA for managing your own Vinted resale activity:
inventory, AI listing creation, photo studio, pipeline, sales & profit tracking, analytics,
AI assistant, import/export and backups. Single user, no SaaS, no external services required.

## Stack

- **Next.js 14 (App Router) + TypeScript** — one codebase: UI + API routes, easy self-hosting (`npm start`).
- **SQLite via Node's built-in `node:sqlite`** (Node 22.5+, no native compilation) — single-file database at `data/app.db`; backups are trivial.
- **Local image storage + sharp** — photos stored in `data/uploads/`, edited server-side; originals never overwritten.
- **Tailwind CSS** — mobile-first, warm editorial design.
- **PWA** — `public/manifest.webmanifest` + `public/sw.js`; installable on iPhone (Safari → Share → Add to Home Screen) and desktop.
- **AI via a server-only adapter** (`lib/ai.ts`) — any OpenAI-compatible endpoint configured with env vars. Keys never reach the browser. Without a key, the app runs in a clearly-labelled local fallback mode.

## Run

```bash
npm install   # requires Node.js 22.5 or newer — no compilers needed
npm run build
npm start          # http://localhost:3000
```

Dev mode: `npm run dev`. Tests: `npm run test:e2e` (requires the server running on :3000).

## Configuration (`.env`, copy from `.env.example`)

| Var | Purpose |
|---|---|
| `APP_PASSWORD` | Optional. Enables password protection (cookie session) for the whole app. |
| `AI_API_BASE` / `AI_API_KEY` / `AI_MODEL` / `AI_VISION_MODEL` | Any OpenAI-compatible chat endpoint (OpenRouter, OpenAI, Ollama…). Server-side only. Vision model used for photo analysis. |
| `APP_CURRENCY` | Display currency, e.g. `EUR`. |
| `SYNC_TOKEN` | Shared secret required from the Chrome extension (`x-sync-token` header) on `/api/import/vinted-sync`. Generate: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` |
| `DATA_DIR` / `DB_PATH` / `UPLOAD_DIR` | Override storage locations. |

## Vinted integration — the honest status

- Vinted has **no public API for personal sellers**. The only official API ("Vinted Pro Integrations") is restricted to allowlisted Pro businesses.
- The internal web/app API is undocumented, protected by anti-bot systems (DataDome, TLS fingerprinting) and rate limits, and scraping/reverse-engineering it violates Vinted's Terms of Service. **This app deliberately does not use it** — no authentication bypass, no scraping.
- Supported legitimate workflows:
  1. **GDPR data export**: Vinted → Profile → Settings → Privacy → "Download your data" → import the ZIP in Settings (listings, sales, photos).
  2. **Single listing URL import**: paste a public `vinted.*` item URL; the app fetches that one page's public Open-Graph/JSON-LD metadata (title, price, description, photo) and saves it.
  3. **CSV / JSON import** of existing inventory.
- Auto-publishing or price changes **on** Vinted are **not possible legitimately** for a personal account today.
- **Browser-assisted sync (optional, at your own risk):** the `extension/` folder is a Manifest V3 Chrome extension for your always-on machine. It keeps one background Vinted tab in **your own logged-in Chrome session**, reads your wardrobe/sold pages and item pages (DOM + JSON-LD only — no credentials, no hidden endpoints, no anti-bot bypass), and POSTs them to `POST /api/import/vinted-sync` on the local app (loopback, `x-sync-token` header = `SYNC_TOKEN` from `.env`). The app upserts by Vinted ID, detects status changes and new sales, records price history, and downloads listing photos from Vinted's public image CDN. Interval is configurable (default 5 min); the popup shows last-sync status and lets you pause. **Automating Vinted violates its Terms of Service** — rate-limiting or account restriction is possible; use a long interval at your own risk. Install: `chrome://extensions` → Developer mode → Load unpacked → `extension/`.

## Features

- **Dashboard** — revenue, profit, active listings, stock value, items needing attention, what to photograph next.
- **Inventory** — full item records (all requested fields), search, filters, sorting, list & drag-and-drop pipeline views, bulk actions (status, −10/−20 % price, delete).
- **Create** — upload photos → AI analysis (fields shown with confidence, never invented, editable) → generated title/description/keywords/hashtags in **pt-PT** or English, tone & length controls, translate, price suggestion (labelled `market_data` when based on your own sold prices vs `estimate`) → save. Batch: upload many photos, process group by group.
- **Photo studio** — rotate, brightness, contrast, sharpen (clarity), crop, resize, cover images on clean white/sand/ink cards or original; edited versions saved separately from originals. Background removal via generative AI is intentionally **not** offered, because it risks misrepresenting the actual item.
- **Sales & financials** — sale price, fees, packaging, other costs, automatic net profit, price history, days-to-sell.
- **Insights** — monthly revenue/profit, category & brand performance, sell-through, stock ageing, slow movers, custom date ranges, plus the AI assistant chat with live data access.
- **Data** — CSV export/import, full JSON backup + restore, photo ZIP backup. Customisable categories and statuses in Settings.

## Project layout

```
app/            pages (dashboard, inventory, create, items/[id], sales, insights, settings, login)
app/api/        REST routes (items, photos, ai/*, import/*, export/*, stats/*, settings, login)
lib/            db.ts, items.ts, photos.ts (sharp), ai.ts (provider adapter + fallback), stats.ts, csv.ts, vinted.ts
components/     Nav, PwaRegister, ui helpers
public/sw.js    service worker · public/icons/  PWA icons
scripts/        make-icons.mjs, e2e.mjs
extension/      Chrome MV3 extension (browser-assisted Vinted sync, see above)
```
