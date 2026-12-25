import { setAmexOverride, getSettings, saveSettings, getHiddenSites, unhide } from "../src/storage.js";
import { candidateCards, feeLabel } from "../src/engine.js";
import { cardLink } from "../src/partners.js";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "XOF", "CAD", "JPY", "MAD", "AED", "THB", "Autre"];
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => Math.abs(n).toFixed(2).replace(".", ",") + " €";
const mi = (n) => n.toLocaleString("fr-FR");
const fmt = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

const AMEX_LABELS = {
  seen: "Logo repéré sur la page",
  accepted: "D'après ta réponse",
  refused: "D'après ta réponse",
  unknown: "Logo pas repéré sur la page",
};

let tab, currencyOverride = null;

for (const c of CURRENCIES) {
  const o = document.createElement("option");
  o.value = c === "Autre" ? "OTHER" : c; o.textContent = c;
  $("currency").appendChild(o);
}

// « Offre Nike : 20 points + 1 de base par euro », en une phrase.
function offerText(x) {
  if (!x.offer) return "";
  const o = x.offer;
  const base = x.card.pointsPerEuro ?? x.card.milesPerEuro;
  const boost = o.rates?.[x.card.id] ?? (o.multiplier != null ? base * o.multiplier : null);
  const unit = (x.card.milesPerEuro != null ? "mile" : "point") + (boost >= 2 ? "s" : "");
  const parts = [];
  if (boost != null) parts.push(o.stacksWithBase === false ? `${fmt(boost)} ${unit} par euro` : `${fmt(boost)} ${unit} + ${fmt(base)} de base par euro`);
  if (x.bonusMiles) parts.push(`${mi(x.bonusMiles)} miles offerts`);
  if (x.cashbackEur) parts.push(`${eur(x.cashbackEur)} remboursés, non comptés ici`);
  const end = o.endDate ? ` jusqu'au ${new Date(o.endDate).toLocaleDateString("fr-FR")}` : "";
  const name = o.id === "auto_revolut_pay" ? "Revolut Pay" : `Offre ${o.merchant || ""}`.trim();
  return `${name}${end} : ${parts.join(", ")}`;
}

function linkButton(card, cls = "cta") {
  const l = cardLink(card);
  return l ? `<a class="${cls}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">Voir la carte${l.affiliate ? " (lien partenaire)" : ""}</a>` : "";
}

function renderAdvice(r) {
  const b = r.best;
  const out = [];
  if (!b) {
    out.push(`<p>Tu as indiqué que ce site refuse Amex. Corrige-le plus bas si ce n'est plus le cas, ou ajoute une autre carte dans les réglages.</p>`);
  } else {
    // « Vérifie que le site accepte Amex » est déjà posé en question juste en dessous.
    out.push(...r.warnings.filter((m) => !/accepte American Express/.test(m)).map((m) => `<p>${esc(m)}</p>`));
  }
  if (r.discovery && b) {
    const f = r.bestFree && r.bestFree.card.id !== b.card.id ? r.bestFree : null;
    const aff = [b, f].some((x) => x && cardLink(x.card)?.affiliate);
    out.push(`<div><p>${esc(b.card.name)} coûte ${esc(feeLabel(b.card).replace(/^sans abonnement$/, "0 €"))}.</p>${linkButton(b.card)}</div>`);
    if (f) out.push(`<div class="free"><p>Pour commencer sans payer : <b>${esc(f.card.name)}</b>, ${mi(f.miles)} miles (${esc(feeLabel(f.card))}).</p>${linkButton(f.card, "cta alt")}</div>`);
    out.push(`<p class="muted">Aucune carte cochée : toutes sont comparées. <a href="#" id="declare">J'ai déjà une carte</a></p>`);
    if (aff) out.push(`<p class="muted">Lien partenaire : MilesMax peut toucher une commission. Le classement n'en dépend pas.</p>`);
  }
  $("advice").innerHTML = out.join("");
  if ($("declare")) $("declare").onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
}

async function render() {
  const extra = { amountEur: Number($("amount").value) || 100 };
  if (currencyOverride) extra.currency = currencyOverride;
  const r = await chrome.runtime.sendMessage({ type: "getTabResult", tabId: tab.id, url: tab.url, extra });
  const b = r.best;

  const cur = currencyOverride || r.signals.currency || "EUR";
  $("currency").value = CURRENCIES.includes(cur) ? cur : "OTHER";
  $("amexStatus").textContent = AMEX_LABELS[r.amexStatus] || AMEX_LABELS.unknown;
  $("amexYes").setAttribute("aria-pressed", r.amexStatus === "accepted" || r.amexStatus === "seen");
  $("amexNo").setAttribute("aria-pressed", r.amexStatus === "refused");

  $("cardName").textContent = !b ? "Aucune de tes cartes ne passe ici" : `${r.discovery ? "Le plus de miles :" : "Paie avec"} ${b.card.name}`;
  $("milesLine").hidden = $("amountLine").hidden = !b;
  $("miles").textContent = b ? mi(b.miles) : "";
  $("host").textContent = r.signals.host ? ` sur ${r.signals.host}` : "";
  $("offerLine").textContent = b ? offerText(b) : "";
  $("offerLine").hidden = !b?.offer;
  // La question Amex remonte quand la réponse change le conseil ; sinon elle reste dans les options.
  if (b?.card.issuer === "amex" && r.amexStatus === "unknown") $("amexSlot").appendChild($("amexRow"));
  else $("siteOptions").querySelector("summary").after($("amexRow"));
  renderAdvice(r);

  // Barres à l'échelle : la longueur est proportionnelle aux miles.
  const rows = r.discovery ? r.ranked.slice(0, 5) : r.ranked;
  const max = rows[0]?.miles || 1;
  const ol = $("ranking");
  ol.innerHTML = "";
  for (const x of rows) {
    const li = document.createElement("li");
    if (x === rows[0]) li.className = "top";
    const notes = [b?.offer ? "" : offerText(x), x.feeEur > 0 ? `${eur(x.feeEur)} de frais de change` : "", r.discovery ? feeLabel(x.card) : ""].filter(Boolean);
    li.innerHTML = `<span class="name">${esc(x.card.name)}</span><span class="n">${mi(x.miles)}</span><div class="bar"></div>
      ${notes.map((n) => `<small>${esc(n.replace(/^./, (c) => c.toUpperCase()))}</small>`).join("")}`;
    li.querySelector(".bar").style.width = `${Math.max(1, (x.miles / max) * 100)}%`;
    ol.appendChild(li);
  }
  for (const x of r.excluded) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="name muted">${esc(x.card.name)}</span><small>${esc(x.reason)}</small>`;
    ol.appendChild(li);
  }
  $("rankingBox").hidden = ol.children.length < 2;
}

function hostName() {
  try { return new URL(tab.url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

async function setAmex(value) {
  const host = new URL(tab.url).hostname.replace(/^www\./, "");
  await setAmexOverride(host, value);
  await chrome.runtime.sendMessage({ type: "refreshBadge", tabId: tab.id });
  render();
}

// Panneau masqué sur ce site : on le dit, et on permet de le remettre.
async function renderHidden() {
  const end = (await getHiddenSites())[hostName()];
  $("hiddenLine").hidden = !end;
  if (end) $("hiddenLine").firstElementChild.textContent = `Panneau masqué ici jusqu'au ${new Date(end).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
}
$("unhide").onclick = async () => { await unhide(hostName()); renderHidden(); };

// ---------- Ajout rapide d'une offre ----------
async function fillCardSelect() {
  const settings = await getSettings();
  $("oCard").innerHTML = "";
  for (const c of candidateCards(settings).cards) {
    const o = document.createElement("option");
    o.value = c.id; o.textContent = c.name; o.dataset.issuer = c.issuer;
    $("oCard").appendChild(o);
  }
}

$("oType").onchange = () => {
  const cb = $("oType").value === "bonus";
  $("rateFields").hidden = cb; $("cbFields").hidden = !cb;
};

const offerError = (text) => { $("offerError").textContent = text; $("offerError").hidden = !text; };
const num = (id) => { const v = parseFloat($(id).value); return isNaN(v) ? null : v; };

$("saveOffer").onclick = async () => {
  const sel = $("oCard").selectedOptions[0];
  if (!sel) return;
  offerError("");
  const host = new URL(tab.url).hostname.replace(/^www\./, "");
  const offer = {
    id: "perso_" + Date.now(), merchant: host.split(".")[0].replace(/^./, (c) => c.toUpperCase()),
    domains: [host], issuer: sel.dataset.issuer, via: $("oVia").value, source: "perso",
  };
  if ($("oType").value === "rate") {
    if (num("oRate") == null) return offerError("Indique le nombre de points par €.");
    offer.rates = { [sel.value]: num("oRate") };
    if (num("oSpendCap") != null) offer.spendCapEur = num("oSpendCap");
  } else {
    if (num("oBonus") == null) return offerError("Indique le nombre de points ou miles bonus.");
    offer.bonusPoints = num("oBonus");
    if (num("oMin") != null) offer.minSpendEur = num("oMin");
    if (offer.issuer === "amex") offer.eurOnly = true;
  }
  if ($("oEnd").value) offer.endDate = $("oEnd").value;

  const settings = await getSettings();
  settings.myOffers = [...(settings.myOffers || []), offer];
  await saveSettings(settings);
  $("addOffer").open = false;
  await chrome.runtime.sendMessage({ type: "refreshBadge", tabId: tab.id });
  render();
};

$("amount").addEventListener("input", render);
$("currency").addEventListener("change", (e) => { currencyOverride = e.target.value; render(); });
$("amexYes").onclick = () => setAmex("accepted");
$("amexNo").onclick = () => setAmex("refused");
$("openOptions").onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };

[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
fillCardSelect();
render();
renderHidden();
