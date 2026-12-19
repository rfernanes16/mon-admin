-- Catégories plus fines (demandées par Rui) + profil suisse pour le copilote

-- 1. Renommages
update public.categories set name = 'Santé & assurance maladie', icon = 'heart'
  where name = 'Santé';
update public.categories set name = 'Autres assurances'
  where name = 'Assurances';
update public.categories set name = 'Courses maison'
  where name = 'Alimentation';

-- 2. Nouvelles catégories pour les comptes existants
insert into public.categories (user_id, name, kind, color, icon)
select p.user_id, c.name, 'depense', c.color, c.icon
from public.profiles p
cross join (values
  ('Take-away & livraison', '#f6bd60', 'package'),
  ('Soins & beauté',        '#f19cbb', 'sparkles'),
  ('IT & logiciels',        '#7aa2f7', 'laptop')
) as c(name, color, icon)
on conflict (user_id, name) do nothing;

-- 3. Les règles « santé » existantes pointent toujours vers la bonne catégorie (même id). Rien à faire.

-- 4. Profil : situation pour des conseils suisses précis
alter table public.profiles
  add column if not exists canton text,
  add column if not exists birth_year int,
  add column if not exists civil_status text check (civil_status in ('celibataire','marie','partenariat','divorce','veuf','concubinage')),
  add column if not exists children int default 0,
  add column if not exists employment text check (employment in ('salarie','independant','mixte','sans_activite','retraite')),
  add column if not exists lpp_affiliated boolean,
  add column if not exists housing text check (housing in ('locataire','proprietaire','autre')),
  add column if not exists lamal_franchise int;

-- 5. Nouvel utilisateur : catégories à jour
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.categories (user_id, name, kind, color, icon) values
    (new.id, 'Salaire',                   'revenu',    '#7dd3a8', 'wallet'),
    (new.id, 'Autres revenus',            'revenu',    '#a3e4c4', 'plus'),
    (new.id, 'Logement',                  'depense',   '#f4a261', 'home'),
    (new.id, 'Courses maison',            'depense',   '#e9c46a', 'shopping-basket'),
    (new.id, 'Take-away & livraison',     'depense',   '#f6bd60', 'package'),
    (new.id, 'Restaurants',               'depense',   '#f28482', 'utensils'),
    (new.id, 'Transport',                 'depense',   '#84a9f4', 'train'),
    (new.id, 'Santé & assurance maladie', 'depense',   '#f6a6c1', 'heart'),
    (new.id, 'Autres assurances',         'depense',   '#b8a1f0', 'shield'),
    (new.id, 'Soins & beauté',            'depense',   '#f19cbb', 'sparkles'),
    (new.id, 'Télécom & abonnements',     'depense',   '#7cc6d6', 'wifi'),
    (new.id, 'IT & logiciels',            'depense',   '#7aa2f7', 'laptop'),
    (new.id, 'Impôts',                    'depense',   '#c9a96e', 'landmark'),
    (new.id, 'Loisirs & voyages',         'depense',   '#9bd77f', 'plane'),
    (new.id, 'Shopping',                  'depense',   '#e59ad0', 'shopping-bag'),
    (new.id, 'Divers',                    'depense',   '#94a3b8', 'circle'),
    (new.id, 'Épargne & investissement',  'transfert', '#5eead4', 'piggy-bank'),
    (new.id, 'Virement interne',          'transfert', '#64748b', 'repeat');
  return new;
end $$;

-- 6. Revenus prévus (salaire, bonus, remboursements…) avec date effective
create table if not exists public.expected_incomes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null,
  amount numeric(14,2) not null check (amount > 0),
  expected_date date not null,
  recurrence text not null default 'unique' check (recurrence in ('unique','mensuel','trimestriel','annuel')),
  until_date date,
  account_id uuid references public.accounts(id) on delete set null,
  certainty text not null default 'sur' check (certainty in ('sur','probable','incertain')),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists expected_incomes_user_idx on public.expected_incomes (user_id, expected_date);
alter table public.expected_incomes enable row level security;
drop policy if exists "own rows" on public.expected_incomes;
create policy "own rows" on public.expected_incomes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.expected_incomes to authenticated, service_role;
