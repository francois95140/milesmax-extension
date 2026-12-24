import { CARD_PRESETS } from "../src/cards.js";
import { getSettings, saveSettings, getFeed, getAllOffers, getHiddenSites, unhide } from "../src/storage.js";
import { isOfferActive, feeLabel } from "../src/engine.js";

const $ = (id) => document.getElementById(id);
let settings = await getSettings();

const fr = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

function describe(card) {
  let rate;
  if (card.milesPerEuro != null) rate = `${fr(card.milesPerEuro)} mile par €${card.bonus ? `, ${fr(card.bonus.milesPerEuro)} chez Air France et KLM` : ""}`;
  else rate = card.pointsPerEuro >= 1 ? `${fr(card.pointsPerEuro)} point par €` : `1 point tous les ${Math.round(1 / card.pointsPerEuro)} €`;
  // Les frais communs à toutes les Amex sont affichés une fois, sous le titre.
  return card.fx?.base && !CARD_PRESETS[card.id] ? `${rate}, ${fr(card.fx.base * 100)} % de frais hors euro` : rate;
}

function cardCheckbox(card, container) {
  const row = document.createElement("label");
  row.className = "opt";
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = settings.ownedCards.includes(card.id);
  row.classList.toggle("on", cb.checked);
  cb.onchange = () => {
    const set = new Set(settings.ownedCards);
    cb.checked ? set.add(card.id) : set.delete(card.id);
    settings.ownedCards = [...set];
    row.classList.toggle("on", cb.checked);
    save();
  };
  const cell = (text, cls) => { const e = document.createElement("span"); e.textContent = text; if (cls) e.className = cls; return e; };
  row.append(cb, cell(card.name.replace(/^(Revolut|Amex) /, ""), "name"), cell(describe(card)), cell(feeLabel(card)));
  container.appendChild(row);
  return row;
}

function renderCards() {
  $("revolutCards").innerHTML = ""; $("amexCards").innerHTML = ""; $("customList").innerHTML = "";
  for (const c of Object.values(CARD_PRESETS)) {
    cardCheckbox(c, c.issuer === "revolut" ? $("revolutCards") : $("amexCards"));
  }
  const fx = CARD_PRESETS.amex_gold.fx?.base;
  $("amexFx").textContent = fx ? `${fr(fx * 100)} % de frais sur les achats hors euro` : "";
  if (settings.customCards.length) {
    const h = document.createElement("h3"); h.textContent = "Autres cartes";
    $("customList").appendChild(h);
    for (const c of settings.customCards) {
      const row = cardCheckbox(c, $("customList"));
      const del = document.createElement("button");
      del.textContent = "Supprimer"; del.className = "small";
      del.onclick = (e) => {
        e.preventDefault();
        settings.customCards = settings.customCards.filter((x) => x.id !== c.id);
        settings.ownedCards = settings.ownedCards.filter((id) => id !== c.id);
        save("Carte supprimée"); renderCards();
      };
      row.lastElementChild.replaceWith(del);
    }
  }
}

const NUMS = ["revolutToMiles", "amexMrToMiles", "revolutPayMultiplier"];
const BOOLS = ["revolutOverLimit", "showBubble"];
for (const k of NUMS) {
  $(k).value = settings[k];
  $(k).oninput = () => { const v = parseFloat($(k).value); if (!isNaN(v)) { settings[k] = v; save(); } };
}
for (const k of BOOLS) {
  $(k).checked = settings[k];
  $(k).onchange = () => { settings[k] = $(k).checked; save(); };
}

$("addCustom").onclick = () => {
  const name = $("cName").value.trim();
  const rate = parseFloat($("cRate").value);
  const missing = !name || isNaN(rate);
  $("customError").hidden = !missing;
  if (missing) { $("customError").textContent = "Indique un nom et un nombre de miles par €."; return; }
  const fx = (parseFloat($("cFx").value) || 0) / 100;
  const card = { id: "custom_" + Date.now(), issuer: $("cIssuer").value, name, milesPerEuro: rate, fx: { base: fx, weekend: 0, overLimit: 0 } };
  settings.customCards = [...settings.customCards, card];
  settings.ownedCards = [...settings.ownedCards, card.id];
  ["cName", "cRate", "cFx"].forEach((id) => ($(id).value = ""));
  save("Carte ajoutée"); renderCards();
};

async function renderHidden() {
  const sites = Object.keys(await getHiddenSites());
  $("hiddenBox").hidden = !sites.length;
  $("hiddenCount").textContent = `Panneau masqué sur ${sites.join(", ")}.`;
}
$("unhideAll").onclick = async () => { await unhide(); renderHidden(); };

async function renderOverrides() {
  const { amexOverrides = {} } = await chrome.storage.local.get("amexOverrides");
  const n = Object.keys(amexOverrides).length;
  $("overrideCount").textContent = n
    ? `Tu as répondu « Amex acceptée ? » pour ${n} site${n > 1 ? "s" : ""}.` : "Tu n'as encore répondu « Amex acceptée ? » pour aucun site.";
  $("resetOverrides").hidden = !n;
}
$("resetOverrides").onclick = async () => { await chrome.storage.local.remove("amexOverrides"); renderOverrides(); };

let t;
async function save(text = "Réglages enregistrés") {
  await saveSettings(settings);
  $("saved").textContent = text;
  $("saved").classList.add("on");
  clearTimeout(t); t = setTimeout(() => $("saved").classList.remove("on"), 1600);
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const VIA = { app: "Par l'appli", card: "En payant par carte", revolut_pay: "Avec Revolut Pay", unknown: "À vérifier" };
const CARD_NAMES = Object.fromEntries(Object.values(CARD_PRESETS).map((c) => [c.id, c.name]));

function describeOffer(o) {
  const parts = [];
  if (o.rates) for (const [id, v] of Object.entries(o.rates)) parts.push(`${fr(v)} points par € avec ${CARD_NAMES[id] || id}`);
  if (o.multiplier != null) parts.push(`×${fr(o.multiplier)}`);
  if (o.domainToCheck) parts.push("adresse du site à confirmer");
  if (o.note) parts.push(o.note);
  if (o.spendCapEur) parts.push(`jusqu'à ${o.spendCapEur} € dépensés`);
  if (o.bonusPoints != null) parts.push(`+${o.bonusPoints} points ou miles${o.minSpendEur ? ` dès ${o.minSpendEur} €` : ""}`);
  if (o.cashback) {
    const c = o.cashback;
    parts.push(c.fixedEur != null ? `${c.fixedEur} € remboursés` : `${(c.percent * 100).toFixed(1).replace(".", ",")} % remboursés`);
    if (c.minSpendEur) parts.push(`dès ${c.minSpendEur} €`);
    if (c.capEur != null) parts.push(`max ${c.capEur} €`);
  }
  return parts.join(", ");
}

const plain = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

async function renderOffers() {
  const feed = await getFeed();
  const all = (await getAllOffers(settings)).map((o) => ({ ...o, mine: o.source === "perso" }));
  const q = plain($("offerSearch").value.trim());
  // Tes offres d'abord, puis par ordre alphabétique.
  const rows = all.filter((o) => !q || plain(`${o.merchant} ${o.domains.join(" ")}`).includes(q))
    .sort((a, b) => b.mine - a.mine || String(a.merchant).localeCompare(String(b.merchant), "fr"));
  $("offerCount").textContent = q ? `${rows.length} sur ${all.length}` : `${all.length} offre${all.length > 1 ? "s" : ""}`;
  const body = $("offersBody");
  body.innerHTML = rows.length ? "" : `<tr><td colspan="4">${q ? "Aucun marchand à ce nom." : "Aucune offre enregistrée."}</td></tr>`;
  for (const o of rows) {
    const tr = document.createElement("tr");
    if (!isOfferActive(o)) tr.className = "expired";
    tr.innerHTML = `
      <td><b>${esc(o.merchant)}</b><small>${esc(o.domains[0])}${o.domains.length > 1 ? ` et ${o.domains.length - 1} autre${o.domains.length > 2 ? "s" : ""}` : ""}</small></td>
      <td>${esc(o.issuer === "amex" ? "Amex" : "Revolut")} ${esc(describeOffer(o))}${o.endDate ? `<small>Jusqu'au ${esc(new Date(o.endDate).toLocaleDateString("fr-FR"))}</small>` : ""}</td>
      <td>${esc(VIA[o.via] || "À vérifier")}</td>
      <td></td>`;
    if (o.mine) {
      const del = document.createElement("button");
      del.textContent = "Supprimer"; del.className = "small";
      del.onclick = () => { settings.myOffers = settings.myOffers.filter((x) => x.id !== o.id); save("Offre supprimée"); renderOffers(); };
      tr.lastElementChild.appendChild(del);
    }
    body.appendChild(tr);
  }
  const n = feed.offers?.length || 0;
  $("feedStatus").textContent = feed.error ? `Le fichier n'a pas pu être lu : ${feed.error}`
    : feed.fetchedAt ? `${n} offre${n > 1 ? "s" : ""} reçue${n > 1 ? "s" : ""} le ${new Date(feed.fetchedAt).toLocaleString("fr-FR")}.`
    : "Aucune adresse enregistrée.";
}
$("offerSearch").oninput = renderOffers;

$("offersFeedUrl").value = settings.offersFeedUrl || "";
$("offersFeedUrl").onchange = () => { settings.offersFeedUrl = $("offersFeedUrl").value.trim(); save(); };
$("refreshFeed").onclick = async () => {
  settings.offersFeedUrl = $("offersFeedUrl").value.trim();
  await save();
  $("feedStatus").textContent = "Mise à jour…";
  await chrome.runtime.sendMessage({ type: "refreshFeed" });
  renderOffers();
};

renderCards();
renderHidden();
renderOverrides();
renderOffers();
