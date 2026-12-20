# Projection, Abonnements, Mon plan et menu regroupé — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter trois pages calculées depuis le snapshot (Projection 30/60/90/120 j avec « et si », Abonnements, Mon plan A→Z) et regrouper le menu par sections.

**Architecture:** Toute la logique va dans des modules purs de `src/lib/` (testés avec Vitest), les pages serveur dans `src/app/(app)/<page>/page.tsx` ne font qu'afficher. `buildForecast` reste la seule source des flux prévus (pas de double comptage). Aucune migration Supabase.

**Tech Stack:** Next.js 16.5 (App Router, server components, `searchParams` en Promise), React 19, Supabase, Tailwind 4, recharts, lucide-react, Vitest (ajouté).

**Spec:** `docs/superpowers/specs/2026-12-20-projection-abonnements-plan-design.md`

## Global Constraints

- Lire `node_modules/next/dist/docs/` (pages, `searchParams`, `Link`) avant d'écrire une page : « This is NOT the Next.js you know ».
- Textes en français (Suisse), montants CHF formatés avec `fmtNum` / `<Amount>`, dates avec `dateFr` (`src/lib/format.ts`).
- Réutiliser `card`, `card-pad`, `eyebrow`, `PageHeader`, `Progress`, `Empty`, `ForecastChart`, `FormModal`, `Field` ; pas de nouvelle dépendance runtime.
- Horizons autorisés : 30, 60, 90, 120 jours ; 90 par défaut.
- Pas de nouvelle table ; pas de changement de schéma.
- Chaque tâche finit par `npx tsc --noEmit` et `npm test` verts ; la dernière par `npm run build` et `npm run lint`.

## Review Focus

- `?h=abc`, `?h=365`, `?h=` : horizon ramené à 90 (valeurs hors liste refusées) — test `parseHorizon` (Task 2).
- « Et si » avec une date passée ou au-delà de l'horizon, ou un montant vide/négatif/non numérique : date passée → demain (comme les échéances), au-delà → ignorée, montant invalide → pas de flux — tests `applyWhatIf` (Task 2).
- Snapshot vide (aucune opération, aucun revenu, aucune dette) : pages rendues sans `NaN`, étapes du plan « à venir » avec action « importer un relevé » — tests `monthlyBreakdown`, `listSubscriptions`, `planSteps` sur snapshot vide (Tasks 2-4).
- Horizon qui coupe un mois : la ligne du mois partiel ne compte que les jours couverts de dépenses courantes, et la somme des lignes = `fc.end − fc.start` — test `monthlyBreakdown` (Task 2).
- Un même abonnement présent comme récurrent détecté **et** comme contrat : une seule ligne (source « contrat » prioritaire) — test `listSubscriptions` (Task 3).

---

### Task 1: Outillage de test et état de départ

**Files:**
- Modify: `package.json` (devDependency `vitest`, script `"test": "vitest run"`)
- Create: `vitest.config.ts` (alias `@` → `./src`, `environment: "node"`)
- Create: `src/lib/__tests__/fixtures.ts`

**Interfaces:**
- Produces: `makeSnapshot(over?: Partial<Snapshot>): Snapshot` — snapshot vide valide (tableaux vides, `totals` à 0, `fx: { CHF: 1 }`, `profile: null`), utilisé par tous les tests.
- Produces: `tx(date: string, amount: number, description: string, extra?: Partial<Transaction>): Transaction`.

- [ ] **Step 1:** `npm ci`, puis `npx tsc --noEmit` et `npm run build` sur la branche avant tout changement. Expected : verts (sinon noter les erreurs existantes et s'arrêter pour en parler).
- [ ] **Step 2:** `npm i -D vitest`, ajouter le script et la config ; `vi.mock("server-only", () => ({}))` dans un `setupFiles` si un module testé l'importe.
- [ ] **Step 3:** Écrire `fixtures.ts` et un test `fixtures.test.ts` : `buildForecast(makeSnapshot(), 90).points.length === 91` et `end === 0`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `Tests : Vitest et snapshot de test`.

### Task 2: Projection (logique + page)

**Files:**
- Modify: `src/lib/forecast.ts` — `Flow.source` gagne `"impot"` : une échéance `kind === "impot"` produit `source: "impot"` au lieu de `"echeance"`.
- Create: `src/lib/projection.ts`
- Create: `src/lib/__tests__/projection.test.ts`
- Create: `src/app/(app)/projection/page.tsx`, `src/app/(app)/projection/what-if.tsx`
- Modify: `src/app/(app)/tresorerie-section.tsx` — lien « Voir la projection » vers `/projection`.

**Interfaces:**
- Consumes: `buildForecast(s, horizonDays): Forecast`, `Flow`, `debtViews(s)`.
- Produces:
  - `HORIZONS = [30, 60, 90, 120] as const`; `parseHorizon(v: string | string[] | undefined): 30 | 60 | 90 | 120`
  - `type MonthRow = { month: string /* AAAA-MM */; income: number; fixed: number /* recurrent + contrat */; taxes: number; debts: number /* credit */; other: number /* echeance + facture */; variable: number /* négatif */; endBalance: number }`
  - `monthlyBreakdown(fc: Forecast): MonthRow[]` — montants signés (sorties négatives), `variable = −dailyVariable × jours du mois couverts par l'horizon`, `endBalance` = solde du dernier point du mois.
  - `type WeekGroup = { weekStart: string /* lundi AAAA-MM-JJ */; flows: Flow[]; total: number }`; `groupByWeek(flows: Flow[]): WeekGroup[]`
  - `type WhatIf = { label?: string; amount?: number; date?: string; debtId?: string; extra?: number }`; `parseWhatIf(sp: Record<string, string | string[] | undefined>): WhatIf` (paramètres `si_libelle`, `si_montant`, `si_date`, `si_dette`, `si_extra`)
  - `applyWhatIf(s: Snapshot, w: WhatIf): Snapshot` — copie : dépense ponctuelle ajoutée comme échéance `{ title: label ?? "Dépense prévue", kind: "autre", amount, due_date: date, done: false }` ; remboursement extra = échéance supplémentaire « Remboursement anticipé · <nom> » à la prochaine date de la dette **et** solde de la dette diminué de `extra`.

- [ ] **Step 1: tests qui échouent** (`projection.test.ts`)
  - `parseHorizon("60") === 60`, `parseHorizon("365") === 90`, `parseHorizon("abc") === 90`, `parseHorizon(undefined) === 90`, `parseHorizon(["30"]) === 30`.
  - `monthlyBreakdown` : snapshot avec 1 revenu déclaré mensuel de 5000 le 25, 1 échéance `impot` de 246.95 dans 11 jours, `avgMonthlyExpense = 3000` ; horizon 60 → somme de toutes les colonnes de toutes les lignes ≈ `fc.end − fc.start` (à 1 CHF près, arrondis des points) ; la ligne contenant l'échéance a `taxes === −246.95` ; `variable` de la première ligne = `−100 × jours restants du mois`.
  - `monthlyBreakdown(buildForecast(makeSnapshot(), 30))` : aucune valeur `NaN`.
  - `groupByWeek` : flux du lundi et du dimanche suivant dans le même groupe ; groupes triés ; `total` = somme.
  - `applyWhatIf` : `{ amount: 500, date: <dans 10 j> }` → `buildForecast(...).end` diminue de 500 ; date passée → flux demain ; date au-delà de l'horizon → `end` inchangé ; `amount: -5` ou `NaN` → snapshot inchangé ; `{ debtId, extra: 300 }` → solde de la dette −300 et un flux de −300.
- [ ] **Step 2:** `npm test projection` → FAIL (module absent).
- [ ] **Step 3:** Implémenter `src/lib/projection.ts` et la source `"impot"` dans `forecast.ts` (chercher les usages de `source` : seuls `forecast.ts` et cette page les lisent).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: page `/projection`** (`export const metadata = { title: "Projection" }`, `searchParams: Promise<...>`)
  - En-tête : liens horizon 30/60/90/120 (pilule active = `h` courant ; les autres conservent les paramètres `si_*`).
  - Carte 1 : `ForecastChart` + chiffres « Fin du mois », « Point bas · date », « Dans N jours », coussin `max(500, avgMonthlyExpense × 0.25)` comme dans `tresorerie-section.tsx`.
  - Carte 2 : tableau `MonthRow` (colonnes Revenus, Fixes, Impôts, Cartes & crédits, Autres échéances, Dépenses courantes, Solde fin de mois ; solde < coussin en `text-coral`).
  - Carte 3 : `groupByWeek(fc.flows)` — chaque semaine « Semaine du 22 déc. · total », chaque flux : date, libellé, badge source (Revenu, Récurrent, Contrat, Carte/crédit, Impôts, Échéance, Facture), montant, lien de modification (`revenu`→`/`, `contrat`→`/administratif?tab=contrats`, `credit`→`/credits`, `impot|echeance`→`/administratif`, `facture`→`/administratif?tab=documents`, `recurrent`→`/transactions`).
  - `what-if.tsx` : formulaire GET (pas d'action serveur) : libellé, montant, date ; select de dettes actives + montant extra ; bouton « Simuler » et lien « Effacer ». Quand un « et si » est actif : bandeau « Simulation : … » et chiffres comparés (sans → avec).
- [ ] **Step 6:** `npx tsc --noEmit` → OK ; `npm run build` → OK.
- [ ] **Step 7:** Commit `Projection : horizon 30-120 j, mois par mois, semaine par semaine, et si`.

### Task 3: Abonnements

**Files:**
- Create: `src/lib/subscriptions.ts`, `src/lib/__tests__/subscriptions.test.ts`
- Create: `src/app/(app)/abonnements/page.tsx`

**Interfaces:**
- Consumes: `detectRecurring(s)` (exporté de `forecast.ts`), `merchantKey` (`src/lib/clean.ts`), `FREQUENCY_PER_YEAR`, `Contract`.
- Produces:
  - `type Subscription = { key: string; label: string; source: "contrat" | "releve"; group: "abonnement" | "assurance" | "autre"; monthly: number /* CHF > 0 */; yearly: number; nextDate: string | null; contract: Contract | null; noticeDate: string | null /* dernier jour pour résilier */; flags: ("doublon" | "hausse" | "non-suivi")[] }`
  - `listSubscriptions(s: Snapshot): Subscription[]` trié par `monthly` décroissant.
  - Règles : contrats actifs `abonnement`/`assurance` (+ récurrents détectés en sortie) ; un récurrent dont le marchand correspond à un contrat (même règle de correspondance que `buildForecast`) n'est pas répété ; `non-suivi` = source relevé ; `hausse` = dernier débit du marchand > moyenne des 3 précédents × 1.05 ; `doublon` = deux lignes de la catégorie « Télécom & abonnements » d'un même type (streaming ou mobile, liste de mots dans `categorize.ts`) ou même marchand sur deux comptes ; `noticeDate = end_date − notice_period_days` si connus.

- [ ] **Step 1: tests qui échouent** — snapshot vide → `[]` ; contrat Swisscom 154/mois + débits « SWISSCOM » 154 sur 4 mois → une seule ligne `source: "contrat"` ; débits Netflix 4 mois sans contrat → `flags` contient `"non-suivi"`, `monthly ≈ montant` ; dernier débit Spotify 15.90 après trois à 12.90 → `"hausse"` ; Netflix + Disney+ → `"doublon"` sur les deux ; contrat annuel 600 → `monthly === 50`, `yearly === 600` ; `end_date` 2027-03-31 + préavis 90 j → `noticeDate === "2026-12-31"`.
- [ ] **Step 2:** `npm test subscriptions` → FAIL.
- [ ] **Step 3:** Implémenter `listSubscriptions`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: page `/abonnements`** — en-tête : total mensuel et annuel, nombre ; sections « Abonnements » et « Assurances » ; chaque ligne : nom, badges des `flags` (« Doublon ? », « En hausse », « Pas suivi »), mensuel, annuel, prochain débit, « Résilier avant le … » (gold si < 60 j) ; pour `non-suivi` : `FormModal` « Suivre comme contrat » réutilisant `saveContract` pré-rempli (`kind=abonnement`, `amount`, `frequency=mensuel`, `provider`) ; lien copilote « Qu'est-ce que je peux couper ? » avec la liste en question. `Empty` si aucune ligne.
- [ ] **Step 6:** `npx tsc --noEmit` et `npm run build` → OK.
- [ ] **Step 7:** Commit `Abonnements : liste, coûts, résiliation, doublons et hausses`.

### Task 4: Mon plan

**Files:**
- Create: `src/lib/plan.ts`, `src/lib/__tests__/plan.test.ts`
- Create: `src/app/(app)/plan/page.tsx`

**Interfaces:**
- Consumes: `debtViews`, `envelopePlan`, `s.totals` (`liquid`, `avgMonthlyExpense`, `emergencyMonths`), `s.deadlines`, `s.investments`, `s.profile?.emergency_fund_months`.
- Produces:
  - `type PlanStep = { key: "coussin" | "cartes" | "impots" | "reserve" | "3a" | "investir"; title: string; status: "fait" | "en-cours" | "a-venir"; progress: number /* 0..1 */; detail: string; action: { label: string; href: string } }`
  - `planSteps(s: Snapshot): PlanStep[]` — 6 étapes dans cet ordre ; la première non faite est `en-cours`, les suivantes `a-venir`.
  - Critères : coussin = `liquid ≥ 1 × avgMonthlyExpense` ; cartes = somme `effectiveBalance` des `carte_credit` non `total` = 0 ; impôts = aucune échéance `impot` non faite en retard et aucune dette « Impôts » en retard (`overdue`) ; réserve = `liquid ≥ (emergency_fund_months ?? 3) × avgMonthlyExpense` ; 3a = un placement de type 3a avec versement cette année (sinon `progress` = valeur versée / 7258 — plafond 2026 salarié affilié LPP, à confirmer dans `swiss.ts`) ; investir = `fait` si placements hors 3a > 0.
  - `type ReviewItem = { label: string; ok: boolean; href: string }`; `monthlyReview(s: Snapshot): ReviewItem[]` — relevés importés il y a < 35 j (`last_transaction` des comptes), virements d'enveloppes du mois faits, échéances des 14 prochains jours listées, budgets dépassés = 0.

- [ ] **Step 1: tests qui échouent** — snapshot vide : 6 étapes, la première `en-cours` avec action vers `/transactions/import`, aucune `progress` `NaN` ; `liquid 4000`, dépense moyenne 3000, carte 1312.50 au minimum → coussin `fait`, cartes `en-cours` avec `detail` contenant `1'312` ; toutes les cartes à 0 et une échéance `impot` en retard → impôts `en-cours` ; `monthlyReview` : compte sans opération depuis 40 j → item `ok: false`.
- [ ] **Step 2:** `npm test plan` → FAIL.
- [ ] **Step 3:** Implémenter `planSteps` et `monthlyReview` (vérifier le plafond 3a dans `src/lib/copilot/swiss.ts`, l'exporter s'il y est).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: page `/plan`** — étape `en-cours` mise en avant (grande carte, progression, détail chiffré, bouton action + lien copilote « Comment avancer plus vite ? ») ; frise des 6 étapes (fait ✓ / en cours / à venir) ; carte « Revue du mois » (`monthlyReview`) ; carte « Les principes » : payer d'abord soi-même (virement épargne le jour du salaire), enveloppes, dettes chères d'abord, coussin avant d'investir, revue mensuelle — 1 phrase chacun, chacun lié à la page qui l'applique.
- [ ] **Step 6:** `npx tsc --noEmit` et `npm run build` → OK.
- [ ] **Step 7:** Commit `Mon plan : étapes A→Z et revue du mois`.

### Task 5: Menu regroupé et liens

**Files:**
- Modify: `src/components/nav.tsx`
- Modify: `src/app/(app)/page.tsx` (lien « Mon plan » : étape en cours dans la carte copilote ou à côté)

**Interfaces:**
- Produces: `NAV_SECTIONS: { title: string | null; items: NavItem[] }[]` ; `NAV` reste exporté (liste à plat dérivée) pour les usages existants.

- [ ] **Step 1:** Sections : (sans titre) Tableau de bord · **Argent** : Transactions, Budget, Abonnements (`Repeat`) · **Avenir** : Projection (`LineChart`), Mon plan (`Map`), Pilotage · **Dettes** : Crédits & cartes · **Papiers** : Administratif · **Patrimoine** : Investissements · (sans titre) Copilote, Réglages. `SideNav` affiche le titre de section en `eyebrow` au-dessus de chaque groupe.
- [ ] **Step 2:** `BottomNav` (5 colonnes) : Accueil, Projection, Opérations, Budget, Copilote ; vérifier que `grid-cols-5` correspond au nombre d'items.
- [ ] **Step 3:** Tableau de bord : petite carte « Mon plan : <étape en cours> » avec sa progression et un lien `/plan`.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build` → tous verts.
- [ ] **Step 5:** Vérification visuelle avec `npm run dev` si `.env.local` (Supabase) est présent : `/projection?h=30` et `?h=120`, un « et si », `/abonnements`, `/plan`, menu sur largeur mobile (375 px). Sinon, le dire et vérifier sur le déploiement de prévisualisation Vercel de la branche.
- [ ] **Step 6:** Commit `Menu par sections, liens vers Projection et Mon plan`.
