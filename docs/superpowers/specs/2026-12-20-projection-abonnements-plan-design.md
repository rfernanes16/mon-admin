# Projection, Abonnements, Mon plan et menu regroupé — design

Date : 20.12.2026 · validé par Rui dans la conversation (« Ta proposition me va »)

## Pourquoi

Rui n'arrive pas à se projeter sur les prochains mois : la trésorerie prévisionnelle actuelle est une courbe
à 90 jours fixe avec trois chiffres (fin du mois, point bas, dans 90 jours), cachée en bas du tableau de bord
et de Pilotage. Les conseils de gestion sont éparpillés (Pilotage, décisions du tableau de bord, copilote) sans
fil rouge. Les abonnements ne sont visibles nulle part en tant que tels. Il veut un outil structuré de A à Z
qui l'aide vraiment à mieux gérer ses finances personnelles.

## Objectifs

1. **Page « Projection »** (`/projection`)
   - Sélecteur d'horizon 30 / 60 / 90 / 120 jours (paramètre d'URL `?h=`, 90 par défaut).
   - En haut : courbe des liquidités, coussin minimal, point bas (date + montant), solde fin de mois, solde à l'horizon.
   - Tableau mois par mois sur l'horizon : revenus, fixes (récurrents + contrats), impôts (échéances `impot`),
     cartes et crédits, autres échéances / factures, dépenses courantes estimées, solde de fin de mois.
   - Liste chronologique de chaque mouvement prévu, groupée par semaine, avec sa source
     (revenu, récurrent détecté, contrat, crédit/carte, échéance, facture) et un lien vers l'endroit où le modifier.
   - « Et si… » : ajouter une dépense ponctuelle (montant + date) et/ou un remboursement supplémentaire
     d'une carte ou d'un crédit ; la courbe et le tableau sont recalculés. Rien n'est enregistré (paramètres d'URL).
2. **Page « Abonnements »** (`/abonnements`)
   - Union des débits récurrents détectés dans les relevés (`detectRecurring`, sorties uniquement)
     et des contrats de type `abonnement` (et `assurance`, regroupés à part).
   - Pour chacun : coût mensuel et annuel, prochain débit estimé, délai/date de résiliation (contrats),
     signalements : doublon probable (même catégorie Télécom/streaming, ou même marchand sur deux comptes),
     montant en hausse (dernier débit > moyenne + 5 %), récurrent non suivi comme contrat (bouton « Suivre comme contrat »).
   - Total mensuel / annuel en haut, et lien copilote « Qu'est-ce que je peux couper ? ».
3. **Page « Mon plan »** (`/plan`) : le fil rouge A → Z
   - Étapes, chacune avec progression calculée sur les vrais chiffres, statut (fait / en cours / à venir)
     et la prochaine action concrète (lien vers la bonne page ou question au copilote) :
     1. Un mois de dépenses de coussin
     2. Cartes de crédit à zéro (et plus d'intérêts)
     3. Impôts à jour (plans de recouvrement et acomptes de l'année en cours)
     4. Réserve de 3 à 6 mois
     5. 3e pilier (3a) versé cette année
     6. Investir / autres dettes (crédits, leasing) selon taux
   - Une seule étape « en cours » mise en avant ; les principes clés (payer d'abord soi-même, enveloppes,
     dettes chères d'abord, revue mensuelle) expliqués brièvement.
   - Bloc « Revue du mois » : 4-5 contrôles (relevés importés, virements d'enveloppes faits, échéances du mois, budgets dépassés).
4. **Menu regroupé** en sections : Aujourd'hui (tableau de bord) · Argent (Transactions, Budget & enveloppes, Abonnements)
   · Avenir (Projection, Mon plan, Pilotage) · Dettes (Crédits & cartes) · Papiers (Administratif)
   · Patrimoine (Investissements) · Copilote · Réglages. Sur mobile, la barre du bas garde 5 entrées
   (Accueil, Projection, Opérations, Budget, Plus) — à adapter à la nav mobile existante.
5. Le tableau de bord garde un résumé de projection (90 jours) avec un lien « Voir la projection ».

## Non-objectifs

- Pas de nouvelle table : tout se calcule depuis le snapshot existant (`loadSnapshot`).
- Pas de connexion bancaire automatique, pas de nouvelle source de données.
- Pas de refonte visuelle : on réutilise les composants (`card`, `PageHeader`, `Progress`, `ForecastChart`, `FormModal`).

## Anti-objectifs

- Une projection qui compte deux fois le même paiement (récurrent détecté + contrat + échéance) : la déduplication
  existante de `buildForecast` doit rester la seule logique, la page ne fait qu'afficher ses flux.
- Des conseils génériques non reliés aux chiffres de Rui.

## Contraintes

- Next.js 16.5 (voir `AGENTS.md` : lire `node_modules/next/dist/docs/` avant d'écrire du code), React 19, Supabase, Tailwind 4.
- Textes en français (Suisse), montants en CHF, style des pages existantes.
- La compilation doit être vérifiée localement (`npm run build` / `tsc --noEmit`) avant de pousser : Node.js à installer.

## Approches envisagées

- **A. Nouvelles pages calculées depuis le snapshot (retenue).** Réutilise `buildForecast`, `detectRecurring`,
  `debtViews`, `computeRatios` ; aucune migration. Risque faible, livrable par étapes.
- B. Stocker une projection et des abonnements en base (tables dédiées). Plus de contrôle manuel, mais doublonne
  les contrats et échéances, migration à passer : rejeté.
- C. Tout mettre dans le copilote (réponses IA). Pas de vue stable ni chiffrée : rejeté.

## Décidé par Rui

Les quatre volets ci-dessus, tels que proposés (horizon 30/60/90/120, tableau mensuel, liste chronologique, « et si »,
page abonnements, page « Mon plan », menu regroupé).

## Laissé au développeur

Découpage des composants, libellés exacts, seuils des signalements (doublon, hausse), mise en page mobile.
