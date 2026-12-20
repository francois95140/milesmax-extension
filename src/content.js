// Détecte la devise, la présence d'American Express et les pages de paiement.
(() => {
  const SYMBOLS = [
    ["EUR", /€|\bEUR\b/g], ["USD", /US\$|\$|\bUSD\b/g], ["GBP", /£|\bGBP\b/g],
    ["CHF", /\bCHF\b/g], ["XOF", /\bFCFA\b|\bXOF\b/g], ["JPY", /¥|\bJPY\b/g],
    ["CAD", /\bCAD\b|CA\$/g], ["MAD", /\bMAD\b|\bDH\b/g],
  ];

  function findInJson(obj, key) {
    if (!obj || typeof obj !== "object") return null;
    if (typeof obj[key] === "string") return obj[key];
    for (const v of Object.values(obj)) {
      const r = findInJson(v, key);
      if (r) return r;
    }
    return null;
  }

  function detectCurrency() {
    const meta = document.querySelector(
      'meta[property="product:price:currency"], meta[property="og:price:currency"], meta[itemprop="priceCurrency"], [itemprop="priceCurrency"]'
    );
    const metaVal = meta && (meta.getAttribute("content") || meta.textContent);
    if (metaVal && /^[A-Z]{3}$/.test(metaVal.trim())) return metaVal.trim();

    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const c = findInJson(JSON.parse(s.textContent), "priceCurrency");
        if (c && /^[A-Z]{3}$/.test(c)) return c;
      } catch { /* JSON invalide, on ignore */ }
    }

    const text = (document.body?.innerText || "").slice(0, 60000);
    let best = null, bestCount = 0;
    for (const [code, re] of SYMBOLS) {
      const n = (text.match(re) || []).length;
      if (n > bestCount) { best = code; bestCount = n; }
    }
    return best || "EUR";
  }

  function detectAmex() {
    const re = /american\s*express|\bamex\b/i;
    if (re.test((document.body?.innerText || "").slice(0, 80000))) return true;
    for (const el of document.querySelectorAll("img, svg, [aria-label], [title], iframe")) {
      const hay = [el.getAttribute("alt"), el.getAttribute("src"), el.getAttribute("aria-label"),
        el.getAttribute("title"), el.getAttribute("class"), el.getAttribute("data-card-type")].join(" ");
      if (re.test(hay)) return true;
    }
    return false;
  }

  function detectRevolutPay() {
    const re = /revolut\s*pay/i;
    for (const el of document.querySelectorAll("button, a, img, svg, [aria-label], [title], iframe, [class*='revolut' i], [id*='revolut' i]")) {
      const hay = [el.textContent?.slice(0, 80), el.getAttribute("alt"), el.getAttribute("aria-label"), el.getAttribute("title"),
        el.getAttribute("src"), el.getAttribute("class"), el.getAttribute("id")].join(" ");
      if (re.test(hay) || /revolut\.com\/(pay|checkout)|merchant\.revolut/i.test(hay)) return true;
    }
    return false;
  }

  function detectCheckout() {
    const url = location.href.toLowerCase();
    if (/checkout|paiement|payment|panier|commande|cart|basket|booking|reservation|pay\b/.test(url)) return true;
    return !!document.querySelector(
      'input[autocomplete="cc-number"], input[name*="cardnumber" i], input[name*="card_number" i], iframe[src*="stripe"], iframe[src*="adyen"], iframe[src*="checkout.com"]'
    );
  }

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let toastShown = false;
  function showToast(best, warning) {
    if (toastShown || !best) return;
    toastShown = true;
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;";
    const root = host.attachShadow({ mode: "closed" });
    const color = best.issuer === "amex" ? "#2E77BB" : "#191C1F";
    root.innerHTML = `
      <style>
        .t{font:14px/1.4 system-ui,-apple-system,sans-serif;background:#fff;color:#111;border-radius:14px;
           box-shadow:0 8px 30px rgba(0,0,0,.18);padding:14px 16px;max-width:300px;border-left:6px solid ${color};}
        .h{font-weight:700;margin-bottom:4px} .w{color:#b45309;font-size:12px;margin-top:6px}
        button{all:unset;cursor:pointer;float:right;color:#888;font-size:16px;margin-left:8px}
      </style>
      <div class="t"><button aria-label="Fermer">✕</button>
        <div class="h">Paie avec ta ${esc(best.name)}</div>
        ${best.offer ? `<div style="color:#0E9F6E;font-weight:600">Offre ${esc(best.offer)} active</div>` : ""}
        <div>≈ ${best.miles} miles pour 100 € dépensés</div>
        ${warning ? `<div class="w">${esc(warning)}</div>` : ""}
      </div>`;
    root.querySelector("button").onclick = () => host.remove();
    document.documentElement.appendChild(host);
    setTimeout(() => host.remove(), 15000);
  }

  let lastKey = "";
  function scan() {
    const signals = { currency: detectCurrency(), amexSeen: detectAmex(), isCheckout: detectCheckout(), revolutPay: detectRevolutPay() };
    const key = JSON.stringify(signals);
    if (key === lastKey) return;
    lastKey = key;
    chrome.runtime.sendMessage({ type: "signals", signals }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      if (res.showToast) showToast(res.best, res.warning);
    });
  }

  scan();
  // Les pages de paiement chargent souvent leurs logos de cartes en différé.
  let timer = null, runs = 0;
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => { scan(); if (++runs > 20) obs.disconnect(); }, 1200);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
})();
