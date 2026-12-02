const $ = (id) => document.getElementById(id);

function fmt(at) {
  if (!at) return "never";
  const d = new Date(at);
  return d.toLocaleString();
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ type: "vcc-get-state" });
  const s = res.settings || {};
  const l = res.lastSync;
  let html = `Status: <strong>${s.enabled === false ? "paused" : "enabled"}</strong> · every ${s.intervalMinutes || 5} min<br>`;
  html += `App: ${s.appUrl || "http://localhost:3000"}<br>`;
  if (l) {
    html += `Last sync: <span class="${l.ok ? "ok" : "err"}">${l.ok ? "✓ ok" : "✗ " + (l.error || "failed")}</span> — ${fmt(l.at)}<br>`;
    if (l.ok) html += `Sent ${l.sent} listings · created ${l.created} · updated ${l.updated} · price changes ${l.priceChanges} · new sales ${l.newSales} · photos +${l.photosAdded}`;
  } else {
    html += "Last sync: never";
  }
  $("state").innerHTML = html;
  $("toggle").textContent = s.enabled === false ? "Resume" : "Pause";
}

$("now").addEventListener("click", async () => {
  $("state").textContent = "Syncing… keep this browser open on Vinted.";
  const r = await chrome.runtime.sendMessage({ type: "vcc-sync-now" });
  await refresh();
  if (r && !r.ok) $("state").innerHTML += `<br><span class="err">${r.error}</span>`;
});

$("toggle").addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "vcc-get-state" });
  await chrome.runtime.sendMessage({ type: "vcc-set-enabled", enabled: res.settings.enabled === false });
  await refresh();
});

$("opts").addEventListener("click", () => chrome.runtime.openOptionsPage());

refresh();
