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

  // ---------- Bulle sur la page ----------
  const SEEN_MS = 30 * 60 * 1000;          // déjà vue depuis moins de 30 min : on démarre en bulle réduite
  const HIDE_MS = 7 * 24 * 3600 * 1000;    // « Masquer sur ce site » : 7 jours
  const hostKey = location.hostname.replace(/^www\./, "");
  let ui = null;                            // { root, state }
  let lastData = null;
  let hiding = false;                       // confirmation de masquage à l'écran

  async function getLocal(key) {
    try { return (await chrome.storage.local.get(key))[key] || {}; } catch { return {}; }
  }
  async function setLocal(key, host, value) {
    try { const m = await getLocal(key); m[host] = value; await chrome.storage.local.set({ [key]: m }); } catch {}
  }

  const mi = (n) => Number(n).toLocaleString("fr-FR");
  const FIN = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 20 13 4h6l-1 16z" fill="currentColor"/></svg>`;

  // Police ajoutée depuis des données : pas de requête réseau ni de blocage par le site.
  let fontAsked = false;
  function loadFont() {
    if (fontAsked) return;
    fontAsked = true;
    chrome.runtime.sendMessage({ type: "font" }, (data) => {
      if (chrome.runtime.lastError || !data) return;
      try {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        document.fonts.add(new FontFace("MilesMax Hanken", bytes.buffer, { weight: "100 900" }));
      } catch { /* police du système à la place */ }
    });
  }

  function actionText(d) {
    if (d.offer.via === "revolut_pay") return "Paie avec le bouton <b>Revolut Pay</b>, sans saisir ta carte.";
    if (d.offer.issuer === "amex") return "Avant de payer, inscris ta carte à l'offre dans l'appli <b>Amex</b>.";
    if (d.offer.via === "app") return "Avant de payer, ouvre <b>Revolut</b>, va dans RevPoints puis Magasins, active l'offre et passe par l'appli pour revenir ici.";
    if (d.offer.via === "card") return "Paie directement avec ta carte.";
    return "Vérifie dans l'appli s'il faut passer par elle.";
  }

  const linkTo = (p, cls = "cta") => p.link
    ? `<a class="${cls}" href="${esc(p.link.url)}" target="_blank" rel="noopener noreferrer">Voir la carte${p.link.affiliate ? " (lien partenaire)" : ""}</a>` : "";

  // Aucune carte déclarée : on présente la meilleure carte du marché pour ce site.
  function discoveryBody(d) {
    const x = d.discovery;
    const aff = [x.best, x.free].some((p) => p && p.link && p.link.affiliate);
    return `<p>${esc(x.best.name)} : ${esc(x.best.fee)}.</p>${linkTo(x.best)}
      ${x.free ? `<div class="other"><p>Pour commencer sans payer : <b>${esc(x.free.name)}</b>, ${mi(x.free.miles)} miles (${esc(x.free.fee)}).</p>${linkTo(x.free, "cta alt")}</div>` : ""}
      ${x.checkAmex ? `<p>Vérifie que le site accepte American Express.</p>` : ""}
      ${aff ? `<p class="note">Lien partenaire : MilesMax peut toucher une commission. Le classement n'en dépend pas.</p>` : ""}`;
  }

  function cardHtml(d) {
    const off = d.offer, hot = off && d.offerOnBest;
    const brand = off?.issuer === "amex" ? "Amex" : "RevPoints";
    const title = hot ? (d.isCheckout ? `Active d'abord l'offre ${brand}` : `Offre ${brand} sur ${esc(d.host || hostKey)}`)
      : `Le plus de miles sur ${esc(d.host || hostKey)}`;
    const until = off?.endDate ? ` Offre valable jusqu'au ${esc(new Date(off.endDate).toLocaleDateString("fr-FR"))}.` : "";
    return `
      <div class="card" role="dialog" aria-label="MilesMax">
        <div class="head"><span class="${hot ? "hot" : ""}">${title}</span><button class="close" data-a="collapse" aria-label="Réduire">
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div>
        <p class="miles"><span data-count>${mi(d.miles)}</span> <small>miles</small></p>
        <p class="with">pour 100 € avec ${d.discovery ? "" : "ta "}<b>${esc(d.name)}</b>${hot && d.miles > d.baseMiles ? `,<br>contre ${mi(d.baseMiles)} sans l'offre` : ""}</p>
        ${hot ? `<p>${actionText(d)}${until}</p>` : ""}
        ${off && !hot ? `<p>L'offre ${brand} (${esc(off.label)}) de ce site te rapporterait moins.</p>` : ""}
        ${d.discovery ? discoveryBody(d) : ""}
        ${d.feeWarning ? `<p>${esc(d.feeWarning)}</p>` : ""}
        <div class="links">${d.discovery ? `<button data-a="options">J'ai déjà une carte</button>` : ""}<button data-a="hide">Ne plus afficher ici</button></div>
      </div>`;
  }

  function tabHtml(d) {
    const hot = d.offer && d.offerOnBest;
    const text = hot ? esc(d.offer.label) : esc(d.name.split(" ").pop());
    return `<button class="tab ${hot ? "hot" : ""}" data-a="expand" aria-label="MilesMax : ${hot ? `offre ${text} sur ce site` : `carte conseillée, ${esc(d.name)}`}">${FIN}<span>${text}</span></button>`;
  }

  // Une seule teinte, réservée à une offre active sur la carte conseillée.
  function render(d, mode, animate) {
    return `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; margin: 0; font-family: "MilesMax Hanken", system-ui, sans-serif; }
        .wrap { position: fixed; right: 0; bottom: 0; z-index: 2147483647; color: #262C33; font-size: 14px; line-height: 1.5; -webkit-font-smoothing: antialiased; }
        .card { position: absolute; right: 20px; bottom: 20px; width: min(308px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: auto; padding: 18px 20px 16px;
                background: #fff; border-radius: 14px; box-shadow: 0 0 0 1px rgba(38,44,51,.07), 0 12px 36px rgba(38,44,51,.14); }
        p + p { margin-top: 12px; } b { font-weight: 600; }
        .head { display: flex; align-items: flex-start; gap: 12px; color: #68717A; }
        .head span { flex: 1; min-width: 0; overflow-wrap: anywhere; } .head .hot { color: #3E5C76; font-weight: 500; }
        .miles { font-size: 32px; font-weight: 500; line-height: 1.2; letter-spacing: -.02em; margin-top: 8px; font-variant-numeric: tabular-nums; }
        .miles small { font-size: 16px; font-weight: 400; letter-spacing: 0; color: #68717A; }
        .miles + .with { margin-top: 2px; color: #68717A; } .with b { color: #262C33; }
        .other { margin-top: 18px; }
        .note { color: #68717A; font-size: 12px; }
        button { all: unset; box-sizing: border-box; cursor: pointer; }
        .close { flex: none; width: 28px; height: 28px; margin: -4px -8px -4px 0; display: grid; place-items: center; border-radius: 8px; color: #68717A; }
        .close:hover { background: #F4F5F6; color: #262C33; }
        .cta { display: inline-block; margin-top: 8px; padding: 7px 14px; border-radius: 8px; background: #262C33; color: #fff; font-weight: 500; text-decoration: none; }
        .cta:hover { background: #3B434C; } .cta.alt { margin-top: 8px; background: #F4F5F6; color: #262C33; } .cta.alt:hover { background: #E9EBED; }
        .links { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 16px; font-size: 13px; color: #68717A; }
        .links button:hover { color: #262C33; }
        .tab { position: absolute; right: 0; bottom: 96px; display: flex; align-items: center; gap: 7px; height: 40px; padding: 0 14px 0 12px; white-space: nowrap; background: #fff; color: #68717A;
               font-size: 15px; font-weight: 500; border-radius: 12px 0 0 12px; box-shadow: 0 0 0 1px rgba(38,44,51,.07), 0 6px 20px rgba(38,44,51,.14); }
        .tab.hot { color: #3E5C76; } .tab svg { width: 15px; height: 15px; }
        .tab:hover { padding-right: 20px; }
        button:focus-visible, .cta:focus-visible { outline: 2px solid #3E5C76; outline-offset: 2px; }
        .in .card { animation: slide .38s cubic-bezier(.2,.8,.2,1) both; }
        .in .tab { animation: slide .3s cubic-bezier(.2,.8,.2,1) both, pull .5s 1.4s ease-in-out 2; }
        @keyframes slide { from { transform: translateX(calc(100% + 20px)); } }
        @keyframes pull { 50% { padding-right: 24px; } }
        @media (prefers-reduced-motion: reduce) { .in * { animation: none !important; } }
      </style>
      <div class="wrap ${animate ? "in" : ""}">${mode === "card" ? cardHtml(d) : tabHtml(d)}</div>`;
  }

  // Le compteur monte du taux normal jusqu'au taux avec l'offre : on voit ce que l'offre change.
  function countUp(d) {
    const el = ui.root.querySelector("[data-count]");
    if (!el || !(d.offer && d.offerOnBest) || d.miles <= d.baseMiles || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now() + 450, len = 900;
    el.textContent = mi(d.baseMiles);
    (function step(now) {
      if (!el.isConnected) return;
      const k = Math.min(1, Math.max(0, (now - t0) / len));
      el.textContent = mi(Math.round(d.baseMiles + (d.miles - d.baseMiles) * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(step);
    })(performance.now());
  }

  function mount(d, mode, animate = false) {
    loadFont();
    if (!ui) {
      const host = document.createElement("milesmax-notice");
      const root = host.attachShadow({ mode: "closed" });
      document.documentElement.appendChild(host);
      ui = { host, root, mode: null, timer: null };
      root.addEventListener("click", (e) => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (a === "collapse") show(lastData, "bubble");
        else if (a === "options") { chrome.runtime.sendMessage({ type: "openOptions" }); show(lastData, "bubble"); }
        else if (a === "expand") show(lastData, "card", true);
        else if (a === "hide") hideHere();
        else if (a === "undo") unhideHere();
      });
    }
    const key = JSON.stringify([d, mode]);
    if (!animate && ui.key === key) return;                         // rien de neuf : on ne redessine pas
    ui.key = key;
    ui.mode = mode;
    ui.root.innerHTML = render(d, mode, animate);
    if (animate && mode === "card") countUp(d);
  }
  // Masquage : on le confirme, avec un retour possible, au lieu de disparaître sans explication.
  function hideHere() {
    setLocal("noticeHidden", hostKey, Date.now() + HIDE_MS);
    clearTimeout(ui.timer);
    ui.key = null;
    ui.root.querySelector(".card").innerHTML = `<p>Masqué sur ${esc(hostKey)} pendant 7 jours.</p>
      <p class="note">Pour le réafficher plus tard, clique sur l'icône MilesMax.</p>
      <div class="links"><button data-a="undo">Annuler</button></div>`;
    ui.root.querySelector("[data-a=undo]").focus({ preventScroll: true });
    hiding = true;
    ui.timer = setTimeout(() => { hiding = false; unmount(); }, 6000);
  }
  async function unhideHere() {
    hiding = false;
    const m = await getLocal("noticeHidden");
    delete m[hostKey];
    try { await chrome.storage.local.set({ noticeHidden: m }); } catch {}
    if (ui) show(lastData, "card", true);
  }

  function unmount() { if (ui) { clearTimeout(ui.timer); ui.host.remove(); ui = null; } }

  function show(d, mode, manual = false) {
    mount(d, mode, true);
    clearTimeout(ui.timer);
    if (mode === "card") {
      setLocal("noticeSeen", hostKey, Date.now());
      // la carte se réduit seule en onglet au bord de la page, sauf si l'utilisateur l'a ouverte lui-même ou s'il est au paiement
      if (!manual && !d.isCheckout) ui.timer = setTimeout(() => ui && show(lastData, "bubble"), 9000);
    }
  }

  async function onResult(res) {
    if (hiding) return;
    if (!res || !res.notice) { if (ui && !res?.keep) unmount(); return; }
    const d = res.notice;
    const hidden = (await getLocal("noticeHidden"))[hostKey];
    if (hidden && hidden > Date.now()) return;
    const prev = lastData;
    lastData = d;
    if (!d.offer && !d.isCheckout) { unmount(); return; }      // rien d'intéressant à signaler
    const seen = (await getLocal("noticeSeen"))[hostKey];
    const recentlySeen = seen && Date.now() - seen < SEEN_MS;
    const arrivedAtCheckout = d.isCheckout && !(prev && prev.isCheckout);
    if (!ui) show(d, recentlySeen && !d.isCheckout ? "bubble" : "card");
    else if (arrivedAtCheckout && d.offer) show(d, "card");        // rappel au moment de payer
    else mount(d, ui.mode);                                         // mise à jour sans animation forcée
  }

  let lastKey = "";
  function scan() {
    const signals = { currency: detectCurrency(), amexSeen: detectAmex(), isCheckout: detectCheckout(), revolutPay: detectRevolutPay(), url: location.pathname };
    const key = JSON.stringify(signals);
    if (key === lastKey) return;
    lastKey = key;
    chrome.runtime.sendMessage({ type: "signals", signals }, (res) => {
      if (chrome.runtime.lastError || !res) { lastKey = ""; return; }   // pas de réponse : nouvel essai au prochain changement
      onResult(res);
    });
  }

  scan();
  // « Réafficher » depuis la popup ou les réglages : effet immédiat, sans recharger la page.
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local" || !c.noticeHidden || ui) return;
    if (c.noticeHidden.oldValue?.[hostKey] && !c.noticeHidden.newValue?.[hostKey]) { lastKey = ""; scan(); }
  });
  // Les sites modernes changent de page sans recharger (navigation interne) et chargent
  // leurs logos de cartes en différé : on relit la page au plus toutes les 1,5 s.
  let timer = null, lastUrl = location.href;
  const obs = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (location.href !== lastUrl) { lastUrl = location.href; lastKey = ""; }
      scan();
      // Certains sites (React, Next.js) retirent les éléments ajoutés à la page : on remet la bulle.
      if (ui && !ui.host.isConnected) document.documentElement.appendChild(ui.host);
    }, 1500);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
})();
