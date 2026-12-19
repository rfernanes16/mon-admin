-- Crédits, plans de paiement, cartes de crédit + avantages et fidélité

-- 1. Dettes et engagements de paiement
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'plan_paiement' check (kind in ('plan_paiement','credit_prive','leasing','hypotheque','carte_credit','pret_personnel','autre')),
  lender text,
  account_id uuid references public.accounts(id) on delete set null,     -- compte « carte » lié pour l'analyse
  document_id uuid references public.documents(id) on delete set null,   -- facture d'origine d'un plan de paiement
  original_amount numeric(14,2),
  balance numeric(14,2),               -- solde restant dû
  interest_rate numeric(6,3),          -- taux annuel effectif en %
  installment numeric(14,2),           -- montant d'une échéance
  frequency text default 'mensuel' check (frequency in ('mensuel','trimestriel','semestriel','annuel','unique')),
  next_due_date date,
  end_date date,
  installments_total int,
  installments_paid int not null default 0,
  credit_limit numeric(14,2),          -- cartes
  annual_fee numeric(10,2),            -- cartes / leasing
  payment_mode text check (payment_mode in ('total','partiel','minimum')),  -- cartes
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists debts_user_idx on public.debts (user_id, active);

-- 2. Avantages : sociétariats, comptes à rabais, programmes de fidélité, cashback
create table if not exists public.benefits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'membre' check (kind in ('membre','compte_rabais','fidelite','cashback','assurance_incluse','autre')),
  provider text,
  perks text,                          -- ce que ça apporte (dépannage, rabais 10 %, assurance voyage…)
  annual_cost numeric(10,2),
  renewal_date date,
  estimated_yearly_saving numeric(10,2),
  points_balance numeric(14,2),
  points_unit text,                    -- points, miles, CHF…
  chf_per_point numeric(10,5),
  points_expiry date,
  linked_account_id uuid references public.accounts(id) on delete set null,
  member_number text,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists benefits_user_idx on public.benefits (user_id, active);

-- 3. Sécurité
do $$
declare t text;
begin
  foreach t in array array['debts','benefits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format($p$create policy "own rows" on public.%I for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid())$p$, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- 4. Catégorie pour les frais bancaires et intérêts
insert into public.categories (user_id, name, kind, color, icon)
select p.user_id, 'Frais bancaires & intérêts', 'depense', '#d97b6c', 'percent'
from public.profiles p
on conflict (user_id, name) do nothing;

-- 5. Nouvel utilisateur : la catégorie existe aussi
create or replace function public.add_fee_category() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.categories (user_id, name, kind, color, icon)
  values (new.user_id, 'Frais bancaires & intérêts', 'depense', '#d97b6c', 'percent')
  on conflict (user_id, name) do nothing;
  return new;
end $$;
drop trigger if exists profiles_fee_category on public.profiles;
create trigger profiles_fee_category after insert on public.profiles
  for each row execute function public.add_fee_category();
