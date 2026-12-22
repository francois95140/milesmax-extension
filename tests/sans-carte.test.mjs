import { evaluate, feeLabel } from "../src/engine.js";
import { DEFAULT_SETTINGS, CARD_PRESETS } from "../src/cards.js";
import { cardLink } from "../src/partners.js";
import assert from "node:assert";
import fs from "node:fs";
const offers = JSON.parse(fs.readFileSync(new URL("./fixtures/offres-exemple.json", import.meta.url))).offers;
const ev = (host, extra = {}, owned = []) => evaluate({ ...DEFAULT_SETTINGS, ownedCards: owned },
  { host, currency: "EUR", amexStatus: "seen", amountEur: 100, date: new Date("2026-12-16T12:00:00"), ...extra }, offers);
assert.deepEqual(DEFAULT_SETTINGS.ownedCards, []);

// Site avec boost Revolut
let r = ev("boutique-exemple.fr");
assert.ok(r.discovery); assert.equal(r.best.card.id, "revolut_ultra"); assert.equal(r.best.miles, 2100);
assert.equal(r.bestFree.card.id, "revolut_standard"); assert.equal(r.bestFree.miles, 210);
// Site sans offre : Amex AF KLM Platinum (1,3), et AF KLM Gold gratuite la 1re année
r = ev("fnac.com");
assert.equal(r.best.card.id, "amex_afklm_platinum"); assert.equal(r.best.miles, 130);
assert.equal(r.bestFree.card.id, "amex_afklm_gold"); assert.equal(r.bestFree.miles, 100);
// Air France
r = ev("wwws.airfrance.fr"); assert.equal(r.best.miles, 300);
// Amex refusée : on ne propose que Revolut
r = ev("fnac.com", { amexStatus: "refused" });
assert.equal(r.best.card.id, "revolut_ultra"); assert.equal(r.bestFree.card.id, "revolut_standard");
// À miles égaux (80), la moins chère des Amex MR passe devant
r = ev("fnac.com");
assert.equal(r.ranked.find((x) => x.miles === 80).card.id, "amex_blue");
// Une carte déclarée : comparaison limitée à ses cartes
r = ev("fnac.com", {}, ["revolut_metal"]);
assert.equal(r.discovery, false); assert.equal(r.bestFree, null); assert.equal(r.ranked.length, 1);
// Libellés et liens
assert.equal(feeLabel(CARD_PRESETS.revolut_standard), "sans abonnement");
assert.ok(feeLabel(CARD_PRESETS.revolut_ultra).startsWith("60"));
for (const c of Object.values(CARD_PRESETS)) assert.ok(c.monthlyFee != null && cardLink(c).url.startsWith("https://"));
const l = { revolut: { officialUrl: "https://o.test", affiliateUrl: "https://a.test" }, amex: { officialUrl: "https://o.test", affiliateUrl: "javascript:alert(1)" } };
assert.deepEqual(cardLink({ issuer: "revolut" }, l), { url: "https://a.test", affiliate: true });
assert.deepEqual(cardLink({ issuer: "amex" }, l), { url: "https://o.test", affiliate: false });
assert.equal(cardLink({ issuer: "other" }, l), null);
console.log("OK – aucune carte déclarée");
