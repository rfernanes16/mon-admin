-- Dépenses fixes (prévues d'avance : loyer, assurances, abonnements, mensualités) ou variables (courses, sorties…)
-- Vide = deviné d'après le nom de la catégorie
alter table public.categories
  add column if not exists is_fixed boolean;
