-- Mon Admin : schéma initial
-- Chaque table appartient à un utilisateur (user_id) et est protégée par RLS.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profil et mémoire du copilote
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name text,
  currency text not null default 'CHF',
  monthly_income numeric(12,2),
  savings_rate_target numeric(5,2) default 20,          -- % du revenu
  emergency_fund_months numeric(4,1) default 6,          -- mois de dépenses
  risk_profile text check (risk_profile in ('prudent','equilibre','dynamique')),
  goals text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.copilot_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fact text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Comptes, catégories, transactions
-- ---------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  institution text not null default 'Autre',              -- UBS, Revolut, Autre
  kind text not null default 'courant'
    check (kind in ('courant','epargne','carte','investissement','3a','autre')),
  currency text not null default 'CHF',
  opening_balance numeric(14,2) not null default 0,
  opening_date date not null default current_date,
  color text default '#7dd3a8',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null default 'depense' check (kind in ('depense','revenu','transfert')),
  color text not null default '#94a3b8',
  icon text,
  monthly_budget numeric(12,2),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  pattern text not null,                                  -- texte recherché (insensible à la casse)
  category_id uuid not null references public.categories on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, pattern)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account_id uuid not null references public.accounts on delete cascade,
  date date not null,
  description text not null,
  amount numeric(14,2) not null,                          -- négatif = sortie, positif = entrée
  currency text not null default 'CHF',
  category_id uuid references public.categories on delete set null,
  notes text,
  source text not null default 'manuel' check (source in ('manuel','import')),
  import_hash text,
  created_at timestamptz not null default now()
);
alter table public.transactions add constraint transactions_import_hash_key unique (user_id, import_hash); -- NULL autorisé plusieurs fois
create index transactions_date_idx on public.transactions (user_id, date desc);

-- ---------------------------------------------------------------------------
-- Administratif : contrats & assurances, documents, échéances
-- ---------------------------------------------------------------------------
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null default 'assurance'
    check (kind in ('assurance','abonnement','bail','leasing','credit','autre')),
  provider text,
  amount numeric(12,2),
  frequency text default 'mensuel' check (frequency in ('mensuel','trimestriel','semestriel','annuel','unique')),
  start_date date,
  end_date date,
  notice_period_days int,                                 -- délai de résiliation
  category_id uuid references public.categories on delete set null,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  kind text not null default 'facture'
    check (kind in ('facture','impot','assurance','contrat','releve','fiche_salaire','autre')),
  issuer text,
  amount numeric(12,2),
  issue_date date,
  due_date date,
  status text not null default 'a_payer' check (status in ('a_payer','paye','archive','info')),
  file_path text,                                         -- chemin dans le bucket "documents"
  contract_id uuid references public.contracts on delete set null,
  transaction_id uuid references public.transactions on delete set null,
  tax_year int,
  notes text,
  created_at timestamptz not null default now()
);

create table public.deadlines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  due_date date not null,
  kind text not null default 'autre' check (kind in ('facture','impot','contrat','assurance','autre')),
  amount numeric(12,2),
  done boolean not null default false,
  document_id uuid references public.documents on delete set null,
  contract_id uuid references public.contracts on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Investissements
-- ---------------------------------------------------------------------------
create table public.investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null default 'etf' check (kind in ('action','etf','obligation','crypto','3a','immobilier','cash','autre')),
  platform text,
  quantity numeric(18,6),
  cost_basis numeric(14,2),                               -- montant investi total
  current_value numeric(14,2),
  currency text not null default 'CHF',
  notes text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.investment_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  investment_id uuid not null references public.investments on delete cascade,
  date date not null default current_date,
  value numeric(14,2) not null,
  unique (investment_id, date)
);

-- ---------------------------------------------------------------------------
-- Copilote : bilans, alertes, suggestions, questions
-- ---------------------------------------------------------------------------
create table public.insights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('bilan','alerte','suggestion','question')),
  severity text not null default 'info' check (severity in ('info','attention','urgent')),
  title text not null,
  body text,
  dedupe_key text,                                        -- évite de répéter la même alerte
  read_at timestamptz,
  dismissed boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.insights add constraint insights_dedupe_key unique (user_id, dedupe_key);

-- ---------------------------------------------------------------------------
-- RLS : chaque utilisateur ne voit que ses lignes
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','copilot_memory','accounts','categories','category_rules',
    'transactions','contracts','documents','deadlines','investments','investment_valuations','insights']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "own rows" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;

-- Soldes par compte
create view public.account_balances with (security_invoker = true) as
select a.id, a.user_id, a.name, a.institution, a.kind, a.currency, a.color, a.archived,
       a.opening_balance + coalesce(sum(t.amount) filter (where t.date >= a.opening_date), 0) as balance,
       max(t.date) as last_transaction
from public.accounts a
left join public.transactions t on t.account_id = a.id
group by a.id;

-- ---------------------------------------------------------------------------
-- Nouvel utilisateur : profil + catégories par défaut
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.categories (user_id, name, kind, color, icon, monthly_budget) values
    (new.id, 'Salaire',            'revenu',    '#7dd3a8', 'wallet', null),
    (new.id, 'Autres revenus',     'revenu',    '#a3e4c4', 'plus', null),
    (new.id, 'Logement',           'depense',   '#f4a261', 'home', null),
    (new.id, 'Alimentation',       'depense',   '#e9c46a', 'shopping-basket', null),
    (new.id, 'Restaurants',        'depense',   '#f28482', 'utensils', null),
    (new.id, 'Transport',          'depense',   '#84a9f4', 'train', null),
    (new.id, 'Assurances',         'depense',   '#b8a1f0', 'shield', null),
    (new.id, 'Santé',              'depense',   '#f6a6c1', 'heart', null),
    (new.id, 'Télécom & abonnements','depense', '#7cc6d6', 'wifi', null),
    (new.id, 'Impôts',             'depense',   '#c9a96e', 'landmark', null),
    (new.id, 'Loisirs & voyages',  'depense',   '#9bd77f', 'plane', null),
    (new.id, 'Shopping',           'depense',   '#e59ad0', 'shopping-bag', null),
    (new.id, 'Divers',             'depense',   '#94a3b8', 'circle', null),
    (new.id, 'Épargne & investissement','transfert','#5eead4', 'piggy-bank', null),
    (new.id, 'Virement interne',   'transfert', '#64748b', 'repeat', null);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Stockage des documents (bucket privé, un dossier par utilisateur)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy "documents: own folder" on storage.objects for all to authenticated
using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
