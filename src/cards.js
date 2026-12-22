// Barèmes vérifiés en décembre 2026 (sources : revolut.com, help.revolut.com,
// americanexpress.com/fr, milesopedia.fr). Tout est modifiable dans les options.

// monthlyFee : cotisation en €/mois (annuelle ÷ 12) ; firstYearFree : gratuite la 1re année.
const AFKLM_DOMAINS = ["airfrance.", "klm.", "transavia.", "hertz."];

export const CARD_PRESETS = {
  // ---------- Revolut (RevPoints, France) ----------
  revolut_standard: {
    id: "revolut_standard", monthlyFee: 0, issuer: "revolut", name: "Revolut Standard",
    pointsPerEuro: 0.1, // 1 point / 10 €
    fx: { base: 0, weekend: 0.01, overLimit: 0.01 }, // 1 % au-delà de 1 000 €/mois
  },
  revolut_plus: {
    id: "revolut_plus", monthlyFee: 3.99, issuer: "revolut", name: "Revolut Plus",
    pointsPerEuro: 0.1,
    fx: { base: 0, weekend: 0.005, overLimit: 0.005 }, // 0,5 % au-delà de 3 000 €/mois
  },
  revolut_premium: {
    id: "revolut_premium", monthlyFee: 10.99, issuer: "revolut", name: "Revolut Premium",
    pointsPerEuro: 0.25, // 1 point / 4 €
    fx: { base: 0, weekend: 0, overLimit: 0 },
  },
  revolut_metal: {
    id: "revolut_metal", monthlyFee: 18.99, issuer: "revolut", name: "Revolut Metal",
    pointsPerEuro: 0.5, // 1 point / 2 €
    fx: { base: 0, weekend: 0, overLimit: 0 },
  },
  revolut_ultra: {
    id: "revolut_ultra", monthlyFee: 60, issuer: "revolut", name: "Revolut Ultra",
    pointsPerEuro: 1, // 1 point / 1 €
    fx: { base: 0, weekend: 0, overLimit: 0 },
  },

  // ---------- American Express Membership Rewards (France) ----------
  amex_blue: {
    id: "amex_blue", monthlyFee: 5, firstYearFree: true, issuer: "amex", program: "mr", name: "Amex Blue",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_green: {
    id: "amex_green", monthlyFee: 7.92, firstYearFree: true, issuer: "amex", program: "mr", name: "Amex Green",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_gold: {
    id: "amex_gold", monthlyFee: 21, issuer: "amex", program: "mr", name: "Amex Gold",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_platinum: {
    id: "amex_platinum", monthlyFee: 59, issuer: "amex", program: "mr", name: "Amex Platinum",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },

  // ---------- Air France KLM - American Express (miles directs) ----------
  // Barème : americanexpress.com/fr/conseils-paiement/prix-cartes
  amex_afklm: {
    id: "amex_afklm", monthlyFee: 5.41, firstYearFree: true, issuer: "amex", program: "direct", name: "Amex Air France KLM Silver",
    milesPerEuro: 0.5, bonus: { domains: AFKLM_DOMAINS, milesPerEuro: 1 },
    fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_afklm_gold: {
    id: "amex_afklm_gold", monthlyFee: 21, firstYearFree: true, issuer: "amex", program: "direct", name: "Amex Air France KLM Gold",
    milesPerEuro: 1, bonus: { domains: AFKLM_DOMAINS, milesPerEuro: 1.5 },
    fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_afklm_platinum: {
    id: "amex_afklm_platinum", monthlyFee: 66, issuer: "amex", program: "direct", name: "Amex Air France KLM Platinum",
    milesPerEuro: 1.3, bonus: { domains: AFKLM_DOMAINS, milesPerEuro: 3 },
    fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
};

export const DEFAULT_SETTINGS = {
  ownedCards: [],             // vide : on compare toutes les cartes et on conseille la meilleure
  revolutToMiles: 1,          // 1 RevPoint = 1 mile (Flying Blue, jusqu'à 1:1)
  amexMrToMiles: 0.8,         // 5 points MR = 4 miles Flying Blue
  revolutOverLimit: false,    // l'utilisateur a déjà dépassé sa limite de change du mois
  showBubble: true,           // bulle sur la page : site avec une offre, et rappel au paiement
  customCards: [],            // cartes personnalisées ajoutées par l'utilisateur
  revolutPayMultiplier: 2,    // Revolut : « au moins le double de RevPoints » avec Revolut Pay
  offersFeedUrl: "",          // URL d'un fichier JSON d'offres partagé (mis à jour par toi ou des partenaires)
  myOffers: [],               // offres ajoutées à la main depuis la popup
};
