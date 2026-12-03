# Security Review — Vinted Command Centre

**Prepared for:** security manager review
**Repo:** https://github.com/isabelcd-bit/vinted-centre
**Default branch at time of writing:** `vibe/vinted-command-centre-2b200e` (commit `cee05e6`); `main` at commit `cee05e6`
**Machine:** Isabel's MacBook Pro (macOS Darwin 25.5.0, Apple Silicon, Node.js v26.14.0)
**Scope:** everything installed and executed on this machine to run the app, per the user's request.

---

## 1. What this software is (and is not)

- A **single-user, personal web application** ("Vinted Command Centre") that runs only on this machine. It manages the user's own Vinted resale inventory: items, photos, listings, sales, profit, analytics.
- It is **not** a hosted/SaaS service, not multi-user, not exposed to the internet by design.
- Source code is fully auditable in the GitHub repo above (119 files, MIT-style personal project). No obfuscation.

## 2. What was installed on this machine

| Item | Details | Installed how |
|---|---|---|
| Node.js v26.14.0 | JavaScript runtime — **already present before this project** (nothing new installed; the app only requires Node ≥ 22.5) | pre-existing |
| npm packages (from `package.json` / `package-lock.json`) | `next@14.2.35`, `react`, `react-dom`, `sharp@^0.33.5` (prebuilt binaries, no compiler), `adm-zip` (pure JS); dev-only: `typescript`, `tailwindcss`, `postcss`, `autoprefixer`, `@types/*` | `npm install` (downloads over HTTPS from registry.npmjs.org) |
| PWA icons | 4 PNG files in `public/icons/`, generated **locally** by `scripts/make-icons.mjs` via the `postinstall` npm hook (uses `sharp`) | automatic with `npm install` |
| Chrome extension (OPTIONAL — not yet installed) | see section 6 | manual "Load unpacked" from `extension/` |

**Nothing was installed system-wide. No `sudo` was used. No services/daemons were registered.**
An earlier version of the app depended on `better-sqlite3`, which requires native compilation and **failed to build on Node 26**; it was removed from the project (commit `cee05e6`) and the app now uses Node's built-in SQLite (`node:sqlite`). The old project folder (if still present) should simply be deleted — it contains only failed build artifacts in `node_modules/`.

## 3. What runs on the machine, and when

Only while the user deliberately runs it in a terminal:

1. `npm install` — one-time package download/install.
2. `npm run build` — compiles the app locally (no network calls except telemetry, see §8).
3. `npm start` — starts a **local web server on TCP port 3000**, bound to the machine. Runs until the terminal is closed (Ctrl+C). No auto-start at boot.

No background processes, cron jobs, launch agents, or system services are created.

## 4. Where data lives on this machine

Everything is inside the project folder:

- `data/app.db` — SQLite database (inventory, photos metadata, prices, settings, activity log). Created by Node's built-in `node:sqlite`.
- `data/uploads/` — uploaded/edited photos (originals are never overwritten; edits are saved as separate files).
- `.env` (user-created) — optional secrets: `APP_PASSWORD`, `SYNC_TOKEN`, AI API keys. Never sent anywhere by the app code.
- `node_modules/`, `.next/` — installed packages and build output.

No data is written outside the project folder. No cloud storage, no external database.

## 5. All network connections the software can make

| Destination | When | What is sent |
|---|---|---|
| `registry.npmjs.org` | only during `npm install` | package downloads (HTTPS) |
| `api.github.com` / `github.com` | only if the user updates the code | repo download (HTTPS) |
| AI provider endpoint (e.g. OpenRouter/OpenAI) — **only if `AI_API_KEY` is configured in `.env`; it is not configured by default** | when using AI features (photo analysis, listing writing, chat) | item photos (resized) and item text, to the configured AI provider, over HTTPS. Keys stay local. |
| `vinted.*` website (e.g. vinted.pt) | (a) "Import from URL" feature — one public listing page per click; (b) only if the Chrome extension is installed — see §6 | (a) a GET of the listing URL; response metadata stored locally. (b) extension reads pages in the user's own logged-in browser. **No credentials are read or sent by the app.** |
| `images*.vinted.net` (Vinted's public image CDN) | only when importing/syncing a listing that has photos | image downloads (public URLs), stored locally |
| Nothing else | — | the app has no analytics, no tracking, no "phone home" code |

The app listens **only on port 3000** and only on this machine's local/LAN interface usage. It does not open inbound connections to the internet.

## 6. The optional Chrome extension (`extension/` folder) — NOT yet installed

- Manifest V3. Requested permissions: `storage` (local settings), `alarms` (sync timer), `tabs`; host access limited to `https://*.vinted.*/*` and `http://localhost:3000`.
- Behavior if installed: keeps one background tab on Vinted **in the user's own logged-in browser session**, reads the rendered pages of the user's own wardrobe/sold listings and item pages (DOM + JSON-LD), and POSTs them to `http://localhost:3000/api/import/vinted-sync` with a shared secret header (`x-sync-token` = `SYNC_TOKEN`).
- It **cannot and does not**: read passwords or cookies, call hidden/authenticated API endpoints programmatically, bypass any login or anti-bot system, or write anything to Vinted.
- **Compliance note:** automating Vinted violates Vinted's Terms of Service and carries a risk of rate-limiting or account restriction. It is optional, pausable, and off by default.

## 7. Secrets and credentials

- `APP_PASSWORD` (optional app login), `SYNC_TOKEN` (extension shared secret), `AI_API_KEY` (optional) live only in the local `.env` file and in server process memory. They are never embedded in client-side JavaScript sent to the browser (AI calls are proxied server-side).
- The sync endpoint requires the `SYNC_TOKEN` header (or the app password session) — verified by tests (401 without it).
- No Vinted credentials are ever stored by the app or the extension.

## 8. Known risks and recommendations

1. **LAN exposure:** the app on port 3000 is reachable by other devices on the same Wi-Fi. Recommendation: keep `APP_PASSWORD` set (it is required for this to be safe), and/or firewall port 3000, and never forward it to the internet.
2. **Next.js telemetry:** Next.js may send anonymous, aggregate usage statistics to Vercel. To disable permanently: run `npx next telemetry disable` in the project folder. (Nothing personal is included, but disclose it.)
3. **npm supply chain:** `npm install` trusts registry.npmjs.org and the pinned versions in `package-lock.json`. The lockfile is committed in the repo, so installs are reproducible and auditable (`npm ci` uses it exactly).
4. **Extension ToS risk:** see §6 — optional and off by default.
5. **AI provider:** if an `AI_API_KEY` is added later, item photos/text are sent to that provider — choose one whose data policy is acceptable (e.g. EU-hosted or self-hosted Ollama, in which case nothing leaves the machine).
6. **Physical security:** the SQLite DB and photos are unencrypted on disk — standard for a local app; rely on FileVault (on by default on macOS).

## 9. How to verify what is running

- Code integrity: compare against the repo commits listed on page 1 (`git log` shows `cee05e6` etc.).
- Installed packages: `package-lock.json` lists every package and exact version with integrity hashes.
- Running processes: `npm start` shows as a single `next-server` process; stop it with Ctrl+C in its terminal. Check with: `lsof -i :3000`.
- Outbound connections of the app: only those listed in §5.

## 10. How to remove everything completely

1. Close the terminal running `npm start` (Ctrl+C).
2. In Chrome (if the extension was installed): `chrome://extensions` → remove "Vinted Command Centre Sync".
3. Delete the project folder (contains the DB, photos, `.env` — this deletes all app data).
4. Optionally: `npx next telemetry disable` was the only global change (telemetry flag); Node.js was pre-existing and can stay.
5. Nothing else remains on the machine.
