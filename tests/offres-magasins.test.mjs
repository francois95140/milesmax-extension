import { evaluate } from "../src/engine.js";
import { DEFAULT_SETTINGS } from "../src/cards.js";
import assert from "node:assert";
import fs from "node:fs";
const offers = JSON.parse(fs.readFileSync(new URL("../offres.json", import.meta.url))).offers;
const d = new Date("2026-12-20T12:00:00");
const ev = (owned, host, extra={}) => evaluate({...DEFAULT_SETTINGS, ownedCards: owned}, {host, currency:"EUR", amexStatus:"seen", amountEur:100, date:d, ...extra}, offers);
let r = ev(["revolut_ultra","amex_gold"], "www.nike.com"); assert.equal(r.best.miles, 2000); assert.ok(r.warning.includes("Magasins"));
r = ev(["revolut_ultra"], "www.temu.com"); assert.equal(r.best.miles, 2000);
r = ev(["revolut_ultra"], "store.google.com"); assert.equal(r.best.miles, 1900);
r = ev(["revolut_ultra"], "www.ubereats.com"); assert.equal(r.best.miles, 500); assert.ok(r.warning.includes("Revolut Pay"));
r = ev(["revolut_ultra"], "m.uber.com"); assert.equal(r.best.miles, 1500);
r = ev(["revolut_standard"], "www.nike.com"); assert.equal(r.best.miles, 200);   // x20 sur 0,1 pt/€
r = ev(["revolut_ultra"], "www.amazon.fr"); assert.equal(r.best.miles, 200);
r = ev(["revolut_ultra"], "www.fnac.com"); assert.equal(r.best.offer, null); assert.equal(r.best.miles, 100);
r = ev(["revolut_ultra"], "m.uber.com", {date:new Date("2027-01-10T12:00:00")}); assert.equal(r.best.offer, null);
console.log("OK – offres Magasins");
