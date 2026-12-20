-- Cartes en devises, règle du paiement minimum, historique des imports (suppression d'un import entier),
-- enveloppes : chaque budget payé depuis un compte, virements du mois validés

-- 1. Cartes et crédits : devise et règle du minimum
alter table public.debts
  add column if not exists currency text not null default 'CHF',
  add column if not exists min_payment_pct numeric(5,2),     -- % du solde exigé chaque mois (ex. 10)
  add column if not exists min_payment_floor numeric(10,2);  -- montant minimum fixe (ex. 50 CHF)

-- 2. Historique des imports
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete cascade,
  file_name text,
  source text,                         -- UBS, Revolut, PDF, CSV générique, ancien import
  rows_total int,
  rows_inserted int not null default 0,
  date_from date,
  date_to date,
  created_at timestamptz not null default now()
);
create index if not exists import_batches_user_idx on public.import_batches (user_id, created_at desc);

-- Supprimer un import supprime ses opérations
alter table public.transactions
  add column if not exists import_id uuid references public.import_batches(id) on delete cascade;
create index if not exists transactions_import_idx on public.transactions (import_id);

alter table public.import_batches enable row level security;
drop policy if exists "own rows" on public.import_batches;
create policy "own rows" on public.import_batches for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.import_batches to authenticated, service_role;

-- 3. Imports déjà faits : regroupés par compte et par minute d'import
with g as (
  select user_id, account_id, date_trunc('minute', created_at) as at, count(*)::int as n, min(date) as d1, max(date) as d2
  from public.transactions
  where source = 'import' and import_id is null
  group by 1, 2, 3
), ins as (
  insert into public.import_batches (user_id, account_id, source, rows_total, rows_inserted, date_from, date_to, created_at)
  select user_id, account_id, 'ancien import', n, n, d1, d2, at from g
  returning id, user_id, account_id, created_at
)
update public.transactions t
set import_id = ins.id
from ins
where t.source = 'import'
  and t.import_id is null
  and t.user_id = ins.user_id
  and t.account_id = ins.account_id
  and date_trunc('minute', t.created_at) = ins.created_at;

-- 4. Enveloppes : compte depuis lequel chaque catégorie est payée (vide = compte principal)
alter table public.categories
  add column if not exists account_id uuid references public.accounts(id) on delete set null;

-- Ordre permanent vers un compte enveloppe (jour du mois et montant), vide = virement à la main
alter table public.accounts
  add column if not exists auto_transfer_day int check (auto_transfer_day between 1 and 31),
  add column if not exists auto_transfer_amount numeric(12,2);

create or replace view public.account_balances with (security_invoker = true) as
select a.id, a.user_id, a.name, a.institution, a.kind, a.currency, a.color, a.archived,
       a.opening_balance + coalesce(sum(t.amount) filter (where t.date >= a.opening_date), 0) as balance,
       max(t.date) as last_transaction,
       a.auto_transfer_day, a.auto_transfer_amount
from public.accounts a
left join public.transactions t on t.account_id = a.id
group by a.id;

-- Virements du mois vers les comptes « enveloppes », cochés dans l'app
create table if not exists public.budget_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),   -- AAAA-MM
  account_id uuid not null references public.accounts(id) on delete cascade,
  amount numeric(12,2) not null,
  done_at timestamptz not null default now(),
  unique (user_id, month, account_id)
);

alter table public.budget_transfers enable row level security;
drop policy if exists "own rows" on public.budget_transfers;
create policy "own rows" on public.budget_transfers for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.budget_transfers to authenticated, service_role;
