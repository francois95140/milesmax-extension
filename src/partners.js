// Liens « Voir la carte » proposés quand l'utilisateur n'a déclaré aucune carte.
//
// affiliateUrl : colle ici ton lien d'affiliation (Revolut via Impact, Amex selon ses conditions).
// Tant qu'il est vide, le bouton ouvre le site officiel, sans commission ni mention de partenariat.
//
// Règles du Chrome Web Store à respecter : le lien ne s'ouvre que sur un clic de l'utilisateur,
// la mention « lien partenaire » reste visible, et l'affiliation est décrite sur la fiche de l'extension.
// Le classement ne dépend jamais de ces liens.
export const PARTNER_LINKS = {
  revolut: { officialUrl: "https://www.revolut.com/fr-FR/", affiliateUrl: "" },
  amex: { officialUrl: "https://www.americanexpress.com/fr-fr/", affiliateUrl: "" },
};

export function cardLink(card, links = PARTNER_LINKS) {
  const l = links[card.issuer];
  if (!l) return null;
  const affiliate = /^https:\/\//.test(l.affiliateUrl || "");
  return { url: affiliate ? l.affiliateUrl : l.officialUrl, affiliate };
}
