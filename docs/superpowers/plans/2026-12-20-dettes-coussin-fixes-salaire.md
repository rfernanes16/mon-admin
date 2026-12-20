# Dettes, coussin, dépenses fixes/variables et salaire — plan

> Exécuté en ligne (superpowers:executing-plans), TDD. Validé par Rui le 20.12.2026 (« Ta proposition », puis « Oui, ajoute-la » pour le salaire).

**But :** une vue long terme juste (crédits selon contrat, seules les cartes s'accélèrent), un coussin encourageant d'un mois, un « reste à dépenser » sur les dépenses variables, et un salaire qui apparaît dans la projection.

## Contraintes

- Français (Suisse), `fmtNum` / `<Amount>` / `dateFr` ; composants existants (`card`, `eyebrow`, `Progress`, `FormModal`, `Field`).
- Une seule migration : `0006_categories_fixes.sql` (colonne `categories.is_fixed boolean`, vide = automatique). L'app doit fonctionner avant que la migration soit passée.
- Chaque tâche : `npm test` et `npx tsc --noEmit` verts ; à la fin `npm run lint` et `npm run build`.

## Tâche 1 — Dettes (`src/lib/strategy.ts`, `pilotage/debt-planner.tsx`, `forecast.ts`, `copilot/context.ts`)

- `PayoffDebt.prepayable` : vrai pour les cartes de crédit seulement.
- `simulatePayoff` : crédits, leasing, plans de paiement payent exactement leur mensualité jusqu'à zéro ; le montant en plus et les minimums de cartes libérés ne vont qu'aux cartes ; la mensualité d'un crédit terminé n'est pas réinjectée.
- Résultat : `months` (tout terminé), `cardsMonths` (cartes à zéro, 0 sans carte), `freed` (`{ month, name, amount }` à la fin de chaque crédit).
- Écran Pilotage : deux dates (« Cartes à zéro », « Toutes les dettes terminées »), la marge libérée par crédit, curseur masqué sans carte.
- Tests : un crédit 2400 à 0 % / 200 par mois finit au mois 12 avec ou sans montant en plus ; le montant en plus avance seulement les cartes ; `freed` annonce 200 au mois 12.

## Tâche 2 — Coussin (`src/lib/cushion.ts`, trésorerie, projection, forecast, strategy)

- `cushion(s)` → `{ target, floor, progress }` : objectif = 1 mois de dépenses moyennes, seuil d'alerte = max(500, 25 %), progression = liquidités / objectif (0 si inconnu).
- Ligne dorée des graphiques = objectif ; couleur d'alerte et conseils de délai = seuil (inchangé).
- Tests : snapshot vide sans NaN ; 3000 de dépenses → objectif 3000, seuil 750.

## Tâche 3 — Salaire (`forecast.ts`, trésorerie)

- `detectRecurring` : clé sans noms de mois ; pour les entrées, montant = médiane et au moins 3 mois à ±25 % de la médiane (un 13e n'empêche plus la détection).
- `buildForecast` : un revenu déclaré ne coupe plus la détection ; une entrée détectée est ignorée seulement si un revenu déclaré mensuel s'en approche (±30 %). `fc.detectedIncomes` liste les entrées détectées non déclarées.
- Trésorerie : pour chacune, « Enregistrer comme revenu prévu » (formulaire pré-rempli).
- Tests : « Salaire novembre » / « Salaire décembre » reconnu ; un mois à 9800 au milieu de 4900 → 4900 ; une prime déclarée n'efface pas le salaire détecté ; un salaire déclaré à 4900 efface le détecté.

## Tâche 4 — Fixes et variables (`src/lib/spending.ts`, migration 0006, Budget, alertes, projection)

- `isFixedCategory(c)` : `is_fixed` sinon nom (loyer, assurance, LAMal, téléphone, internet, abonnement, impôt, crédit, leasing, Serafe, transports publics…).
- `spendingSplit(s)` : fixes (prévu = budget ou moyenne 3 mois, payé, à venir) ; variables (budget, dépensé, reste, par jour, rythme par catégorie).
- Budget : deux blocs en tête ; bouton fixe/variable sur chaque catégorie (`setCategoryFixed`).
- Alertes : pas d'alerte « 80 % » sur les fixes ; alerte « rythme élevé » sur une variable dépensée > 115 % du rythme du mois.
- Projection : si au moins un budget variable est rempli, dépenses courantes = Σ variables (budget sinon moyenne) + non classées, et la page le dit.
- Tests : classement par nom et forçage ; reste et par jour ; alerte de rythme ; `dailyVariable` suit les budgets.

## Fin

Revue indépendante de la branche, corrections testées, puis demander avant de fusionner.
