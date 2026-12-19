-- ONYX database for Supabase.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run again later: it only creates what is missing and replaces functions.
--
-- Design:
--   * Everything lives in a private schema called "onyx" that the web API cannot see.
--   * The app only talks to the "public" functions at the bottom (RPC calls). Each one checks
--     who is signed in (auth.uid()) before it reads or writes anything.
--   * Nobody can read another person's workouts. Crew members only ever see the small
--     summary that each person posts (name, totals, best lifts, recent PBs), plus the sessions
--     that person has chosen to share with their crews (and the comments on them).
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
  days jsonb;
  pbd jsonb;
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
  -- one small row per training day: [day number, sessions, kg, sets, minutes, best squat, bench, deadlift, press (estimated 1RM)]
  select coalesce(jsonb_agg(jsonb_build_array(
           onyx._jnum(t.e -> 0, 100000), onyx._jnum(t.e -> 1, 100), onyx._jnum(t.e -> 2, 10000000),
           onyx._jnum(t.e -> 3, 5000), onyx._jnum(t.e -> 4, 2000), onyx._jnum(t.e -> 5, 1500),
           onyx._jnum(t.e -> 6, 1500), onyx._jnum(t.e -> 7, 1500), onyx._jnum(t.e -> 8, 1500))
         order by t.i), '[]'::jsonb)
    into days
    from (select e, i from jsonb_array_elements(
            case when jsonb_typeof(b -> 'days') = 'array' then b -> 'days' else '[]'::jsonb end
          ) with ordinality as x(e, i) order by i limit 80) t
    where jsonb_typeof(t.e) = 'array';
  select coalesce(jsonb_agg(onyx._jnum(t.e, 100000) order by t.i), '[]'::jsonb)
    into pbd
    from (select e, i from jsonb_array_elements(
            case when jsonb_typeof(b -> 'pbd') = 'array' then b -> 'pbd' else '[]'::jsonb end
          ) with ordinality as x(e, i) order by i limit 80) t
    where jsonb_typeof(t.e) = 'number';
  return jsonb_build_object(
    'days', days, 'pbd', pbd,
    'pbn', onyx._jnum(b -> 'pbn', 1000000), 'sets', onyx._jnum(b -> 'sets', 100000000),
    'mins', onyx._jnum(b -> 'mins', 100000000), 'bw', round(onyx._jnum(b -> 'bw', 500), 1),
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

-- ---------------------------------------------------------------- profile pictures and reactions (phase 1 redesign)
alter table onyx.profiles add column if not exists avatar    text;
alter table onyx.profiles add column if not exists avatar_at timestamptz;

create or replace function onyx._av(p uuid) returns bigint
language sql stable security definer set search_path = onyx, pg_temp as $$
  select case when avatar is null then 0 else coalesce(extract(epoch from avatar_at)::bigint, 1) end
    from onyx.profiles where user_id = p
$$;

create or replace function public.me() returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); em text;
begin
  select email into em from auth.users where id = u;
  return jsonb_build_object(
    'user', jsonb_build_object('id', u, 'name', onyx._name_of(u), 'email', em, 'av', onyx._av(u)),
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
           'id', m.user_id, 'name', onyx._name_of(m.user_id), 'av', onyx._av(m.user_id), 'summary', b.summary)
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

-- ---------------------------------------------------------------- shared sessions and comments
-- Added later. Sessions are only copied here when a person turns on "Share sessions with my crews".

create table if not exists onyx.shared (
  owner_id   uuid not null references auth.users (id) on delete cascade,
  wid        text not null check (wid ~ '^[A-Za-z0-9_.:@+-]{1,200}$'),
  day        date not null,
  body       jsonb not null check (jsonb_typeof(body) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (owner_id, wid)
);
create index if not exists shared_day on onyx.shared (owner_id, day desc);

create table if not exists onyx.comments (
  id         bigint generated always as identity primary key,
  owner_id   uuid not null,
  wid        text not null,
  author_id  uuid not null references auth.users (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  foreign key (owner_id, wid) references onyx.shared (owner_id, wid) on delete cascade
);
create index if not exists comments_session on onyx.comments (owner_id, wid, id);
create index if not exists comments_author on onyx.comments (author_id, created_at);

alter table onyx.shared   enable row level security;
alter table onyx.comments enable row level security;

create or replace function onyx._shares_crew(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = onyx, pg_temp as $$
  select a = b or exists (
    select 1 from onyx.crew_members x join onyx.crew_members y on y.crew_id = x.crew_id
     where x.user_id = a and y.user_id = b)
$$;

create or replace function onyx._comments_json(p_owner uuid, p_wid text, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = onyx, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'by', c.author_id, 'name', onyx._name_of(c.author_id), 'text', c.body,
           'at', to_char(c.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
           'mine', c.author_id = p_viewer) order by c.id), '[]'::jsonb)
  from onyx.comments c where c.owner_id = p_owner and c.wid = p_wid
$$;

-- p is a list of {wid, day, body} to copy, or {wid, remove: true} to stop sharing one session.
create or replace function public.share_sessions(p jsonb) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); d jsonb; v_wid text; v_day date; v_body jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then raise exception 'bad_body' using errcode = 'PT400'; end if;
  if jsonb_array_length(p) > 30 then raise exception 'too_many' using errcode = 'PT400'; end if;
  for d in select value from jsonb_array_elements(p) loop
    v_wid := d ->> 'wid';
    if v_wid is null or v_wid !~ '^[A-Za-z0-9_.:@+-]{1,200}$' then raise exception 'bad_path' using errcode = 'PT400'; end if;
    if coalesce((d ->> 'remove')::boolean, false) then
      delete from onyx.shared where owner_id = u and wid = v_wid;
      continue;
    end if;
    v_body := d -> 'body';
    if v_body is null or jsonb_typeof(v_body) <> 'object' then raise exception 'bad_body' using errcode = 'PT400'; end if;
    if octet_length(v_body::text) > 40000 then raise exception 'too_large' using errcode = 'PT413'; end if;
    begin v_day := (d ->> 'day')::date; exception when others then raise exception 'bad_body' using errcode = 'PT400'; end;
    if v_day is null then raise exception 'bad_body' using errcode = 'PT400'; end if;
    insert into onyx.shared as t (owner_id, wid, day, body) values (u, v_wid, v_day, v_body)
      on conflict (owner_id, wid) do update set day = excluded.day, body = excluded.body, updated_at = now()
      where t.body is distinct from excluded.body or t.day is distinct from excluded.day;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- Stops sharing everything (and removes the comments that were on those sessions).
create or replace function public.unshare_all() returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid();
begin
  delete from onyx.shared where owner_id = u;
  return jsonb_build_object('ok', true);
end $$;

-- Sessions shared by members of one crew, newest first. Exercises are left out; open a session to see them.
create or replace function public.crew_feed(p_crew uuid, p_before date default null, p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); lim int := least(greatest(coalesce(p_limit, 30), 1), 60); out jsonb;
begin
  if not exists (select 1 from onyx.crew_members where crew_id = p_crew and user_id = u) then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  select coalesce(jsonb_agg(x.j order by x.day desc, x.updated_at desc, x.wid), '[]'::jsonb) into out
  from (
    select s.day, s.updated_at, s.wid,
           jsonb_build_object('owner', s.owner_id, 'name', onyx._name_of(s.owner_id), 'wid', s.wid,
                              'day', s.day, 'body', s.body - 'exercises', 'mine', s.owner_id = u, 'av', onyx._av(s.owner_id),
                              'reactions', onyx._reactions_json(s.owner_id, s.wid, u),
                              'exercises', (select count(*) from jsonb_array_elements(coalesce(s.body -> 'exercises', '[]'::jsonb))),
                              'comments', (select count(*) from onyx.comments c where c.owner_id = s.owner_id and c.wid = s.wid)) as j
      from onyx.shared s
      join onyx.crew_members m on m.user_id = s.owner_id and m.crew_id = p_crew
     where p_before is null or s.day < p_before
     order by s.day desc, s.updated_at desc, s.wid
     limit lim) x;
  return jsonb_build_object('items', out);
end $$;

create or replace function public.get_shared(p_owner uuid, p_wid text) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); s onyx.shared;
begin
  if not onyx._shares_crew(u, p_owner) then raise exception 'not_found' using errcode = 'PT404'; end if;
  select * into s from onyx.shared where owner_id = p_owner and wid = p_wid;
  if not found then raise exception 'not_found' using errcode = 'PT404'; end if;
  return jsonb_build_object('owner', s.owner_id, 'name', onyx._name_of(s.owner_id), 'wid', s.wid, 'day', s.day,
                            'body', s.body, 'mine', s.owner_id = u, 'av', onyx._av(s.owner_id),
                            'reactions', onyx._reactions_json(s.owner_id, s.wid, u),
                            'comments', onyx._comments_json(s.owner_id, s.wid, u));
end $$;

create or replace function public.add_comment(p_owner uuid, p_wid text, p_text text) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); t text := onyx._clean(p_text, 500);
begin
  if not onyx._shares_crew(u, p_owner) or not exists (select 1 from onyx.shared where owner_id = p_owner and wid = p_wid) then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  if t = '' then raise exception 'bad_body' using errcode = 'PT400'; end if;
  if (select count(*) from onyx.comments where author_id = u and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'slow_down' using errcode = 'PT400';
  end if;
  insert into onyx.comments (owner_id, wid, author_id, body) values (p_owner, p_wid, u, t);
  return jsonb_build_object('comments', onyx._comments_json(p_owner, p_wid, u));
end $$;

-- You can remove your own comment, or any comment on your own session.
create or replace function public.delete_comment(p_id bigint) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); c onyx.comments;
begin
  select * into c from onyx.comments where id = p_id and (author_id = u or owner_id = u);
  if not found then raise exception 'not_found' using errcode = 'PT404'; end if;
  delete from onyx.comments where id = p_id;
  return jsonb_build_object('comments', onyx._comments_json(c.owner_id, c.wid, u));
end $$;

-- New comments from other people on your shared sessions since a time (for the badge and the list).
create or replace function public.my_activity(p_since timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); n bigint; items jsonb;
begin
  select count(*) into n from onyx.comments c
   where c.owner_id = u and c.author_id <> u and (p_since is null or c.created_at > p_since);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'wid', x.wid, 'name', onyx._name_of(x.author_id), 'text', x.body,
           'at', to_char(x.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
           'title', x.title) order by x.id desc), '[]'::jsonb) into items
  from (select c.id, c.wid, c.author_id, c.body, c.created_at, s.body ->> 'name' as title
          from onyx.comments c join onyx.shared s on s.owner_id = c.owner_id and s.wid = c.wid
         where c.owner_id = u and c.author_id <> u
         order by c.id desc limit 20) x;
  return jsonb_build_object('count', n, 'items', items);
end $$;

create table if not exists onyx.reactions (
  owner_id   uuid not null,
  wid        text not null,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('fire', 'beast', 'strong', 'respect', 'pb')),
  created_at timestamptz not null default now(),
  primary key (owner_id, wid, user_id, kind),
  foreign key (owner_id, wid) references onyx.shared (owner_id, wid) on delete cascade
);
alter table onyx.reactions enable row level security;

create or replace function onyx._reactions_json(p_owner uuid, p_wid text, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = onyx, pg_temp as $$
  select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('n', k.n, 'mine', k.mine)), '{}'::jsonb)
  from (select r.kind, count(*) as n, bool_or(r.user_id = p_viewer) as mine
          from onyx.reactions r where r.owner_id = p_owner and r.wid = p_wid group by r.kind) k
$$;

-- Tap a reaction to add it, tap again to take it back.
create or replace function public.react(p_owner uuid, p_wid text, p_kind text) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid();
begin
  if p_kind is null or p_kind not in ('fire', 'beast', 'strong', 'respect', 'pb') then
    raise exception 'bad_body' using errcode = 'PT400';
  end if;
  if not onyx._shares_crew(u, p_owner) or not exists (select 1 from onyx.shared where owner_id = p_owner and wid = p_wid) then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from onyx.reactions where owner_id = p_owner and wid = p_wid and user_id = u and kind = p_kind) then
    delete from onyx.reactions where owner_id = p_owner and wid = p_wid and user_id = u and kind = p_kind;
  else
    insert into onyx.reactions (owner_id, wid, user_id, kind) values (p_owner, p_wid, u, p_kind);
  end if;
  return jsonb_build_object('reactions', onyx._reactions_json(p_owner, p_wid, u));
end $$;

-- Profile picture: a small JPEG or WebP (about 128 px) kept as text. Empty text removes it.
-- Who backs their mates: reactions and comments given and received inside one crew, for this week, this month and all time.
create or replace function public.crew_community(p_crew uuid, p_week timestamptz, p_month timestamptz) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); res jsonb;
begin
  if not exists (select 1 from onyx.crew_members where crew_id = p_crew and user_id = u) then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  with m as (select user_id from onyx.crew_members where crew_id = p_crew),
  ev as (
    select r.user_id as who, r.owner_id as owner, r.created_at as at from onyx.reactions r
      where r.user_id in (select user_id from m) and r.owner_id in (select user_id from m) and r.user_id <> r.owner_id
    union all
    select c.author_id, c.owner_id, c.created_at from onyx.comments c
      where c.author_id in (select user_id from m) and c.owner_id in (select user_id from m) and c.author_id <> c.owner_id
  ),
  given as (
    select who as id, count(*) filter (where at >= p_week) gw, count(*) filter (where at >= p_month) gm, count(*) ga from ev group by who
  ),
  got as (
    select owner as id, count(*) filter (where at >= p_week) rw, count(*) filter (where at >= p_month) rm, count(*) ra from ev group by owner
  )
  select coalesce(jsonb_object_agg(m.user_id::text, jsonb_build_object(
           'gw', coalesce(g.gw, 0), 'gm', coalesce(g.gm, 0), 'ga', coalesce(g.ga, 0),
           'rw', coalesce(r.rw, 0), 'rm', coalesce(r.rm, 0), 'ra', coalesce(r.ra, 0))), '{}'::jsonb)
    into res
    from m left join given g on g.id = m.user_id left join got r on r.id = m.user_id;
  return jsonb_build_object('community', res);
end $$;

create or replace function public.set_avatar(p_img text) returns jsonb
language plpgsql security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid();
begin
  if p_img is null or p_img = '' then
    update onyx.profiles set avatar = null, avatar_at = now() where user_id = u;
    return jsonb_build_object('av', 0);
  end if;
  if length(p_img) > 30000 then raise exception 'too_large' using errcode = 'PT413'; end if;
  if p_img !~ '^data:image/(jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'bad_body' using errcode = 'PT400'; end if;
  insert into onyx.profiles (user_id, avatar, avatar_at) values (u, p_img, now())
    on conflict (user_id) do update set avatar = excluded.avatar, avatar_at = now();
  return jsonb_build_object('av', onyx._av(u));
end $$;

-- Pictures of the people in one crew. p_have is what the app already holds: {"<user id>": version}.
create or replace function public.crew_avatars(p_crew uuid, p_have jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = onyx, pg_temp as $$
declare u uuid := onyx._uid(); out jsonb;
begin
  if not exists (select 1 from onyx.crew_members where crew_id = p_crew and user_id = u) then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  select coalesce(jsonb_object_agg(x.user_id, jsonb_build_object('v', x.v, 'img', x.img)), '{}'::jsonb) into out
  from (select m.user_id, onyx._av(m.user_id) as v, p.avatar as img
          from onyx.crew_members m left join onyx.profiles p on p.user_id = m.user_id
         where m.crew_id = p_crew) x
  where (coalesce(p_have, '{}'::jsonb) ->> x.user_id::text) is distinct from x.v::text;
  return jsonb_build_object('avatars', out);
end $$;

-- ---------------------------------------------------------------- who may call what

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in ('me', 'set_profile', 'my_crews', 'create_crew', 'join_crew', 'leave_crew',
                                'remove_member', 'crew_board', 'post_summary', 'invite_info', 'put_docs', 'get_docs',
                                'share_sessions', 'unshare_all', 'crew_feed', 'get_shared', 'add_comment',
                                'delete_comment', 'my_activity', 'react', 'set_avatar', 'crew_avatars', 'crew_community')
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
