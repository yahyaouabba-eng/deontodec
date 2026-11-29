-- DéontoDEC : schéma Supabase (offre gratuite suffisante).
-- À exécuter une fois dans Supabase > SQL Editor. Voir docs/GUIDE-INSTALLATION.md, étape « Synchronisation ».
-- Principe : chaque utilisateur ne lit et n'écrit que SES lignes (Row Level Security).
-- Les comptes se créent uniquement sur invitation (sauf le tout premier, qui devient administrateur).

-- 1. Données de révision synchronisées (progression, journal, carnet d'erreurs, examens, réglages)
create table if not exists public.user_data (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  store      text   not null check (store in ('kv','cards','log','errors','exams')),
  id         text   not null,
  value      jsonb  not null,
  updated_at bigint not null,
  primary key (user_id, store, id)
);
create index if not exists user_data_updated on public.user_data (user_id, updated_at);
alter table public.user_data enable row level security;
drop policy if exists "own rows" on public.user_data;
create policy "own rows" on public.user_data for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2. Paquets de contenu personnels (ex. annales + corrigés à usage personnel), visibles du seul propriétaire
create table if not exists public.user_packs (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  id         text   not null,
  data       jsonb  not null,
  updated_at bigint not null,
  primary key (user_id, id)
);
alter table public.user_packs enable row level security;
drop policy if exists "own packs" on public.user_packs;
create policy "own packs" on public.user_packs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3. Profils (rôle admin / membre)
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role         text not null default 'membre' check (role in ('admin','membre')),
  created_at   timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (user_id = auth.uid());

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin');
$$;

-- 4. Invitations (seul l'administrateur invite ; plafond de 5 comptes)
create table if not exists public.invitations (
  email       text primary key check (email = lower(email)),
  invited_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  accepted_at timestamptz
);
alter table public.invitations enable row level security;
create or replace function public.invitation_count() returns bigint
language sql stable security definer set search_path = public as $$ select count(*) from public.invitations; $$;
drop policy if exists "admin manages invitations" on public.invitations;
create policy "admin manages invitations" on public.invitations for all
  using (public.is_admin()) with check (public.is_admin() and public.invitation_count() < 4); -- 4 invités + l'administrateur = 5 comptes

-- 5. Création de compte : refusée si l'e-mail n'est pas invité (le tout premier compte devient admin)
create or replace function public.deca_check_invitation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles)
     and not exists (select 1 from public.invitations where email = lower(new.email)) then
    raise exception 'Adresse non invitée : demandez une invitation à l''administrateur.';
  end if;
  return new;
end $$;

create or replace function public.deca_create_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (user_id, display_name, role)
  values (new.id, split_part(new.email, '@', 1), case when first_user then 'admin' else 'membre' end)
  on conflict (user_id) do nothing;
  update public.invitations set accepted_at = now() where email = lower(new.email);
  return new;
end $$;

drop trigger if exists deca_check_invitation on auth.users;
create trigger deca_check_invitation before insert on auth.users
  for each row execute function public.deca_check_invitation();
drop trigger if exists deca_create_profile on auth.users;
create trigger deca_create_profile after insert on auth.users
  for each row execute function public.deca_create_profile();
