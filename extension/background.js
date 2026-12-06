/* Vinted Command Centre Sync — background service worker.
 * Keeps an always-on Chrome on a Vinted tab and periodically collects the
 * user's OWN wardrobe/sold pages, then posts them to the local app.
 * Conservative by design: slow interval, few pages per cycle, no credentials.
 */

const DEFAULTS = {
  appUrl: "http://localhost:3000",
  syncToken: "",
  enabled: true,
  intervalMinutes: 5,
  market: "www.vinted.pt",
  maxPages: 50,         // hard cap of wardrobe pages per cycle (loop stops early when a page adds no new items)
  maxDetails: 15,       // item detail pages per cycle
  collectActive: true,
  collectSold: true,
  rotateOffset: 0,      // rotates through item ids for detail pages
  detailIds: []         // remembered item ids to enrich
};

const ALARM = "vcc-sync";

// Vinted markets (Chrome rejects TLD wildcards like *.vinted.* — enumerate them)
const HOSTS = ["https://*.vinted.com/*","https://*.vinted.pt/*","https://*.vinted.fr/*","https://*.vinted.es/*","https://*.vinted.de/*","https://*.vinted.it/*","https://*.vinted.nl/*","https://*.vinted.be/*","https://*.vinted.at/*","https://*.vinted.pl/*","https://*.vinted.cz/*","https://*.vinted.sk/*","https://*.vinted.hu/*","https://*.vinted.ro/*","https://*.vinted.gr/*","https://*.vinted.lt/*","https://*.vinted.lv/*","https://*.vinted.ee/*","https://*.vinted.ie/*","https://*.vinted.dk/*","https://*.vinted.se/*","https://*.vinted.fi/*","https://*.vinted.no/*","https://*.vinted.co.uk/*","https://*.vinted.us/*","https://*.vinted.ca/*","https://*.vinted.com.br/*","https://*.vinted.com.au/*","https://*.vinted.com.mx/*","https://*.vinted.co.nz/*","https://*.vinted.ph/*","https://*.vinted.sg/*","https://*.vinted.my/*","https://*.vinted.th/*","https://*.vinted.vn/*","https://*.vinted.id/*","https://*.vinted.com.tr/*","https://*.vinted.ae/*"];

async function getSettings() {
  const s = await chrome.storage.local.get("settings");
  return { ...DEFAULTS, ...(s.settings || {}) };
}

async function saveSettings(patch) {
  const s = await getSettings();
  const next = { ...s, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

async function ensureAlarm() {
  const s = await getSettings();
  await chrome.alarms.clear(ALARM);
  if (s.enabled) {
    await chrome.alarms.create(ALARM, { periodInMinutes: Math.max(2, s.intervalMinutes || 5) });
  }
  await setBadge(s.enabled ? "on" : "off", s.enabled ? "#5F6F52" : "#8A7F6F");
}

async function setBadge(text, color) {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
  } catch { /* ignore */ }
}

chrome.runtime.onInstalled.addListener(async () => { await ensureAlarm(); });
chrome.runtime.onStartup.addListener(async () => { await ensureAlarm(); });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM) return;
  const s = await getSettings();
  if (!s.enabled) return;
  await runSync(s).catch(async (e) => {
    await chrome.storage.local.set({ lastSync: { at: new Date().toISOString(), ok: false, error: String(e && e.message || e) } });
    await setBadge("err", "#B4552D");
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "vcc-sync-now") {
    getSettings().then((s) => runSync(s))
      .then((r) => sendResponse({ ok: true, result: r }))
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
    return true;
  }
  if (msg && msg.type === "vcc-set-enabled") {
    saveSettings({ enabled: !!msg.enabled }).then(() => ensureAlarm()).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg && msg.type === "vcc-get-state") {
    Promise.all([getSettings(), chrome.storage.local.get("lastSync")]).then(([s, l]) => {
      sendResponse({ settings: s, lastSync: l.lastSync || null });
    });
    return true;
  }
});

async function waitForTabComplete(tabId, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) throw new Error("Tab closed");
    if (t.status === "complete") return t;
    await sleep(500);
  }
  return chrome.tabs.get(tabId);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getVintedTab(s) {
  const tabs = await chrome.tabs.query({ url: HOSTS });
  if (tabs && tabs.length) return tabs[0];
  const t = await chrome.tabs.create({ url: `https://${s.market}/wardrobe`, active: false });
  await waitForTabComplete(t.id);
  await sleep(2500); // let the SPA render
  return t;
}

async function navigateAndCollect(tab, url, kind, extraWait = 2500) {
  await chrome.tabs.update(tab.id, { url });
  await waitForTabComplete(tab.id);
  await sleep(extraWait);
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: "vcc-collect", kind });
  } catch (e) {
    return { items: [], notes: [`message failed on ${url}: ${e && e.message || e}`] };
  }
}

async function runSync(s) {
  await setBadge("…", "#C9A227");
  const tab = await getVintedTab(s);
  const base = `https://${s.market}`;
  const itemsById = new Map();
  const notes = [];
  let user = null;

  const merge = (res) => {
    if (!res) return;
    if (res.user && !user) user = res.user;
    for (const n of res.notes || []) notes.push(n);
    for (const it of res.items || []) {
      const id = String(it.id);
      const prev = itemsById.get(id) || {};
      itemsById.set(id, { ...prev, ...it, id });
    }
  };

  // 1) active wardrobe pages — walk ALL pages until one adds nothing new (full history), capped at maxPages
  if (s.collectActive) {
    const cap = Math.max(1, s.maxPages || 50);
    for (let p = 1; p <= cap; p++) {
      const url = p === 1 ? `${base}/wardrobe` : `${base}/wardrobe?page=${p}`;
      const before = itemsById.size;
      merge(await navigateAndCollect(tab, url, "page"));
      await sleep(1200); // be gentle
      if (itemsById.size === before) break; // page had no new items -> we've reached the end
    }
  }

  // 2) sold tab — same: walk all pages until exhausted
  if (s.collectSold) {
    const cap = Math.max(1, s.maxPages || 50);
    for (let p = 1; p <= cap; p++) {
      const url = p === 1 ? `${base}/wardrobe?tab=sold` : `${base}/wardrobe?tab=sold&page=${p}`;
      const before = itemsById.size;
      merge(await navigateAndCollect(tab, url, "page-sold"));
      await sleep(1200);
      if (itemsById.size === before) break;
    }
  }

  // 3) detail pages for a rotating subset of known ids (JSON-LD + DOM)
  const allIds = [...itemsById.keys()];
  await saveSettings({ detailIds: allIds });
  const start = s.rotateOffset % Math.max(1, allIds.length);
  const slice = allIds.slice(start, start + Math.max(1, s.maxDetails));
  if (allIds.length > s.maxDetails) {
    const rest = allIds.slice(0, start);
    slice.push(...rest.slice(0, Math.max(1, s.maxDetails) - slice.length));
  }
  for (const id of slice) {
    const res = await navigateAndCollect(tab, `${base}/items/${id}`, "item", 1800);
    merge(res);
    if (res && res.items && res.items[0]) {
      const d = res.items[0];
      itemsById.set(String(d.id), { ...(itemsById.get(String(d.id)) || {}), ...d, id: String(d.id) });
    }
    await sleep(900);
  }
  await saveSettings({ rotateOffset: (start + slice.length) % Math.max(1, allIds.length) });

  // back to wardrobe so the always-on tab shows something useful
  await chrome.tabs.update(tab.id, { url: `${base}/wardrobe` }).catch(() => {});

  const payload = {
    source: "chrome-extension",
    collectedAt: new Date().toISOString(),
    user,
    items: [...itemsById.values()],
    notes,
  };

  const res = await fetch(`${s.appUrl.replace(/\/$/, "")}/api/import/vinted-sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(s.syncToken ? { "x-sync-token": s.syncToken } : {}),
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  const lastSync = {
    at: new Date().toISOString(),
    ok: res.ok,
    http: res.status,
    sent: payload.items.length,
    ...(res.ok ? body : { error: body.error || `HTTP ${res.status}` }),
  };
  await chrome.storage.local.set({ lastSync });
  await setBadge(res.ok ? "✓" : "err", res.ok ? "#5F6F52" : "#B4552D");
  return lastSync;
}
