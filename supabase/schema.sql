-- ONYX database for Supabase.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run again later: it only creates what is missing and replaces functions.
--
-- Design:
--   * Everything lives in a private schema called "onyx" that the web API cannot see.
--   * The app only talks to the "public" functions at the bottom (RPC calls). Each one checks
--     who is signed in (auth.uid()) before it reads or writes anything.
--   * Nobody can read another person's workouts. Crew members only ever see the small
--     summary that each person posts (name, totals, best lifts, recent PBs).
--   * Workouts are never deleted. A removed item is stored as a tombstone, and every
--     overwrite of a workout, exercise or program keeps the earlier version in doc_history.

create schema if not exists onyx;

-- ---------------------------------------------------------------- tables

create table if not exists onyx.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  name       text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists onyx.docs (
  user_id    uuid not null references auth.users (id) on delete cascade,
  col        text not null check (col in ('workouts', 'exercises', 'programs', 'pbs', 'meta')),
  id         text not null check (id ~ '^[A-Za-z0-9_.:@+-]{1,200}$'),
  body       jsonb not null check (jsonb_typeof(body) = 'object'),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, col, id)
);
create index if not exists docs_sync on onyx.docs (user_id, updated_at, col, id);

create table if not exists onyx.doc_history (
  n        bigint generated always as identity primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  col      text not null,
  id       text not null,
  body     jsonb not null,
  saved_at timestamptz not null default now()
);
create index if not exists doc_history_doc on onyx.doc_history (user_id, col, id, saved_at desc);

create table if not exists onyx.crews (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code       text not null unique,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists onyx.crew_members (
  crew_id   uuid not null references onyx.crews (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (crew_id, user_id)
);
create index if not exists crew_members_user on onyx.crew_members (user_id);

create table if not exists onyx.board (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  summary    jsonb not null,
  updated_at timestamptz not null default now()
);

-- Deny by default. No policies exist, so even if a table were ever exposed it would show nothing.
alter table onyx.profiles     enable row level security;
alter table onyx.docs         enable row level security;
alter table onyx.doc_history  enable row level security;
alter table onyx.crews        enable row level security;
alter table onyx.crew_members enable row level security;
alter table onyx.board        enable row level security;

revoke all on schema onyx from public, anon, authenticated;
revoke all on all tables in schema onyx from public, anon, authenticated;
revoke all on all sequences in schema onyx from public, anon, authenticated;

-- ---------------------------------------------------------------- triggers

create or replace function onyx.docs_touch() returns trigger
language plpgsql set search_path = onyx, pg_temp as $$
begin
  new.updated_at := clock_timestamp();
  -- Keep the version being replaced. To stop one long workout from filling the database
  -- with near-identical copies, keep at most one earlier version every 10 minutes per item,
  -- and always keep the version that is replaced by a removal.
  if tg_op = 'UPDATE'
     and old.col in ('workouts', 'exercises', 'programs')
     and old.body is distinct from new.body
     and ( new.body ? '_del'
           or not exists (select 1 from onyx.doc_history h
                          where h.user_id = old.user_id and h.col = old.col and h.id = old.id
                            and h.saved_at > now() - interval '10 minutes') )
  then
    insert into onyx.doc_history (user_id, col, id, body) values (old.user_id, old.col, old.id, old.body);
  end if;
  return new;
end $$;

drop trigger if exists docs_touch on onyx.docs;
create trigger docs_touch before insert or update on onyx.docs
  for each row execute function onyx.docs_touch();

-- ---------------------------------------------------------------- private helpers

create or replace function onyx._uid() returns uuid
language plpgsql stable set search_path = onyx, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not_signed_in' using errcode = 'PT401'; end if;
  return u;
end $$;

create or replace function onyx._clean(v text, n int) returns text
language sql immutable set search_path = onyx, pg_temp as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(v, ''), '[\x01-\x1f\x7f]', '', 'g'), '\s+', ' ', 'g')), n)
$$;

create or replace function onyx._name_of(p uuid) returns text
language sql stable security definer set search_path = onyx, pg_temp as $$
  select coalesce(
    nullif((select pr.name from onyx.profiles pr where pr.user_id = p), ''),
    nullif(onyx._clean(u.raw_user_meta_data ->> 'name', 24), ''),
    nullif(split_part(u.email, '@', 1), ''),
    'Athlete')
  from auth.users u where u.id = p
$$;

create or replace function onyx._crews_json(p uuid) returns jsonb
language sql stable security definer set search_path = onyx, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'name', c.name, 'code', c.code, 'owner', c.owner_id = p,
           'members', (select count(*) from onyx.crew_members x where x.crew_id = c.id))
         order by m.joined_at, c.id), '[]'::jsonb)
  from onyx.crews c join onyx.crew_members m on m.crew_id = c.id
  where m.user_id = p
$$;

create or replace function onyx._new_code() returns text
language plpgsql volatile set search_path = onyx, pg_temp as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  u text := replace(gen_random_uuid()::text, '-', '');
  c text := '';
  i int;
  b int;
begin
  for i in 0..7 loop
    b := ('x' || substr(u, i * 2 + 1, 2))::bit(8)::int;
    c := c || substr(alphabet, (b % 32) + 1, 1);
  end loop;
  return c;
end $$;

create or replace function onyx._norm_code(v text) returns text
language sql immutable set search_path = onyx, pg_temp as $$
  select left(upper(regexp_replace(coalesce(v, ''), '[^A-Za-z0-9]', '', 'g')), 12)
$$;

create or replace function onyx._jnum(v jsonb, mx numeric) returns numeric
language plpgsql immutable set search_path = onyx, pg_temp as $$
begin
  if v is null or jsonb_typeof(v) <> 'number' then return 0; end if;
  return greatest(0, least(mx, (v #>> '{}')::numeric));
exception when others then return 0;
end $$;

create or replace function onyx._jstr(v jsonb, n int) returns text
language sql immutable set search_path = onyx, pg_temp as $$
  select left(regexp_replace(
    case when v is null or jsonb_typeof(v) not in ('string', 'number') then '' else v #>> '{}' end,
    '[\x01-\x1f\x7f]', '', 'g'), n)
$$;

-- The only thing a crew ever sees about a person. Whitelisted field by field.
create or replace function onyx._clean_summary(b jsonb) returns jsonb
language plpgsql immutable set search_path = onyx, pg_temp as $$
declare
  lifts jsonb := '{}'::jsonb;
  k text;
  pbs jsonb;
  live jsonb := null;
begin
  foreach k in array array['squat', 'bench', 'deadlift', 'ohp'] loop
    if onyx._jnum(b -> 'lifts' -> k, 1500) > 0 then
      lifts := lifts || jsonb_build_object(k, round(onyx._jnum(b -> 'lifts' -> k, 1500), 1));
    end if;
  end loop;
  if jsonb_typeof(b -> 'live') = 'object' then
    live := jsonb_build_object(
      'name', onyx._jstr(b -> 'live' -> 'name', 40), 'ex', onyx._jstr(b -> 'live' -> 'ex', 60),
      'sets', onyx._jnum(b -> 'live' -> 'sets', 500), 'ts', onyx._jnum(b -> 'live' -> 'ts', 9e15));
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'n', onyx._jstr(t.e -> 'n', 60), 't', onyx._jstr(t.e -> 't', 80), 'd', onyx._jstr(t.e -> 'd', 10))
         order by t.i), '[]'::jsonb)
    into pbs
    from (select e, i from jsonb_array_elements(
            case when jsonb_typeof(b -> 'pbs') = 'array' then b -> 'pbs' else '[]'::jsonb end
          ) with ordinality as x(e, i) order by i limit 4) t;
  return jsonb_build_object(
    'wk', onyx._jstr(b -> 'wk', 10),
    'target', onyx._jnum(b -> 'target', 14),
    'workouts', onyx._jnum(b -> 'workouts', 1000000),
    'weekN', onyx._jnum(b -> 'weekN', 100),
    'weekVol', onyx._jnum(b -> 'weekVol', 10000000),
    'total', onyx._jnum(b -> 'total', 10000000000),
    'streak', onyx._jnum(b -> 'streak', 2000),
    'lastDay', nullif(onyx._jstr(b -> 'lastDay', 10), ''),
    'lifts', lifts, 'live', live, 'pbs', pbs);
end $$;

-- ---------------------------------------------------------------- public functions (the app's API)
-- Every function below is callable only by signed-in users, except invite_info.

create or replace function public.me() returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); em text;
begin
  select email into em from auth.users where id = u;
  return jsonb_build_object(
    'user', jsonb_build_object('id', u, 'name', onyx._name_of(u), 'email', em),
    'crews', onyx._crews_json(u));
end $$;

create or replace function public.set_profile(p_name text) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); n text := onyx._clean(p_name, 24); em text;
begin
  if n = '' then raise exception 'name' using errcode = 'PT400'; end if;
  insert into onyx.profiles (user_id, name) values (u, n)
    on conflict (user_id) do update set name = excluded.name, updated_at = now();
  select email into em from auth.users where id = u;
  return jsonb_build_object('user', jsonb_build_object('id', u, 'name', n, 'email', em));
end $$;

create or replace function public.my_crews() returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid();
begin
  return jsonb_build_object('crews', onyx._crews_json(u));
end $$;

create or replace function public.create_crew(p_name text) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); n text := onyx._clean(p_name, 32); cid uuid; code text; tries int := 0;
begin
  if n = '' then raise exception 'name' using errcode = 'PT400'; end if;
  if (select count(*) from onyx.crews where owner_id = u) >= 10 then
    raise exception 'limit' using errcode = 'PT400';
  end if;
  loop
    code := onyx._new_code();
    begin
      insert into onyx.crews (name, code, owner_id) values (n, code, u) returning id into cid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 8 then raise; end if;
    end;
  end loop;
  insert into onyx.crew_members (crew_id, user_id) values (cid, u);
  return jsonb_build_object('crews', onyx._crews_json(u), 'id', cid);
end $$;

create or replace function public.join_crew(p_code text) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); c onyx.crews;
begin
  select * into c from onyx.crews where code = onyx._norm_code(p_code);
  if not found then raise exception 'not_found' using errcode = 'PT404'; end if;
  if not exists (select 1 from onyx.crew_members where crew_id = c.id and user_id = u)
     and (select count(*) from onyx.crew_members where crew_id = c.id) >= 100 then
    raise exception 'full' using errcode = 'PT400';
  end if;
  insert into onyx.crew_members (crew_id, user_id) values (c.id, u) on conflict do nothing;
  return jsonb_build_object('crews', onyx._crews_json(u), 'id', c.id);
end $$;

create or replace function public.leave_crew(p_id uuid) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); c onyx.crews; nxt uuid;
begin
  select * into c from onyx.crews where id = p_id;
  if not found or not exists (select 1 from onyx.crew_members where crew_id = p_id and user_id = u) then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  delete from onyx.crew_members where crew_id = p_id and user_id = u;
  select user_id into nxt from onyx.crew_members where crew_id = p_id order by joined_at, user_id limit 1;
  if nxt is null then
    delete from onyx.crews where id = p_id;
  elsif c.owner_id = u then
    update onyx.crews set owner_id = nxt where id = p_id;
  end if;
  return jsonb_build_object('crews', onyx._crews_json(u));
end $$;

create or replace function public.remove_member(p_crew uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid();
begin
  if not exists (select 1 from onyx.crews where id = p_crew and owner_id = u) then
    raise exception 'forbidden' using errcode = 'PT403';
  end if;
  if p_user = u then raise exception 'self' using errcode = 'PT400'; end if;
  delete from onyx.crew_members where crew_id = p_crew and user_id = p_user;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crew_board(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); c onyx.crews; mem jsonb;
begin
  select cr.* into c from onyx.crews cr
    join onyx.crew_members m on m.crew_id = cr.id and m.user_id = u
    where cr.id = p_id;
  if not found then raise exception 'not_found' using errcode = 'PT404'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.user_id, 'name', onyx._name_of(m.user_id), 'summary', b.summary)
         order by m.joined_at, m.user_id), '[]'::jsonb)
    into mem
    from onyx.crew_members m left join onyx.board b on b.user_id = m.user_id
    where m.crew_id = c.id;
  return jsonb_build_object(
    'crew', jsonb_build_object('id', c.id, 'name', c.name, 'code', c.code, 'owner', c.owner_id = u,
                               'members', (select count(*) from onyx.crew_members where crew_id = c.id)),
    'members', mem);
end $$;

create or replace function public.post_summary(p jsonb) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid();
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad_body' using errcode = 'PT400'; end if;
  insert into onyx.board (user_id, summary) values (u, onyx._clean_summary(p))
    on conflict (user_id) do update set summary = excluded.summary, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- Works before sign-in so an invite link can show who invited you.
create or replace function public.invite_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare c onyx.crews;
begin
  select * into c from onyx.crews where code = onyx._norm_code(p_code);
  if not found then raise exception 'not_found' using errcode = 'PT404'; end if;
  return jsonb_build_object(
    'name', c.name,
    'members', (select count(*) from onyx.crew_members where crew_id = c.id),
    'by', onyx._name_of(c.owner_id));
end $$;

-- Your private data. p_docs is a list of {col, id, body}. Items are only replaced when they changed.
create or replace function public.put_docs(p_docs jsonb) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); d jsonb; v_col text; v_id text; v_body jsonb;
begin
  if p_docs is null or jsonb_typeof(p_docs) <> 'array' then raise exception 'bad_body' using errcode = 'PT400'; end if;
  if jsonb_array_length(p_docs) > 50 then raise exception 'too_many' using errcode = 'PT400'; end if;
  for d in select value from jsonb_array_elements(p_docs) loop
    v_col := d ->> 'col'; v_id := d ->> 'id'; v_body := d -> 'body';
    if v_col is null or v_col not in ('workouts', 'exercises', 'programs', 'pbs', 'meta')
       or v_id is null or v_id !~ '^[A-Za-z0-9_.:@+-]{1,200}$' then
      raise exception 'bad_path' using errcode = 'PT400';
    end if;
    if v_body is null or jsonb_typeof(v_body) <> 'object' then raise exception 'bad_body' using errcode = 'PT400'; end if;
    if octet_length(v_body::text) > 250000 then raise exception 'too_large' using errcode = 'PT413'; end if;
    insert into onyx.docs as t (user_id, col, id, body) values (u, v_col, v_id, v_body)
      on conflict (user_id, col, id) do update set body = excluded.body
      where t.body is distinct from excluded.body;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- Reads your own data, oldest change first, in pages. Pass nothing for everything. To fetch only
-- what changed since last time, pass the last ts you saw; to continue a page, also pass its col and id.
create or replace function public.get_docs(
  p_ts text default null, p_col text default null, p_id text default null, p_limit int default 500
) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare
  u uuid := onyx._uid();
  lim int := least(greatest(coalesce(p_limit, 500), 1), 1000);
  ts timestamptz := case when p_ts is null then null else p_ts::timestamptz end;
  out jsonb; more boolean;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'col', x.col, 'id', x.id, 'body', x.body,
           'ts', to_char(x.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
         order by x.updated_at, x.col, x.id) filter (where x.rn <= lim), '[]'::jsonb),
         count(*) > lim
    into out, more
    from (select d.col, d.id, d.body, d.updated_at,
                 row_number() over (order by d.updated_at, d.col, d.id) as rn
            from onyx.docs d
           where d.user_id = u
             and ( ts is null
                   or (p_col is null and d.updated_at > ts - interval '5 seconds')
                   or (p_col is not null and (d.updated_at, d.col, d.id) > (ts, p_col, coalesce(p_id, ''))) )
           order by d.updated_at, d.col, d.id
           limit lim + 1) x;
  return jsonb_build_object('docs', out, 'more', more);
end $$;

-- ---------------------------------------------------------------- who may call what

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in ('me', 'set_profile', 'my_crews', 'create_crew', 'join_crew', 'leave_crew',
                                'remove_member', 'crew_board', 'post_summary', 'invite_info', 'put_docs', 'get_docs')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname = 'invite_info' then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

revoke all on all functions in schema onyx from public, anon, authenticated;

-- Make the API pick up the new functions straight away.
notify pgrst, 'reload schema';
