/* Content script: parses the USER'S OWN Vinted pages (already logged in, in
 * their browser). Reads the rendered DOM + JSON-LD only — no credentials,
 * no hidden endpoints. Selectors are best-effort and everything is defensive.
 */

(function () {
  const PRICE_RE = /([€$£])\s?([\d]+(?:[.,]\d{1,2})?)/;
  const SOLD_RE = /sold|vendido|verkocht|vendu|vendida|verkocht/i;
  const RESERVED_RE = /reserv(ed|ado|ée|ado|at)/i;

  function itemIdFromHref(href) {
    const m = href && href.match(/\/items\/(\d+)/);
    return m ? m[1] : null;
  }

  function parseItemCards(root) {
    const items = [];
    const anchors = (root || document).querySelectorAll('a[href*="/items/"]');
    const seen = new Set();
    for (const a of anchors) {
      const id = itemIdFromHref(a.getAttribute("href"));
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const card = a.closest("div") || a;
      const text = (a.innerText || card.innerText || "").trim();
      const pm = text.match(PRICE_RE);
      const img = a.querySelector("img") || (card && card.querySelector("img"));
      const title = (img && img.alt && img.alt.trim()) || text.split("\n")[0].slice(0, 120);
      items.push({
        id,
        title: title || undefined,
        price: pm ? Number(pm[2].replace(",", ".")) : null,
        currency: pm ? pm[1] : null,
        url: a.href,
        photos: img && img.src && img.src.includes("vinted.net") ? [img.src] : [],
        status: SOLD_RE.test(text) ? "sold" : RESERVED_RE.test(text) ? "reserved" : "active",
      });
    }
    return items;
  }

  function parseJsonLd() {
    const out = [];
    for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const j = JSON.parse(el.textContent || "");
        const arr = Array.isArray(j) ? j : [j];
        for (const node of arr) {
          if (node && (node["@type"] === "Product" || node.item)) out.push(node.item || node);
        }
      } catch { /* ignore */ }
    }
    return out;
  }

  function parseItemDetail() {
    const m = location.pathname.match(/\/items\/(\d+)/);
    const id = m ? m[1] : null;
    if (!id) return { items: [], notes: ["not an item page"] };
    const nodes = parseJsonLd();
    const p = nodes.find((n) => n.offers) || nodes[0] || {};
    const offer = p.offers || {};
    const price = offer.price != null ? Number(String(offer.price).replace(",", ".")) : null;
    const text = document.body.innerText || "";
    const pm = text.match(PRICE_RE);
    const title = (p.name || document.querySelector("h1")?.innerText || "").trim().slice(0, 200);
    const imgs = [...document.querySelectorAll('img[src*="images"]')]
      .map((i) => i.src).filter((s) => /images\d*\.vinted\.net/.test(s));
    const sold = SOLD_RE.test(document.querySelector("h1")?.parentElement?.innerText || "") || /sold|vendido/i.test(text.slice(0, 2000));
    return {
      items: [{
        id,
        title: title || undefined,
        description: typeof p.description === "string" ? p.description : undefined,
        brand: typeof p.brand === "object" ? p.brand.name : p.brand || undefined,
        price: Number.isFinite(price) ? price : (pm ? Number(pm[2].replace(",", ".")) : null),
        currency: offer.priceCurrency || (pm ? pm[1] : null),
        url: location.href,
        photos: [...new Set(imgs)].slice(0, 12),
        status: sold ? "sold" : "active",
      }],
      notes: [],
    };
  }

  function getUser() {
    const a = document.querySelector('a[href*="/member/"]');
    if (a) {
      const m = a.getAttribute("href").match(/\/member\/(\d+)/);
      if (m) return m[1];
      return a.getAttribute("href").split("/member/")[1]?.split(/[/?#]/)[0] || null;
    }
    return null;
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== "vcc-collect") return;
    try {
      let res;
      if (msg.kind === "item") res = parseItemDetail();
      else res = { items: parseItemCards(document), notes: [] };
      res.user = res.user || getUser();
      sendResponse(res);
    } catch (e) {
      sendResponse({ items: [], notes: ["collect error: " + (e && e.message || e)] });
    }
    return true;
  });
})();
