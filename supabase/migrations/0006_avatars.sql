-- 畫圖接龍走鐘猜題：玩家自己選角色和顏色
-- 用法：先執行過 0001～0005，再把這份整份貼到 SQL Editor，按一次 Run。
begin;

-- 格式是「角色-顏色編號」，沒選過就是 null，由網頁自動分配
alter table public.players add column avatar text
  check (avatar ~ '^(clock|crayon|gift|mouse|rabbit|dog)-[0-5]$');

-- 不更新房間版本號，免得有人換角色時，裁判剛好按不了「開始遊戲」
create function public.set_avatar(p_code text, p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room(p_code);
  if r.phase <> 'lobby' then raise exception '遊戲開始後不能換角色'; end if;
  if p_avatar is null or p_avatar !~ '^(clock|crayon|gift|mouse|rabbit|dog)-[0-5]$' then
    raise exception '沒有這個角色';
  end if;
  update public.players set avatar = p_avatar where room_id = r.id and user_id = auth.uid();
  if not found then raise exception '你不在這個房間裡'; end if;
end $$;

-- 讀取入口（取代上一版）：名單多了角色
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

  -- 總分相同就同名次。總覽時先把還沒鎖定的這一題也算進去，讓裁判看試算結果
  if r.phase in ('summary','replay','finished') then
    select jsonb_agg(jsonb_build_object('player_id', t.id, 'nickname', t.nickname,
        'points', t.total, 'rank', t.rank) order by t.rank, t.joined_at)
      into v_standings
      from (select p.id, p.nickname, p.joined_at, coalesce(sum(s.points), 0) as total,
              rank() over (order by coalesce(sum(s.points), 0) desc) as rank
            from public.players p
            left join (select g.player_id, g.points from public.guesses g
                       join public.chains ch on ch.id = g.chain_id
                       where ch.room_id = r.id
                         and (ch.locked_at is not null or (r.phase = 'summary' and ch.id = c.id))) s on s.player_id = p.id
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
               'active', p.is_active, 'avatar', p.avatar,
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

revoke execute on function public.set_avatar(text, text) from public, anon;
grant execute on function public.set_avatar(text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
select '完成，選角色功能已建立' as result;
