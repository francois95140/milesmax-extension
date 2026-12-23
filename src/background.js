import { evaluate, feeLabel, baseMilesPerEuro } from "./engine.js";
import { cardLink } from "./partners.js";
import { getSettings, getAmexOverride, getAllOffers, refreshFeed } from "./storage.js";

const tabState = new Map(); // tabId -> { host, currency, amexSeen, isCheckout }

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

async function computeFor(signals, extra = {}) {
  const settings = await getSettings();
  const offers = await getAllOffers(settings);
  const override = await getAmexOverride(signals.host);
  const amexStatus = override || (signals.amexSeen ? "seen" : "unknown");
  const result = evaluate(settings, {
    host: signals.host,
    currency: extra.currency || signals.currency || "EUR",
    amexStatus,
    revolutPay: !!signals.revolutPay,
    amountEur: extra.amountEur || 100,
    date: new Date(),
  }, offers);
  return { ...result, amexStatus, signals, settings };
}

// Ce que la bulle affiche sur la page : la carte conseillée et, s'il y en a une, l'offre du site.
function offerLabel(card, offer) {
  if (offer.rates && offer.rates[card.id] != null) return `${offer.rates[card.id]} pts/€`;
  if (offer.multiplier != null) return `×${offer.multiplier}`;
  if (offer.bonusPoints != null) return `+${offer.bonusPoints}`;
  if (offer.cashback) return offer.cashback.fixedEur != null ? `${offer.cashback.fixedEur} €` : `${Math.round(offer.cashback.percent * 100)} %`;
  return "offre";
}
function noticeFor(r, signals) {
  const b = r.best;
  const withOffer = b.offer ? b : r.ranked.find((x) => x.offer);
  const o = withOffer && withOffer.offer;
  const pick = (x) => ({ name: x.card.name, miles: x.miles, fee: feeLabel(x.card), link: cardLink(x.card) });
  const discovery = r.discovery ? {
    best: pick(b),
    free: r.bestFree && r.bestFree !== b ? pick(r.bestFree) : null,
    checkAmex: b.card.issuer === "amex" && r.amexStatus === "unknown",
  } : null;
  return {
    discovery,
    // Miles sans l'offre, et offre portée ou non par la carte conseillée.
    baseMiles: Math.round(r.amount * baseMilesPerEuro(b.card, signals.host, r.settings).rate), offerOnBest: !!b.offer, host: signals.host,
    name: b.card.name, issuer: b.card.issuer, miles: b.miles, isCheckout: !!signals.isCheckout,
    feeWarning: b.feeEur > 0 ? `${b.feeEur.toFixed(2).replace(".", ",")} € de frais de change avec cette carte.` : null,
    offer: o ? { label: offerLabel(withOffer.card, o), via: o.via, issuer: o.issuer, merchant: o.merchant, endDate: o.endDate || null } : null,
  };
}

// La police est transmise à la page en données : aucun fichier de l'extension n'est exposé aux sites.
let fontData = null;
function loadFonts() {
  fontData ??= Promise.all([400, 700].map(async (weight) => {
    const buf = new Uint8Array(await (await fetch(chrome.runtime.getURL(`fonts/b612-${weight}.woff2`))).arrayBuffer());
    let bin = "";
    for (const c of buf) bin += String.fromCharCode(c);
    return { weight, data: btoa(bin) };
  }));
  return fontData;
}

async function updateBadge(tabId) {
  const signals = tabState.get(tabId);
  if (!signals) return chrome.action.setBadgeText({ tabId, text: "" });
  const { best } = await computeFor(signals);
  if (!best) return chrome.action.setBadgeText({ tabId, text: "" });
  const isAmex = best.card.issuer === "amex";
  // Jaune = offre active, comme le panneau sur la page.
  await chrome.action.setBadgeText({ tabId, text: (isAmex ? "AMX" : "REV") + (best.offer ? "+" : "") });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: best.offer ? "#FFC917" : "#1D1D1B" });
  await chrome.action.setBadgeTextColor({ tabId, color: best.offer ? "#1D1D1B" : "#FFFFFF" });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === "signals" && sender.tab) {
      const signals = { ...msg.signals, host: hostOf(sender.tab.url) };
      tabState.set(sender.tab.id, signals);
      await updateBadge(sender.tab.id);
      const r = await computeFor(signals);
      sendResponse({ notice: r.settings.showBubble !== false && r.best ? noticeFor(r, signals) : null });
    } else if (msg.type === "getTabResult") {
      const signals = tabState.get(msg.tabId) || { host: hostOf(msg.url), currency: "EUR", amexSeen: false, isCheckout: false };
      sendResponse(await computeFor(signals, msg.extra || {}));
    } else if (msg.type === "fonts") {
      sendResponse(await loadFonts().catch(() => []));
    } else if (msg.type === "openOptions") {
      chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
    } else if (msg.type === "refreshBadge") {
      await updateBadge(msg.tabId);
      sendResponse({ ok: true });
    } else if (msg.type === "refreshFeed") {
      const s = await getSettings();
      await refreshFeed(s.offersFeedUrl);
      sendResponse({ ok: true });
    }
  })();
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => tabState.delete(tabId));
chrome.storage.onChanged.addListener(() => {
  for (const tabId of tabState.keys()) updateBadge(tabId);
});

// Le flux d'offres partagé est relu toutes les 6 heures.
chrome.alarms.create("feed", { periodInMinutes: 360 });
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "feed") refreshFeed((await getSettings()).offersFeedUrl);
});

chrome.runtime.onInstalled.addListener(async (d) => {
  refreshFeed((await getSettings()).offersFeedUrl);
  if (d.reason === "install") chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(async () => refreshFeed((await getSettings()).offersFeedUrl));
