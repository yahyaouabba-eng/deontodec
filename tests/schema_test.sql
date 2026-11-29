-- Test du schéma Supabase sur un PostgreSQL local, avec une imitation minimale du schéma « auth » de Supabase.
-- psql -v ON_ERROR_STOP=1 -f tests/schema_test.sql  (sur une base vide)
\set QUIET on
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text not null);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
grant usage on schema auth, public to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
\i supabase/schema.sql
grant select, insert, update, delete on all tables in schema public to authenticated, anon; -- comme Supabase par défaut : seule la RLS protège

create temp table r (n serial, test text, ok boolean, info text);
grant all on r to authenticated, anon; grant usage on sequence r_n_seq to authenticated, anon;

-- 1. Premier compte : devient administrateur sans invitation
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'admin@exemple.fr');
insert into r (test, ok) select 'Premier compte = admin', role = 'admin' from profiles where user_id = '00000000-0000-0000-0000-00000000000a';

-- 2. Compte non invité refusé
do $$ begin
  insert into auth.users (email) values ('intrus@exemple.fr');
  insert into r (test, ok) values ('Compte non invité refusé', false);
exception when others then insert into r (test, ok, info) values ('Compte non invité refusé', true, sqlerrm); end $$;

-- 3. L'admin invite (RLS) ; plafond à 4 invitations (5 comptes)
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into invitations (email) values ('ami1@exemple.fr'), ('ami2@exemple.fr'), ('ami3@exemple.fr');
insert into invitations (email) values ('ami4@exemple.fr');
do $$ begin
  insert into invitations (email) values ('ami5@exemple.fr');
  insert into r (test, ok) values ('Plafond : 5e invitation refusée', false);
exception when others then insert into r (test, ok, info) values ('Plafond : 5e invitation refusée', true, sqlerrm); end $$;
insert into r (test, ok, info) select 'Admin voit les invitations', count(*) = 4, count(*)::text from invitations;
reset role;

-- 4. Invité : compte accepté, profil membre, invitation marquée
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'AMI1@exemple.fr');
insert into r (test, ok) select 'Invité accepté en membre', role = 'membre' from profiles where user_id = '00000000-0000-0000-0000-00000000000b';
insert into r (test, ok) select 'Invitation marquée acceptée', accepted_at is not null from invitations where email = 'ami1@exemple.fr';

-- 5. Un membre ne peut pas inviter
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  insert into invitations (email) values ('autre@exemple.fr');
  insert into r (test, ok) values ('Membre ne peut pas inviter', false);
exception when others then insert into r (test, ok, info) values ('Membre ne peut pas inviter', true, sqlerrm); end $$;
insert into r (test, ok, info) select 'Membre ne voit pas les invitations', count(*) = 0, count(*)::text from invitations;

-- 6. Données isolées entre comptes (upsert comme l'appli)
insert into user_data (store, id, value, updated_at) values ('cards', 'Q-1', '{"x":1}', 100);
insert into user_data (store, id, value, updated_at) values ('cards', 'Q-1', '{"x":2}', 200)
  on conflict (user_id, store, id) do update set value = excluded.value, updated_at = excluded.updated_at;
insert into r (test, ok) select 'Upsert : dernière version gardée', (value->>'x') = '2' from user_data where id = 'Q-1';
insert into user_packs (id, data, updated_at) values ('personnel-annales', '{"items":[]}', 1);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into r (test, ok, info) select 'Admin ne voit pas les données du membre', count(*) = 0, count(*)::text from user_data;
insert into r (test, ok, info) select 'Admin ne voit pas le paquet du membre', count(*) = 0, count(*)::text from user_packs;
do $$ begin
  insert into user_data (user_id, store, id, value, updated_at) values ('00000000-0000-0000-0000-00000000000b', 'cards', 'Q-2', '{}', 1);
  insert into r (test, ok) values ('Écriture dans le compte d''un autre refusée', false);
exception when others then insert into r (test, ok, info) values ('Écriture dans le compte d''un autre refusée', true, sqlerrm); end $$;
do $$ begin
  insert into user_data (store, id, value, updated_at) values ('packs', 'x', '{}', 1);
  insert into r (test, ok) values ('Magasin inconnu refusé', false);
exception when others then insert into r (test, ok, info) values ('Magasin inconnu refusé', true, sqlerrm); end $$;
set role anon; reset request.jwt.claim.sub;
insert into r (test, ok, info) select 'Visiteur anonyme : aucune donnée', count(*) = 0, count(*)::text from user_data;
reset role;
\set QUIET off
select n, case when ok then 'OK' else 'ÉCHEC' end as resultat, test, left(coalesce(info, ''), 70) as detail from r order by n;
select count(*) filter (where not ok) as echecs, count(*) as total from r;
