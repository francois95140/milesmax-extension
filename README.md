# MilesMax

Extension Chrome qui te dit, sur chaque site marchand, quelle carte (Revolut ou American Express) rapporte le plus de miles, en tenant compte des boosts RevPoints de la section Magasins, des offres Amex et de Revolut Pay.

## Fonctionnalités

- Classement des cartes en miles pour le site ouvert (badge `REV` / `AMX`, `+` si une offre est active).
- Barèmes Revolut (Standard → Ultra) et Amex France (Membership Rewards, Air France KLM).
- Offres de la section Magasins de Revolut (`offres.json`), exprimées en multiplicateur de la formule.
- Détection du bouton Revolut Pay (bonus x2 minimum).
- Bandeau sur les pages de paiement, ajout d'offres à la main, flux d'offres distant (JSON).
- Avertissement sur les frais de change.

## Installer en local

1. `chrome://extensions` → activer le **Mode développeur**.
2. **Charger l'extension non empaquetée** → choisir ce dossier.

## Tests

```
npm test
```

## Mettre à jour les offres Revolut

Voir [`outils/LISEZMOI.md`](outils/LISEZMOI.md) : un enregistrement d'écran de la section Magasins est lu automatiquement et transformé en `offres.json`.

## Structure

```
manifest.json        Manifest V3
src/engine.js        Calcul et classement (sans dépendance au navigateur, testé)
src/cards.js         Barèmes des cartes et réglages par défaut
src/content.js       Détection : devise, logo Amex, Revolut Pay, page de paiement
src/background.js    Badge, flux d'offres, messages
src/storage.js       Réglages, offres perso, offres intégrées et flux distant
popup/, options/     Interface
offres.json          Offres Revolut Magasins intégrées
outils/              Lecture automatique des captures / vidéos de l'appli Revolut
tests/               Tests du moteur
```

## Avertissement

Estimations indicatives. Les taux et offres changent souvent et peuvent être personnalisés : vérifie toujours dans l'appli de ta carte avant de payer.
