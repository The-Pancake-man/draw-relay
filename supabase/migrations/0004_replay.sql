-- 畫圖接龍走鐘猜題：回放進化史 + 裁判可看重連碼
-- 用法：先執行過 0001、0002、0003，再把這份整份貼到 SQL Editor，按一次 Run。
begin;

-- 回放進度存在房間裡，全場才會同步。replay_step 是 null 時顯示排名
alter table public.rooms add column replay_step int;
alter table public.rooms add column replay_auto boolean not null default false;

-- 重連碼改成可讀，裁判才看得到（資料表本身仍然不開放給前端）
-- 舊玩家的重連碼當初是加密存的，無法還原，由裁判按「產生」給新的一組
alter table public.players add column rejoin_code text;
alter table public.players drop column rejoin_code_hash;

create or replace function public.join_room(p_code text, p_nickname text) returns jsonb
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
  insert into public.players (room_id, user_id, nickname, rejoin_code)
    values (r.id, auth.uid(), v_name, v_code);
  perform private.bump(r.id);
  return jsonb_build_object('rejoin_code', v_code);
end $$;

create or replace function public.rejoin_room(p_code text, p_nickname text, p_rejoin_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; p public.players;
begin
  r := private.lock_room(p_code);
  if private.is_host(r.id) then raise exception '這個瀏覽器已經是裁判，請換一台裝置加入'; end if;
  select * into p from public.players
    where room_id = r.id and lower(nickname) = lower(trim(coalesce(p_nickname, '')));
  if not found or p.rejoin_code is distinct from trim(p_rejoin_code) then
    raise exception '暱稱或重連碼不正確';
  end if;
  if exists (select 1 from public.players
             where room_id = r.id and user_id = auth.uid() and id <> p.id) then
    raise exception '這個瀏覽器已經是另一位玩家';
  end if;
  update public.players set user_id = auth.uid(), last_seen_at = now() where id = p.id;
  perform private.bump(r.id);
end $$;

create or replace function public.reissue_rejoin_code(p_code text, p_player_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_code text;
begin
  r := private.lock_room_as_host(p_code);
  v_code := private.random_text('0123456789', 4);
  update public.players set rejoin_code = v_code
    where id = p_player_id and room_id = r.id;
  if not found then raise exception '找不到這位玩家'; end if;
  perform private.bump(r.id);
  return jsonb_build_object('rejoin_code', v_code);
end $$;

create or replace function public.lock_chain(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'summary' then return; end if;
  update public.chains set locked_at = now() where room_id = r.id and chain_index = r.chain_index;
  update public.rooms set phase = 'replay', replay_step = null, replay_auto = false,
    phase_starts_at = null where id = r.id;
  perform private.bump(r.id);
end $$;

-- 裁判控制回放。p_step 傳 null 代表關閉回放、回到排名
create function public.set_replay(p_code text, p_version int, p_step int, p_auto boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'replay' then return; end if;
  update public.rooms set
    replay_step = case when p_step is null then null
      else least(greatest(p_step, 0), (settings->>'rounds')::int) end,
    replay_auto = coalesce(p_auto, false) and p_step is not null,
    phase_starts_at = clock_timestamp()
    where id = r.id;
  perform private.bump(r.id);
end $$;

-- 讀取入口（取代上一版）
create or replace function public.get_room_view(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms; me public.players; c public.chains; v_role text := 'guest';
  v_task jsonb; v_chain jsonb; v_review jsonb; v_results jsonb; v_standings jsonb; v_replay jsonb;
begin
  if auth.uid() is null then raise exception '請先重新整理頁面'; end if;
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception '找不到這個房間'; end if;
  perform private.advance_if_due(r.id);

  update public.players set last_seen_at = now()
    where room_id = r.id and user_id = auth.uid() returning * into me;
  if me.id is not null then v_role := 'player';
  elsif private.is_host(r.id) then v_role := 'judge';
  end if;
  select * into r from public.rooms where id = r.id;

  if me.id is not null and r.phase = 'prompt' then
    select jsonb_build_object('my_prompt', ch.original_prompt) into v_task
      from public.chains ch where ch.owner_id = me.id;
  elsif me.id is not null and r.phase = 'drawing' then
    select jsonb_build_object('step_id', s.id, 'status', s.status,
        'upload_prefix', r.id || '/' || s.id)
      || case when s.status = 'missed' then '{}'::jsonb
              when s.source_step_id is null then jsonb_build_object('prompt', ch.original_prompt)
              else jsonb_build_object('image_path', src.image_path) end
      into v_task
      from public.steps s join public.chains ch on ch.id = s.chain_id
      left join public.steps src on src.id = s.source_step_id
      where s.artist_id = me.id and s.round = r.round;
  end if;

  if r.phase in ('guessing','reviewing','summary','replay') then
    c := private.current_chain(r);
    -- 原線索在猜題結束後才給，裁判和投影也一樣
    v_chain := jsonb_build_object('index', r.chain_index,
      'total', (select count(*) from public.chains where room_id = r.id),
      'owner', (select nickname from public.players where id = c.owner_id),
      'image_path', (private.final_step(c.id)).image_path,
      'prompt', case when r.phase <> 'guessing' then c.original_prompt end);
  end if;

  if me.id is not null and r.phase = 'guessing' then
    select jsonb_build_object('answer', g.answer,
        'guess', case when me.id = c.owner_id then 'owner'
          when exists (select 1 from public.steps s where s.chain_id = c.id
                       and s.artist_id = me.id and s.saw_prompt) then 'saw_prompt'
          when g.id is null then 'absent'
          when g.submitted_at is not null then 'submitted'
          when g.verdict is not null then 'skipped' else 'pending' end)
      into v_task
      from (select 1) x left join public.guesses g on g.chain_id = c.id and g.player_id = me.id;
  end if;

  if r.phase = 'reviewing' then   -- 只給正在審的那一位
    select jsonb_build_object('index', r.review_index, 'mode', r.review_mode,
        'count', (select count(*) from public.guesses where chain_id = c.id and review_order is not null),
        'nickname', p.nickname, 'answer', g.answer, 'elapsed_ms', g.elapsed_ms, 'verdict', g.verdict)
      into v_review
      from public.guesses g join public.players p on p.id = g.player_id
      where g.chain_id = c.id and g.review_order = r.review_index;
  elsif r.phase in ('summary','replay') then
    select coalesce(jsonb_agg(jsonb_build_object('player_id', p.id, 'nickname', p.nickname,
        'answer', g.answer, 'elapsed_ms', g.elapsed_ms, 'verdict', g.verdict,
        'speed_rank', g.speed_rank, 'points', g.points) order by g.review_order nulls last, p.joined_at), '[]'::jsonb)
      into v_results
      from public.guesses g join public.players p on p.id = g.player_id where g.chain_id = c.id;
  end if;

  if r.phase in ('replay','finished') then   -- 總分相同就同名次
    select jsonb_agg(jsonb_build_object('player_id', t.id, 'nickname', t.nickname,
        'points', t.total, 'rank', t.rank) order by t.rank, t.joined_at)
      into v_standings
      from (select p.id, p.nickname, p.joined_at, coalesce(sum(s.points), 0) as total,
              rank() over (order by coalesce(sum(s.points), 0) desc) as rank
            from public.players p
            left join (select g.player_id, g.points from public.guesses g
                       join public.chains ch on ch.id = g.chain_id
                       where ch.room_id = r.id and ch.locked_at is not null) s on s.player_id = p.id
            where p.room_id = r.id group by p.id) t;
  end if;

  -- 回放：第 0 格是原題目，第 1～5 格是每一棒的圖
  if r.phase = 'replay' and r.replay_step is not null then
    select jsonb_build_object('step', r.replay_step, 'auto', r.replay_auto,
        'frames', jsonb_agg(jsonb_build_object('round', s.round, 'artist', p.nickname,
          'image_path', case when s.status = 'submitted' then s.image_path end) order by s.round))
      into v_replay
      from public.steps s join public.players p on p.id = s.artist_id where s.chain_id = c.id;
  end if;

  return jsonb_build_object(
    'code', r.code, 'phase', r.phase, 'version', r.version, 'role', v_role,
    'server_now', clock_timestamp(), 'phase_starts_at', r.phase_starts_at,
    'phase_deadline', r.phase_deadline, 'advance_at', private.advance_at(r),
    'round', r.round, 'rounds', (r.settings->>'rounds')::int,
    'expected_players', (r.settings->>'expected_players')::int,
    'min_players', (r.settings->>'rounds')::int + 1,
    'me', case when me.id is not null
      then jsonb_build_object('id', me.id, 'nickname', me.nickname,
        'rejoin_code', me.rejoin_code) end,
    'task', v_task, 'chain', v_chain, 'review', v_review,
    'results', v_results, 'standings', v_standings, 'replay', v_replay,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
               'online', p.last_seen_at > now() - interval '15 seconds',
               'active', p.is_active,
               'in_turn', case when r.phase = 'guessing' then g.id is not null else p.is_active end,
               'done', case r.phase
                 when 'prompt' then exists (select 1 from public.chains ch
                   where ch.owner_id = p.id and ch.original_prompt is not null)
                 when 'drawing' then exists (select 1 from public.steps s
                   where s.artist_id = p.id and s.round = r.round and s.status <> 'pending')
                 when 'guessing' then coalesce(g.submitted_at is not null or g.verdict is not null, false)
                 else false end)
               -- 重連碼只給裁判
               || case when v_role = 'judge' then jsonb_build_object('rejoin_code', p.rejoin_code)
                       else '{}'::jsonb end order by p.joined_at)
      from public.players p
      left join public.guesses g on r.phase = 'guessing' and g.chain_id = c.id and g.player_id = p.id
      where p.room_id = r.id), '[]'::jsonb)
  );
end $$;

revoke execute on function public.set_replay(text, int, int, boolean) from public, anon;
grant execute on function public.set_replay(text, int, int, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
select '完成，回放與重連碼已建立' as result;
