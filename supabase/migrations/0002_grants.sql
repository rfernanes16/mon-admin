-- Les nouveaux projets Supabase n'accordent plus automatiquement l'accès aux tables
-- créées en SQL. On l'accorde aux utilisateurs connectés (les règles RLS restent en place :
-- chacun ne voit que ses lignes) et au rôle serveur. Aucun accès pour les visiteurs anonymes.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
