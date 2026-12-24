-- 畫圖接龍走鐘猜題：資料表 + 大廳
-- 用法：整份貼到 Supabase 後台的 SQL Editor，按一次 Run。
begin;

create extension if not exists pgcrypto with schema extensions;

-- ───────────── 型別 ─────────────
create type public.game_phase as enum
  ('lobby','prompt','drawing','guessing','reviewing','summary','replay','finished');
create type public.verdict as enum ('correct','half','wrong','skipped');

-- ───────────── 資料表 ─────────────
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_pin_hash text not null,
  phase public.game_phase not null default 'lobby',
  version int not null default 0,          -- 每次變更 +1，防連點
  round int not null default 0,
  chain_index int,
  review_index int,
  review_mode text not null default 'sequential'
    check (review_mode in ('sequential','rejudge')),
  phase_starts_at timestamptz,
  phase_deadline timestamptz,
  -- 遊戲常數都集中在這裡，要調整就改這一段
  settings jsonb not null default '{
    "expected_players": 12,
    "rounds": 5,
    "prompt_seconds": 90,
    "draw_seconds": 45,
    "upload_grace_seconds": 8,
    "guess_seconds": 45,
    "countdown_seconds": 3,
    "base_points": 12,
    "min_points": 1
  }'::jsonb,
  created_at timestamptz not null default now()
);

create table public.room_hosts (
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (room_id, user_id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid references auth.users on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 12),
  seat int,
  rejoin_code_hash text not null,
  is_active boolean not null default true,
  joined_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default now(),
  unique (room_id, seat),
  unique (room_id, user_id)
);
create unique index players_nickname_key on public.players (room_id, lower(nickname));

create table public.chains (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  chain_index int not null,                -- 等於出題者的 seat
  owner_id uuid not null references public.players on delete cascade,
  original_prompt text,
  locked_at timestamptz,
  unique (room_id, chain_index)
);

create table public.steps (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  chain_id uuid not null references public.chains on delete cascade,
  round int not null,
  artist_id uuid not null references public.players on delete cascade,
  source_step_id uuid references public.steps on delete set null,
  saw_prompt boolean not null default false,  -- true = 不能猜這題
  image_path text,
  status text not null default 'pending'
    check (status in ('pending','submitted','missed')),
  submitted_at timestamptz,
  unique (chain_id, round),
  unique (room_id, round, artist_id)
);

create table public.guesses (
  id uuid primary key default gen_random_uuid(),
  chain_id uuid not null references public.chains on delete cascade,
  player_id uuid not null references public.players on delete cascade,
  answer text,
  submitted_at timestamptz,
  elapsed_ms int,
  review_order int,
  verdict public.verdict,
  speed_rank int,
  points numeric(5,1) not null default 0,
  unique (chain_id, player_id)
);

create table public.reviews (
  id bigint generated always as identity primary key,
  guess_id uuid not null references public.guesses on delete cascade,
  verdict public.verdict not null,
  decided_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

-- ───────────── 權限：前端完全不能直接碰資料表 ─────────────
alter table public.rooms      enable row level security;
alter table public.room_hosts enable row level security;
alter table public.players    enable row level security;
alter table public.chains     enable row level security;
alter table public.steps      enable row level security;
alter table public.guesses    enable row level security;
alter table public.reviews    enable row level security;

revoke all on public.rooms, public.room_hosts, public.players, public.chains,
  public.steps, public.guesses, public.reviews from anon, authenticated;

-- Realtime 只廣播「版本變了」，沒有遊戲內容，所以登入者都能聽
create policy "room signals" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast'
         and (select realtime.topic()) like 'room:%');

-- ───────────── 內部函式（private 不對外開放）─────────────
create schema if not exists private;

-- 找房間並鎖住，讓同房間的操作一個一個排隊執行
create function private.lock_room(p_code text) returns public.rooms
language plpgsql set search_path = '' as $$
declare r public.rooms;
begin
  if auth.uid() is null then raise exception '請先重新整理頁面'; end if;
  select * into r from public.rooms where code = upper(trim(p_code)) for update;
  if not found then raise exception '找不到這個房間'; end if;
  return r;
end $$;

create function private.is_host(p_room uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.room_hosts
                 where room_id = p_room and user_id = auth.uid());
$$;

create function private.lock_room_as_host(p_code text) returns public.rooms
language plpgsql set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room(p_code);
  if not private.is_host(r.id) then raise exception '只有裁判可以這樣做'; end if;
  return r;
end $$;

create function private.bump(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms;
begin
  update public.rooms set version = version + 1 where id = p_room returning * into r;
  perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.code, true);
end $$;

create function private.random_text(p_alphabet text, p_len int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr(p_alphabet, 1 + get_byte(b, i) % length(p_alphabet), 1), '')
  from (select extensions.gen_random_bytes(p_len) as b) x, generate_series(0, p_len - 1) i;
$$;

-- ───────────── 對外 RPC ─────────────
create function public.create_room(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_code text;
begin
  if auth.uid() is null then raise exception '請先重新整理頁面'; end if;
  if coalesce(p_pin, '') !~ '^[0-9]{6}$' then raise exception 'PIN 要剛好 6 位數字'; end if;
  loop
    v_code := private.random_text('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 4); -- 不含 0 O 1 I L
    insert into public.rooms (code, host_pin_hash)
      values (v_code, extensions.crypt(p_pin, extensions.gen_salt('bf')))
      on conflict (code) do nothing returning * into r;
    exit when found;
  end loop;
  insert into public.room_hosts values (r.id, auth.uid());
  return jsonb_build_object('code', r.code);
end $$;

create function public.claim_host(p_code text, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room(p_code);
  if extensions.crypt(coalesce(p_pin, ''), r.host_pin_hash) <> r.host_pin_hash then
    raise exception 'PIN 不正確';
  end if;
  if exists (select 1 from public.players where room_id = r.id and user_id = auth.uid()) then
    raise exception '這個瀏覽器已經是玩家，請換一台裝置當裁判';
  end if;
  insert into public.room_hosts values (r.id, auth.uid()) on conflict do nothing;
end $$;

create function public.join_room(p_code text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_name text := trim(coalesce(p_nickname, '')); v_code text;
begin
  r := private.lock_room(p_code);
  if private.is_host(r.id) then raise exception '這個瀏覽器已經是裁判，請換一台裝置加入'; end if;
  if r.phase <> 'lobby' then raise exception '遊戲已經開始，請改用重連碼回到座位'; end if;
  if char_length(v_name) not between 1 and 12 then raise exception '暱稱要 1 到 12 個字'; end if;
  if exists (select 1 from public.players where room_id = r.id and user_id = auth.uid()) then
    raise exception '你已經在房間裡了，請重新整理頁面';
  end if;
  if exists (select 1 from public.players where room_id = r.id and lower(nickname) = lower(v_name)) then
    raise exception '這個暱稱有人用了，換一個吧';
  end if;
  if (select count(*) from public.players where room_id = r.id) >= 30 then
    raise exception '房間人數已滿';
  end if;
  v_code := private.random_text('0123456789', 4);
  insert into public.players (room_id, user_id, nickname, rejoin_code_hash)
    values (r.id, auth.uid(), v_name, extensions.crypt(v_code, extensions.gen_salt('bf')));
  perform private.bump(r.id);
  return jsonb_build_object('rejoin_code', v_code);
end $$;

create function public.rejoin_room(p_code text, p_nickname text, p_rejoin_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; p public.players;
begin
  r := private.lock_room(p_code);
  if private.is_host(r.id) then raise exception '這個瀏覽器已經是裁判，請換一台裝置加入'; end if;
  select * into p from public.players
    where room_id = r.id and lower(nickname) = lower(trim(coalesce(p_nickname, '')));
  if not found or extensions.crypt(coalesce(p_rejoin_code, ''), p.rejoin_code_hash) <> p.rejoin_code_hash then
    raise exception '暱稱或重連碼不正確';
  end if;
  if exists (select 1 from public.players
             where room_id = r.id and user_id = auth.uid() and id <> p.id) then
    raise exception '這個瀏覽器已經是另一位玩家';
  end if;
  update public.players set user_id = auth.uid(), last_seen_at = now() where id = p.id;
  perform private.bump(r.id);
end $$;

-- 玩家忘記重連碼時，由裁判重發一組
create function public.reissue_rejoin_code(p_code text, p_player_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_code text;
begin
  r := private.lock_room_as_host(p_code);
  v_code := private.random_text('0123456789', 4);
  update public.players set rejoin_code_hash = extensions.crypt(v_code, extensions.gen_salt('bf'))
    where id = p_player_id and room_id = r.id;
  if not found then raise exception '找不到這位玩家'; end if;
  return jsonb_build_object('rejoin_code', v_code);
end $$;

create function public.remove_player(p_code text, p_player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.phase <> 'lobby' then raise exception '遊戲開始後不能移除玩家'; end if;
  delete from public.players where id = p_player_id and room_id = r.id;
  if found then perform private.bump(r.id); end if;
end $$;

create function public.start_game(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; n int; v_min int;
begin
  r := private.lock_room_as_host(p_code);
  if r.phase <> 'lobby' then return; end if;   -- 連點第二下：什麼都不做
  if r.version <> p_version then raise exception '名單剛剛有變動，請確認後再按一次'; end if;
  select count(*) into n from public.players where room_id = r.id;
  v_min := (r.settings->>'rounds')::int + 1;   -- 5 輪至少要 6 人，才不會畫到自己的題目
  if n < v_min then raise exception '至少要 % 位玩家才能開始', v_min; end if;

  update public.players p set seat = s.seat
    from (select id, row_number() over (order by random()) - 1 as seat
          from public.players where room_id = r.id) s
    where p.id = s.id;
  insert into public.chains (room_id, chain_index, owner_id)
    select room_id, seat, id from public.players where room_id = r.id;
  update public.rooms set phase = 'prompt', phase_starts_at = now(),
    phase_deadline = now() + make_interval(secs => (settings->>'prompt_seconds')::int)
    where id = r.id;
  perform private.bump(r.id);
end $$;

-- 重新開始：保留玩家，清掉題目、畫作與分數
create function public.reset_to_lobby(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.phase = 'lobby' then return; end if;
  delete from public.chains where room_id = r.id;
  update public.players set seat = null, is_active = true where room_id = r.id;
  update public.rooms set phase = 'lobby', round = 0, chain_index = null, review_index = null,
    review_mode = 'sequential', phase_starts_at = null, phase_deadline = null where id = r.id;
  perform private.bump(r.id);
end $$;

-- 唯一的讀取入口：只回傳「這個人現在可以看到的東西」
create function public.get_room_view(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me public.players; v_role text := 'guest';
begin
  if auth.uid() is null then raise exception '請先重新整理頁面'; end if;
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception '找不到這個房間'; end if;

  update public.players set last_seen_at = now()
    where room_id = r.id and user_id = auth.uid() returning * into me;
  if me.id is not null then v_role := 'player';
  elsif private.is_host(r.id) then v_role := 'judge';
  end if;

  return jsonb_build_object(
    'code', r.code, 'phase', r.phase, 'version', r.version, 'role', v_role,
    'server_now', now(), 'phase_deadline', r.phase_deadline,
    'expected_players', (r.settings->>'expected_players')::int,
    'min_players', (r.settings->>'rounds')::int + 1,
    'me', case when me.id is not null
      then jsonb_build_object('id', me.id, 'nickname', me.nickname) end,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nickname', nickname,
               'online', last_seen_at > now() - interval '15 seconds') order by joined_at)
      from public.players where room_id = r.id), '[]'::jsonb)
  );
end $$;

-- 函式預設人人可執行，全部收回，只開放給已登入（含匿名登入）的人
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.create_room(text), public.claim_host(text, text), public.join_room(text, text),
  public.rejoin_room(text, text, text), public.reissue_rejoin_code(text, uuid),
  public.remove_player(text, uuid), public.start_game(text, int),
  public.reset_to_lobby(text), public.get_room_view(text)
  from public, anon;
grant usage on schema public to authenticated;
grant execute on function
  public.create_room(text), public.claim_host(text, text), public.join_room(text, text),
  public.rejoin_room(text, text, text), public.reissue_rejoin_code(text, uuid),
  public.remove_player(text, uuid), public.start_game(text, int),
  public.reset_to_lobby(text), public.get_room_view(text)
  to authenticated;

commit;

notify pgrst, 'reload schema';
select '完成，大廳資料庫已建立' as result;
