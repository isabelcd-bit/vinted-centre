# Vinted Command Centre Sync — Chrome extension

Manifest V3 extension that syncs **your own** Vinted activity into the local
Command Centre app, from an always-on machine.

## What it does

- Keeps one background tab on your Vinted market (default `www.vinted.pt`) in
  **your already-logged-in Chrome session**.
- On a configurable interval (default 5 min) it walks ALL pages of your
  wardrobe (active + sold tab) until a page adds nothing new — i.e. your full
  listing/sales history — plus a rotating subset of item detail pages. extracts
  listing cards from the rendered DOM and item details from JSON-LD, and POSTs
  everything to `http://localhost:3000/api/import/vinted-sync` with the
  `x-sync-token` header.
- The app upserts items by Vinted ID: new listings, price changes (recorded in
  price history), status changes (reserved/sold), new sales (date + sale price
  + order ref) and listing photos (downloaded from Vinted's public image CDN).
- Popup shows last sync result and lets you sync now / pause.

## What it deliberately does NOT do

- No credentials are read, stored or sent anywhere.
- No hidden/undocumented API endpoints, no token extraction, no anti-bot
  bypass — it only reads pages your own browser can already see.
- It never writes to Vinted (no publishing, no price edits, no relisting).

## Full history vs. GDPR export

- The extension covers your **listings and sales history** (all wardrobe + sold pages).
- For the truly complete record (payments, messages, old orders, login history), use Vinted's own **GDPR "Download your data" ZIP** and import it in the app (Settings → Import). The app parses that export too.

## Warning

Automating Vinted violates its Terms of Service. Vinted may rate-limit or
restrict accounts that show automated behaviour. Use a long interval, keep
the tab human-driven, and accept the risk. This tool is for your own account
data only.

## Install

1. In the Command Centre app, set `SYNC_TOKEN` in `.env` (random hex) and
   restart: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
2. `chrome://extensions` → enable **Developer mode** → **Load unpacked** →
   select this `extension/` folder.
3. Open the extension **Options**: set app URL (`http://localhost:3000`, or
   `http://<machine-ip>:3000` if the app runs on another machine on your LAN —
   keep that port private), the same `SYNC_TOKEN`, market, interval.
4. Keep Chrome running on the always-on machine with your Vinted session.
   Click the toolbar icon → **Sync now** for an immediate run.
5. In the app, Settings shows the last sync summary.
