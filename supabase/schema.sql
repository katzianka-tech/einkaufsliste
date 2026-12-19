-- Datenbank für die geteilte Einkaufsliste.
-- Im Supabase-Dashboard unter "SQL Editor" einfügen und ausführen. Mehrfaches Ausführen ist unschädlich.
--
-- Sicherheitsmodell:
--   * Jedes Gerät meldet sich anonym an (Supabase "Anonymous Sign-Ins"), ohne E-Mail oder Passwort.
--   * Eine Liste sieht nur, wer Mitglied ist. Mitglied wird man, indem man die Liste anlegt
--     oder ihren Einladungscode kennt (10 Zeichen, etwa 50 Bit Zufall).
--   * Alle Regeln gelten in der Datenbank selbst (Row Level Security), nicht nur in der App.

-- ---------- Tabellen ----------

create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  join_code text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.list_members (
  list_id uuid not null references public.lists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index if not exists list_members_user_idx on public.list_members (user_id);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  amount text not null default '' check (char_length(amount) <= 30),
  unit text not null default '' check (char_length(unit) <= 20),
  note text not null default '' check (char_length(note) <= 200),
  category text not null default '' check (char_length(category) <= 40),
  checked boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists items_list_idx on public.items (list_id);

-- ---------- Hilfsfunktionen ----------

-- Einladungscode im Crockford-Alphabet (32 Zeichen ohne I, L, O, U).
-- Beim Beitreten werden O als 0 und I/L als 1 gelesen, Tippfehler dieser Art schaden also nicht.
-- Zufall aus gen_random_uuid() (kryptografisch sicher), daher keine Erweiterung nötig.
create or replace function public.new_join_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', 1 + (get_byte(b, i) % 32), 1), '' order by i)
  from (select uuid_send(gen_random_uuid()) as b) s,
       unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) as i;
$$;

alter table public.lists alter column join_code set default public.new_join_code();

create or replace function public.is_member(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.list_members m
    where m.list_id = p_list and m.user_id = auth.uid()
  );
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists items_touch on public.items;
create trigger items_touch before update on public.items
  for each row execute function public.touch_updated_at();

-- ---------- Aktionen (werden von der App über supabase.rpc aufgerufen) ----------

create or replace function public.create_list(p_name text)
returns public.lists
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.lists;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  insert into public.lists (name, created_by)
  values (left(trim(p_name), 80), auth.uid())
  returning * into r;
  insert into public.list_members (list_id, user_id) values (r.id, auth.uid());
  return r;
end;
$$;

create or replace function public.join_list(p_code text)
returns public.lists
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.lists;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  select * into r from public.lists
  where join_code = translate(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'OIL', '011');
  if not found then
    raise exception 'Einladungscode nicht gefunden' using errcode = 'P0002';
  end if;
  insert into public.list_members (list_id, user_id) values (r.id, auth.uid())
  on conflict do nothing;
  return r;
end;
$$;

-- Liste verlassen. Wer als Letzte(r) geht, löscht die Liste mitsamt Artikeln.
create or replace function public.leave_list(p_list uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.list_members where list_id = p_list and user_id = auth.uid();
  if not exists (select 1 from public.list_members where list_id = p_list) then
    delete from public.lists where id = p_list;
  end if;
end;
$$;

-- Neuen Einladungscode erzeugen (alter Code wird ungültig, bestehende Mitglieder bleiben).
create or replace function public.renew_join_code(p_list uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c text;
begin
  if not public.is_member(p_list) then
    raise exception 'Kein Zugriff' using errcode = '42501';
  end if;
  update public.lists set join_code = public.new_join_code() where id = p_list returning join_code into c;
  return c;
end;
$$;

revoke all on function public.create_list(text), public.join_list(text), public.leave_list(uuid),
  public.renew_join_code(uuid), public.is_member(uuid), public.new_join_code() from public, anon;
grant execute on function public.create_list(text), public.join_list(text), public.leave_list(uuid),
  public.renew_join_code(uuid), public.is_member(uuid) to authenticated;

-- ---------- Zugriffsregeln (Row Level Security) ----------

alter table public.lists enable row level security;
alter table public.list_members enable row level security;
alter table public.items enable row level security;

drop policy if exists "Mitglieder sehen ihre Listen" on public.lists;
create policy "Mitglieder sehen ihre Listen" on public.lists
  for select to authenticated using (public.is_member(id));

drop policy if exists "Mitglieder benennen Listen um" on public.lists;
create policy "Mitglieder benennen Listen um" on public.lists
  for update to authenticated using (public.is_member(id)) with check (public.is_member(id));

drop policy if exists "Mitglieder sehen Mitglieder" on public.list_members;
create policy "Mitglieder sehen Mitglieder" on public.list_members
  for select to authenticated using (public.is_member(list_id));

drop policy if exists "Mitglieder lesen Artikel" on public.items;
create policy "Mitglieder lesen Artikel" on public.items
  for select to authenticated using (public.is_member(list_id));

drop policy if exists "Mitglieder fügen Artikel hinzu" on public.items;
create policy "Mitglieder fügen Artikel hinzu" on public.items
  for insert to authenticated with check (public.is_member(list_id));

drop policy if exists "Mitglieder ändern Artikel" on public.items;
create policy "Mitglieder ändern Artikel" on public.items
  for update to authenticated using (public.is_member(list_id)) with check (public.is_member(list_id));

drop policy if exists "Mitglieder löschen Artikel" on public.items;
create policy "Mitglieder löschen Artikel" on public.items
  for delete to authenticated using (public.is_member(list_id));

-- Tabellenrechte ausdrücklich vergeben. Neuere Supabase-Projekte geben neue Tabellen nicht mehr
-- automatisch frei; ohne diese Zeilen meldet die App "permission denied for table ...".
-- Wer welche Zeilen sieht, regeln weiterhin die Policies oben.
grant usage on schema public to authenticated;
revoke all on public.lists, public.list_members, public.items from anon;
revoke all on public.lists, public.list_members, public.items from authenticated;
grant select on public.lists to authenticated;
grant update (name) on public.lists to authenticated;   -- nur umbenennen, Code nur per renew_join_code
grant select on public.list_members to authenticated;   -- eintragen/austreten nur über join_list/leave_list
grant select, insert, update, delete on public.items to authenticated;

-- ---------- Echtzeit ----------
-- Änderungen an Artikeln und Listen werden live an alle Mitglieder verteilt.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'items') then
    alter publication supabase_realtime add table public.items;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'lists') then
    alter publication supabase_realtime add table public.lists;
  end if;
end;
$$;
