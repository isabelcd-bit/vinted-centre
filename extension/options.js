const $ = (id) => document.getElementById(id);

async function load() {
  const { settings } = await chrome.storage.local.get("settings");
  const s = settings || {};
  $("appUrl").value = s.appUrl || "http://localhost:3000";
  $("syncToken").value = s.syncToken || "";
  $("market").value = s.market || "www.vinted.pt";
  $("intervalMinutes").value = s.intervalMinutes || 5;
  $("maxPages").value = s.maxPages || 50;
  $("maxDetails").value = s.maxDetails || 15;
  $("enabled").checked = s.enabled !== false;
  $("collectActive").checked = s.collectActive !== false;
  $("collectSold").checked = s.collectSold !== false;
}

$("save").addEventListener("click", async () => {
  await chrome.storage.local.set({
    settings: {
      appUrl: $("appUrl").value.trim().replace(/\/$/, "") || "http://localhost:3000",
      syncToken: $("syncToken").value.trim(),
      market: $("market").value.trim() || "www.vinted.pt",
      intervalMinutes: Math.max(2, Number($("intervalMinutes").value) || 5),
      maxPages: Math.min(200, Math.max(1, Number($("maxPages").value) || 50)),
      maxDetails: Math.min(100, Math.max(1, Number($("maxDetails").value) || 15)),
      enabled: $("enabled").checked,
      collectActive: $("collectActive").checked,
      collectSold: $("collectSold").checked,
    },
  });
  chrome.runtime.sendMessage({ type: "vcc-set-enabled", enabled: $("enabled").checked });
  $("status").textContent = "Saved ✓ (sync interval restarted)";
  setTimeout(() => ($("status").textContent = ""), 2500);
});

load();
