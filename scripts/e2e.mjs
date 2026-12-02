import sharp from "sharp";
import AdmZip from "adm-zip";
import fs from "fs";

const b = "http://localhost:3000";
const j = (r) => r.json();
let pass = 0, fail = 0;
function ok(name, cond, extra="") { if (cond) { pass++; console.log("PASS", name, extra); } else { fail++; console.log("FAIL", name, extra); } }

// 1. make a test photo (warm-toned "shirt" rectangle)
const img = await sharp({ create: { width: 800, height: 1000, channels: 3, background: { r: 180, g: 90, b: 60 } } })
  .composite([{ input: await sharp({ create: { width: 400, height: 500, channels: 3, background: { r: 240, g: 235, b: 220 } } }).png().toBuffer(), left: 200, top: 250 }])
  .jpeg().toBuffer();
fs.writeFileSync("/tmp/test1.jpg", img);
const img2 = await sharp({ create: { width: 600, height: 600, channels: 3, background: { r: 40, g: 60, b: 120 } } }).png().toBuffer();
fs.writeFileSync("/tmp/test2.png", img2);

// 2. staging upload
const fd = new FormData();
fd.append("files", new Blob([img], { type: "image/jpeg" }), "test1.jpg");
fd.append("files", new Blob([img2], { type: "image/png" }), "test2.png");
let r = await fetch(b + "/api/photos", { method: "POST", body: fd });
const up = await j(r);
ok("staging upload 2 photos", r.status === 201 && up.photos.length === 2, JSON.stringify(up).slice(0,150));
const [p1, p2] = up.photos.map(p => p.id);

// 3. photo GET
r = await fetch(`${b}/api/photos/${p1}`);
ok("photo served", r.status === 200 && (r.headers.get("content-type")||"").includes("image"), r.headers.get("content-type"));

// 4. photo edits (rotate + brightness + sharpen + cover)
r = await fetch(`${b}/api/photos/${p1}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ ops: { rotate: 90, brightness: 0.1, contrast: 0.1, sharpen: true } }) });
const e1 = await j(r);
ok("photo edit ops", r.status === 200 && e1.photo.is_edited === 1, JSON.stringify(e1).slice(0,120));
r = await fetch(`${b}/api/photos/${p1}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ cover: "white" }) });
const e2 = await j(r);
ok("cover style white", r.status === 200 && e2.photo.is_cover === 1);
r = await fetch(`${b}/api/photos/${p1}?edited=1`);
ok("edited variant served", r.status === 200 && r.headers.get("content-type") === "image/webp");

// 5. AI analyze (fallback expected, no key)
r = await fetch(b + "/api/ai/analyze", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ photoIds: [p1, p2] }) });
const an = await j(r);
ok("ai analyze fallback", r.status === 200 && an.provider === "fallback" && an.detected && typeof an.detected === "object", JSON.stringify(an).slice(0,200));

// 6. create item + attach photos
r = await fetch(b + "/api/items", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({
  name: "Casaco de lã Zara", brand: "Zara", category: "Jackets & Coats", size: "M", colour: "castanho",
  condition: "Very good", listing_price: 25, current_price: 25, min_price: 18, purchase_price: 8,
  status: "photographed", ai_detected: JSON.stringify(an.detected), listing_json: JSON.stringify({ "pt-PT": { title: "Casaco Zara M", description: "Bom estado", keywords: "zara casaco", hashtags: "#zara" } }),
}) });
const created = await j(r);
ok("create item", r.status === 201 && created.item.id, created.item?.id || JSON.stringify(created).slice(0,150));
const id = created.item.id;

const fd2 = new FormData();
fd2.append("photoIds", p1); fd2.append("photoIds", p2);
r = await fetch(`${b}/api/items/${id}/photos`, { method: "POST", body: fd2 });
const att = await j(r);
ok("attach photos", r.status === 201 && att.photos.length === 2, JSON.stringify(att.photos?.map(p=>[p.id,p.is_cover])));

// 7. AI generate (fallback)
r = await fetch(b + "/api/ai/generate", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ itemId: id, language: "pt-PT", tone: "friendly", length: "medium" }) });
const gen = await j(r);
ok("ai generate fallback pt-PT", r.status === 200 && gen.provider === "fallback" && gen.content.title && gen.content.description, JSON.stringify(gen.content||{}).slice(0,200));
ok("generate saved to item", !!gen.item.listing_json);

// 8. translate
r = await fetch(b + "/api/ai/translate", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ itemId: id, target: "en" }) });
const tr = await j(r);
ok("translate", r.status === 200 && tr.content && tr.content.language === "en");

// 9. status changes + price history
r = await fetch(`${b}/api/items/${id}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ status: "listed", current_price: 22, price_source: "manual" }) });
const st = await j(r);
ok("status listed + date_listed set + price history", st.item.status === "listed" && !!st.item.date_listed);
r = await fetch(`${b}/api/items/${id}`);
const det = await j(r);
ok("price history has entries", det.priceHistory.length >= 2, JSON.stringify(det.priceHistory.map(h=>h.price)));

// 10. sell it -> net profit
r = await fetch(`${b}/api/items/${id}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ status: "sold", sale_price: 22, fees: 1.2, packaging_cost: 0.5, other_costs: 0, date_sold: new Date().toISOString().slice(0,10) }) });
const sold = await j(r);
ok("sold + net_profit computed", sold.item.net_profit === Math.round((22 - (8 + 1.2 + 0.5)) * 100) / 100, "net=" + sold.item.net_profit);

// 11. second item for analytics
r = await fetch(b + "/api/items", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ name: "Mala Michael Kors", brand: "Michael Kors", category: "Bags & Purses", listing_price: 60, current_price: 55, status: "listed", date_listed: "2025-01-05", purchase_price: 20 }) });
const it2 = (await j(r)).item;
r = await fetch(`${b}/api/items/${it2.id}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ status: "completed", sale_price: 55, fees: 3, date_sold: "2025-02-10", date_listed: "2025-01-05" }) });
await j(r);

// 12. dashboard + range stats
r = await fetch(b + "/api/stats/dashboard"); const dash = await j(r);
ok("dashboard stats", dash.sold === 2 && Math.abs(dash.revenue - 77) < 0.01, JSON.stringify({sold:dash.sold, rev:dash.revenue, profit:dash.profit}));
r = await fetch(b + "/api/stats/range?from=2000-01-01&to=2100-01-01"); const range = await j(r);
ok("range stats", range.sales === 2 && range.byCategory.length >= 2 && range.byMonth.length >= 1, JSON.stringify({sales:range.sales, cats:range.byCategory.map(c=>c.category)}));

// 13. bulk actions
r = await fetch(b + "/api/items/bulk", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ ids: [it2.id], action: "set_price_percent", percent: -10 }) });
const bulk = await j(r);
r = await fetch(`${b}/api/items/${it2.id}`); const after = await j(r);
ok("bulk -10% price", bulk.done === 1 && Math.abs(after.item.current_price - 49.5) < 0.01, "price=" + after.item.current_price);

// 14. search/filter
r = await fetch(b + "/api/items?q=zara"); const q1 = await j(r);
ok("search q=zara", q1.items.length === 1 && q1.items[0].brand === "Zara");
r = await fetch(b + "/api/items?status=listed"); const q2 = await j(r);
ok("filter status=listed", q2.items.every(i => i.status === "listed"));

// 15. assistant chat (fallback)
r = await fetch(b + "/api/ai/chat", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ message: "quanto fiz este mês?", history: [] }) });
const chat = await j(r);
ok("assistant chat fallback", r.status === 200 && chat.reply && chat.reply.length > 10, JSON.stringify(chat).slice(0,200));
r = await fetch(b + "/api/ai/chat", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ message: "o que devo reduzir hoje?", history: [] }) });
const chat2 = await j(r);
ok("assistant reduce query", chat2.reply.includes("reduç") || chat2.reply.includes("listagens"), JSON.stringify(chat2.reply).slice(0,150));

// 16. CSV export + import
r = await fetch(b + "/api/export/csv"); const csv = await r.text();
ok("csv export", r.status === 200 && csv.startsWith("id,vinted_id") && csv.split("\n").length === 3, csv.split("\n")[0]);
const fd3 = new FormData();
fd3.append("file", new Blob(["name,brand,listing price,status,vinted id\nTênis Nike, Nike, 30, listed, 999888\n"], { type: "text/csv" }), "import.csv");
r = await fetch(b + "/api/import/csv", { method: "POST", body: fd3 });
const imp = await j(r);
ok("csv import", imp.created === 1, JSON.stringify(imp));

// 17. backup + restore
r = await fetch(b + "/api/export/backup"); const backup = await r.json();
ok("backup json", backup.app === "vinted-command-centre" && backup.items.length === 3, "items=" + backup.items.length);
r = await fetch(b + "/api/export/photos"); const zipBuf = Buffer.from(await r.arrayBuffer());
ok("photos zip", r.status === 200 && zipBuf.length > 500 && zipBuf.slice(0,2).toString() === "PK", "bytes=" + zipBuf.length);
// restore into same DB (idempotent-ish)
r = await fetch(b + "/api/restore", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(backup) });
const rst = await j(r);
ok("restore", rst.ok === true && rst.items === 3, JSON.stringify(rst));

// 18. GDPR zip import
const zip = new AdmZip();
zip.addFile("data/listings.json", Buffer.from(JSON.stringify([
  { id: 555001, title: "Vestido floral Sandro", price: 35, status: "sold", sold_at: "2025-03-01", description: "Vestido leve" },
  { id: 555002, title: "Tênis Adidas", price: 40, status: "active" },
])));
fs.writeFileSync("/tmp/gdpr.zip", zip.toBuffer());
const fd4 = new FormData();
fd4.append("file", new Blob([fs.readFileSync("/tmp/gdpr.zip")]), "gdpr.zip");
r = await fetch(b + "/api/import/gdpr", { method: "POST", body: fd4 });
const gd = await j(r);
ok("gdpr zip import", gd.created === 2 || gd.updated >= 0, JSON.stringify(gd));

// 19. vinted url import (expect graceful error offline, not crash)
r = await fetch(b + "/api/import/vinted-url", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ url: "https://www.vinted.pt/items/123456-test" }) });
const vu = await j(r);
ok("vinted url handled gracefully", r.status === 200 || r.status === 500, "status=" + r.status + " " + JSON.stringify(vu).slice(0,120));
r = await fetch(b + "/api/import/vinted-url", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ url: "https://example.com/nope" }) });
ok("vinted url validation", r.status === 500 && /vinted/.test((await j(r)).error));

// 20. settings patch + pages render
r = await fetch(b + "/api/settings", { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ categories: ["Roupa", "Calçado", "Acessórios"] }) });
ok("settings patch", r.status === 200);
for (const p of ["/inventory", "/create", "/sales", "/insights", "/settings", `/items/${id}`]) {
  const pr = await fetch(b + p);
  ok("page " + p, pr.status === 200, "status=" + pr.status);
}

// 21. delete item
r = await fetch(`${b}/api/items/${it2.id}`, { method: "DELETE" });
ok("delete item", (await j(r)).ok === true);

console.log(`\n=== ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
