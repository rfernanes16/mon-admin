# Mon Admin

Application web personnelle pour piloter ses finances et son administratif, avec un copilote IA.

- **Tableau de bord** : patrimoine net, liquidités, investissements, coussin de sécurité, flux sur 12 mois, dépenses par catégorie, échéances, dernières opérations.
- **Transactions** : import de relevés CSV **UBS** et **Revolut** (et CSV générique), sans doublons, catégorisation automatique (mots-clés suisses + règles apprises quand tu reclasses une opération), saisie manuelle.
- **Budget** : budget mensuel par catégorie, suivi au jour près, moyenne des 3 derniers mois proposée.
- **Administratif** : échéances, factures et documents (PDF stockés dans Supabase), contrats et assurances avec dates de résiliation, tous reliés entre eux.
- **Investissements** : placements, performance, répartition.
- **Copilote** : chat qui connaît tes données et peut agir (chercher des opérations, fixer un budget, ajouter une échéance, créer une règle, retenir tes objectifs), alertes quotidiennes et bilan chaque lundi.

Stack : Next.js 16 (App Router) · Supabase (Postgres + Auth + Storage, RLS sur toutes les tables) · AI SDK 7 + Claude · Vercel.

## Mise en route

### 1. Supabase (gratuit)
1. Crée un compte sur [supabase.com](https://supabase.com) puis un projet (région **Zurich / eu-central-2** si disponible, sinon Francfort).
2. **SQL Editor** → colle le contenu de `supabase/migrations/0001_init.sql` → *Run*.
3. **Project Settings → API Keys** : note l'URL du projet, la clé *publishable* et la clé *secret*.
4. **Authentication → URL Configuration** : mets l'adresse de ton site Vercel dans *Site URL*.

### 2. Clé Claude (copilote)
Sur [console.anthropic.com](https://console.anthropic.com) → *API Keys* → crée une clé. Ajoute un petit crédit (5 USD suffisent pour longtemps en usage perso) et, si tu veux, une limite de dépense mensuelle.

### 3. Vercel (gratuit, offre Hobby)
1. Crée un compte sur [vercel.com](https://vercel.com) avec ton GitHub.
2. *Add New → Project* → importe le dépôt `mon-admin`.
3. Dans *Environment Variables*, ajoute les variables de `.env.example` :
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET` (une longue chaîne aléatoire).
4. *Deploy*.

### 4. Premier lancement
1. Ouvre le site → *Créer mon compte*.
2. **Important** : dans Supabase → *Authentication → Sign In / Providers*, désactive **Allow new users to sign up**, pour que personne d'autre ne puisse créer de compte.
3. Réglages → crée tes comptes (UBS, Revolut) avec leur solde de départ.
4. Transactions → Importer un relevé.
5. Copilote → présente-toi.

## Tâche planifiée
`vercel.json` déclare une tâche quotidienne à 7 h (heure suisse) qui appelle `/api/cron/daily` :
alertes chaque jour, bilan hebdo du copilote le lundi. Elle garde aussi le projet Supabase gratuit actif (il se met en pause après 7 jours sans activité).

## Développement local
```bash
npm install
npx supabase start          # nécessite Docker
cp .env.example .env.local   # puis remplis avec les valeurs affichées par supabase start
npm run dev
```

## Exporter ses relevés
- **UBS** : e-banking → compte → Transactions → Exporter → CSV.
- **Revolut** : app → compte → … → Relevé → Excel/CSV.
