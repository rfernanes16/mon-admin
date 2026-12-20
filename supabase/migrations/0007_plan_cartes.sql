-- Plan de remboursement des cartes : montant mis en plus chaque mois, en CHF (vide = pas de plan, minimum seulement)
alter table public.profiles
  add column if not exists card_extra_monthly numeric(10, 2) check (card_extra_monthly >= 0);
