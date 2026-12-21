import { evaluate } from "../src/engine.js";
import { DEFAULT_SETTINGS } from "../src/cards.js";
import assert from "node:assert";
import fs from "node:fs";
const offers = JSON.parse(fs.readFileSync(new URL("./fixtures/offres-exemple.json", import.meta.url))).offers;
const d = new Date("2026-12-20T12:00:00");
const ev = (owned, host, extra = {}) => evaluate({ ...DEFAULT_SETTINGS, ownedCards: owned }, { host, currency: "EUR", amexStatus: "seen", amountEur: 100, date: d, ...extra }, offers);

let r = ev(["revolut_ultra", "amex_gold"], "www.boutique-exemple.fr");
assert.equal(r.best.miles, 2000); assert.ok(r.warning.includes("Magasins"));
r = ev(["revolut_standard"], "boutique-exemple.fr"); assert.equal(r.best.miles, 200);   // x20 sur 0,1 pt/€
r = ev(["revolut_ultra"], "shop.mode-exemple.com"); assert.equal(r.best.miles, 1000);
r = ev(["revolut_ultra"], "livraison-exemple.eu"); assert.equal(r.best.miles, 500); assert.ok(r.warning.includes("Revolut Pay"));
r = ev(["revolut_ultra"], "ancienne-offre.fr"); assert.equal(r.best.miles, 1500);
r = ev(["revolut_ultra"], "ancienne-offre.fr", { date: new Date("2027-01-10T12:00:00") }); assert.equal(r.best.offer, null);
r = ev(["revolut_ultra"], "www.fnac.com"); assert.equal(r.best.offer, null); assert.equal(r.best.miles, 100);
console.log("OK – offres Magasins");
