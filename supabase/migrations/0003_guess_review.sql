-- 畫圖接龍走鐘猜題：猜題 + 裁判逐一評分 + 總覽重判 + 計分
-- 用法：先執行過 0001、0002，再把這份整份貼到 SQL Editor，按一次 Run。
begin;

-- ───────────── 遊戲常數（新房間用這份；要調整就改這裡）─────────────
alter table public.rooms alter column settings set default '{
  "expected_players": 12,
  "rounds": 5,
  "prompt_seconds": 90,
  "draw_seconds": 45,
  "draw_seconds_by_round": [45, 45, 45, 50, 50],
  "upload_grace_seconds": 8,
  "guess_seconds": 45,
  "countdown_seconds": 3,
  "base_points": 12,
  "min_points": 1
}'::jsonb;
update public.rooms set settings = settings || '{"draw_seconds_by_round": [45, 45, 45, 50, 50]}'::jsonb;

-- 停在上一版終點「5 輪接龍完成」的房間沒有猜題資料，退回大廳重開一局
delete from public.chains where room_id in (select id from public.rooms where phase = 'guessing');
update public.players set seat = null, is_active = true
  where room_id in (select id from public.rooms where phase = 'guessing');
update public.rooms set phase = 'lobby', round = 0, chain_index = null, version = version + 1
  where phase = 'guessing';

-- ───────────── 圖片權限：猜題開始後，最後一張圖公開給全場 ─────────────
create function private.final_step(p_chain uuid) returns public.steps
language sql stable security definer set search_path = '' as $$
  select s from public.steps s where s.chain_id = p_chain and s.status = 'submitted'
  order by s.round desc limit 1;
$$;

create or replace function private.can_view_drawing(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (   -- 自己畫的
    select 1 from public.steps s
    join public.players p on p.id = s.artist_id
    where p.user_id = auth.uid() and p_path like s.room_id || '/' || s.id || '/%')
  or exists (       -- 這一輪派給自己的上一張圖
    select 1 from public.steps mine
    join public.rooms r on r.id = mine.room_id
    join public.players p on p.id = mine.artist_id
    join public.steps src on src.id = mine.source_step_id
    where p.user_id = auth.uid() and r.phase = 'drawing' and mine.round = r.round
      and mine.status <> 'missed' and src.image_path = p_path)
  or exists (       -- 正在處理的那條鏈：猜題與評分時只公開最後一張，鎖定後整條公開
    select 1 from public.steps s
    join public.chains c on c.id = s.chain_id
    join public.rooms r on r.id = s.room_id and r.chain_index = c.chain_index
    where s.image_path = p_path and s.status = 'submitted'
      and (r.phase = 'replay' or (r.phase in ('guessing','reviewing','summary')
           and s.id = (private.final_step(c.id)).id)));
$$;

-- ───────────── 內部流程 ─────────────
create function private.current_chain(r public.rooms) returns public.chains
language sql stable set search_path = '' as $$
  select c from public.chains c where c.room_id = r.id and c.chain_index = r.chain_index;
$$;

create or replace function private.start_round(p_room uuid, p_round int) returns void
language plpgsql set search_path = '' as $$
begin
  update public.steps s set
      source_step_id = src.id,
      status = case when p.is_active then 'pending' else 'missed' end,
      saw_prompt = (src.id is null and p.is_active)
    from public.steps me
    join public.players p on p.id = me.artist_id
    left join lateral (
      select x.id from public.steps x
      where x.chain_id = me.chain_id and x.round < p_round and x.status = 'submitted'
      order by x.round desc limit 1) src on true
    where s.id = me.id and me.room_id = p_room and me.round = p_round;
  update public.rooms set phase = 'drawing', round = p_round, phase_starts_at = clock_timestamp(),
    phase_deadline = clock_timestamp() + make_interval(secs => coalesce(
      settings->'draw_seconds_by_round'->>(p_round - 1), settings->>'draw_seconds')::int)
    where id = p_room;
  perform private.bump(p_room);
end $$;

-- 出題者和看過原線索的人不能猜
create function private.start_guessing(p_room uuid, p_chain_index int) returns void
language plpgsql set search_path = '' as $$
declare v_start timestamptz;
begin
  insert into public.guesses (chain_id, player_id)
    select c.id, p.id from public.chains c
    join public.players p on p.room_id = c.room_id
    where c.room_id = p_room and c.chain_index = p_chain_index
      and p.is_active and p.id <> c.owner_id
      and not exists (select 1 from public.steps s
        where s.chain_id = c.id and s.artist_id = p.id and s.saw_prompt)
    on conflict do nothing;
  select clock_timestamp() + make_interval(secs => (settings->>'countdown_seconds')::int)
    into v_start from public.rooms where id = p_room;
  update public.rooms set phase = 'guessing', chain_index = p_chain_index, review_index = null,
    review_mode = 'sequential', phase_starts_at = v_start,
    phase_deadline = v_start + make_interval(secs => (settings->>'guess_seconds')::int)
    where id = p_room;
  perform private.bump(p_room);
end $$;

-- 計分：只有「對」和「半對」占順位 k，依速度排。半對打對折，保留 .5
create function private.enter_summary(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms; c public.chains;
begin
  select * into r from public.rooms where id = p_room;
  c := private.current_chain(r);
  update public.guesses set speed_rank = null, points = 0 where chain_id = c.id;
  update public.guesses g set speed_rank = k.k,
      points = greatest((r.settings->>'base_points')::int - (k.k - 1), (r.settings->>'min_points')::int)
               * case g.verdict when 'half' then 0.5 else 1 end
    from (select id, row_number() over (order by review_order) as k from public.guesses
          where chain_id = c.id and verdict in ('correct','half')) k
    where g.id = k.id;
  update public.rooms set phase = 'summary', review_index = null, review_mode = 'sequential',
    phase_starts_at = null, phase_deadline = null where id = p_room;
  perform private.bump(p_room);
end $$;

create or replace function private.finish_phase(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms; c public.chains; n int;
begin
  select * into r from public.rooms where id = p_room;
  if r.phase = 'prompt' then
    update public.chains c2 set original_prompt = b.prompt
      from (select id, row_number() over (order by random()) k from public.chains
            where room_id = p_room and original_prompt is null) m
      join (select prompt, row_number() over (order by random()) k from unnest(array[
        '貓咪在開會','會飛的珍珠奶茶','恐龍排隊買雞排','外星人搭捷運','阿嬤騎機車衝浪','熊貓當健身教練',
        '太空人在曬棉被','殭屍上瑜珈課','企鵝開計程車','鯊魚看牙醫','忍者掉了拖鞋','聖誕老人塞車',
        '香蕉在談戀愛','雪人吃麻辣鍋','長頸鹿坐雲霄飛車','機器人尿床','鴨子搶銀行','章魚彈鋼琴',
        '烏龜參加賽車','河馬跳芭蕾','樹懶趕上班','獅子燙頭髮','海盜在洗碗','吸血鬼做日光浴',
        '蝸牛搬家','大象躲貓貓','青蛙求婚','無尾熊熬夜','公雞睡過頭','駱駝在游泳']) prompt) b
      on b.k = m.k
      where c2.id = m.id;
    select count(*) into n from public.players where room_id = p_room;
    insert into public.steps (room_id, chain_id, round, artist_id)
      select p_room, ch.id, g.round, p.id
      from public.chains ch
      cross join generate_series(1, (r.settings->>'rounds')::int) as g(round)
      join public.players p on p.room_id = p_room and p.seat = (ch.chain_index + g.round) % n
      where ch.room_id = p_room;
    perform private.start_round(p_room, 1);

  elsif r.phase = 'drawing' then
    update public.steps set status = 'missed'
      where room_id = p_room and round = r.round and status = 'pending';
    if r.round < (r.settings->>'rounds')::int then
      perform private.start_round(p_room, r.round + 1);
    else
      perform private.start_guessing(p_room, 0);
    end if;

  elsif r.phase = 'guessing' then
    c := private.current_chain(r);
    update public.guesses set verdict = 'skipped' where chain_id = c.id and submitted_at is null;
    update public.guesses g set review_order = o.k
      from (select id, row_number() over (order by elapsed_ms, submitted_at, id) as k
            from public.guesses where chain_id = c.id and submitted_at is not null) o
      where g.id = o.id;
    if exists (select 1 from public.guesses where chain_id = c.id and review_order = 1) then
      update public.rooms set phase = 'reviewing', review_index = 1, review_mode = 'sequential',
        phase_starts_at = null, phase_deadline = null where id = p_room;
      perform private.bump(p_room);
    else
      perform private.enter_summary(p_room);   -- 沒有人作答
    end if;
  end if;
end $$;

create or replace function private.finish_if_all_done(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms; v_waiting int;
begin
  select * into r from public.rooms where id = p_room;
  if not exists (select 1 from public.players where room_id = p_room and is_active) then return; end if;
  if r.phase = 'prompt' then
    select count(*) into v_waiting from public.chains c join public.players p on p.id = c.owner_id
      where c.room_id = p_room and p.is_active and c.original_prompt is null;
  elsif r.phase = 'drawing' then
    select count(*) into v_waiting from public.steps
      where room_id = p_room and round = r.round and status = 'pending';
  elsif r.phase = 'guessing' then
    select count(*) into v_waiting from public.guesses
      where chain_id = (private.current_chain(r)).id and submitted_at is null and verdict is null;
  else return;
  end if;
  if v_waiting = 0 then perform private.finish_phase(p_room); end if;
end $$;

-- ───────────── 玩家：猜題 ─────────────
-- p_answer 傳 null 代表時間到還是空白，記為未作答
create function public.submit_guess(p_code text, p_chain_index int, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz := clock_timestamp();   -- 排隊等鎖之前就記下時間，才公平
  r public.rooms; g public.guesses;
  v text := trim(regexp_replace(coalesce(p_answer, ''), '\s+', ' ', 'g'));
begin
  r := private.lock_room(p_code);
  if r.phase <> 'guessing' or r.chain_index <> p_chain_index then
    raise exception '這一題的猜題時間已經結束';
  end if;
  select gs.* into g from public.guesses gs join public.players p on p.id = gs.player_id
    where gs.chain_id = (private.current_chain(r)).id and p.user_id = auth.uid();
  if not found then raise exception '這一題你不用猜'; end if;
  if g.submitted_at is not null or g.verdict is not null then return; end if;  -- 每題只能交一次
  if p_answer is null then
    update public.guesses set verdict = 'skipped' where id = g.id;
  else
    if char_length(v) not between 1 and 30 then raise exception '答案要 1 到 30 個字'; end if;
    update public.guesses set answer = v, submitted_at = v_at,
      elapsed_ms = greatest(0, round(extract(epoch from v_at - r.phase_starts_at) * 1000))::int
      where id = g.id;
  end if;
  perform private.finish_if_all_done(r.id);
end $$;

-- ───────────── 裁判：評分 ─────────────
create function public.judge_guess(p_code text, p_version int, p_verdict public.verdict) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_guess uuid; v_chain uuid;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'reviewing' then return; end if;  -- 連點不會跳過人
  if p_verdict not in ('correct','half','wrong') then raise exception '請選對、半對或不對'; end if;
  v_chain := (private.current_chain(r)).id;
  update public.guesses set verdict = p_verdict
    where chain_id = v_chain and review_order = r.review_index returning id into v_guess;
  insert into public.reviews (guess_id, verdict, decided_by) values (v_guess, p_verdict, auth.uid());
  if r.review_mode = 'sequential' and exists (
    select 1 from public.guesses where chain_id = v_chain and review_order = r.review_index + 1) then
    update public.rooms set review_index = review_index + 1 where id = r.id;
    perform private.bump(r.id);
  else
    perform private.enter_summary(r.id);       -- 全部判完，或重判完成
  end if;
end $$;

create function public.rejudge(p_code text, p_version int, p_player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_order int;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'summary' then return; end if;
  select review_order into v_order from public.guesses
    where chain_id = (private.current_chain(r)).id and player_id = p_player_id;
  if v_order is null then raise exception '這位玩家沒有作答，不能重判'; end if;
  update public.rooms set phase = 'reviewing', review_mode = 'rejudge', review_index = v_order
    where id = r.id;
  perform private.bump(r.id);
end $$;

-- 總分是由「已鎖定的鏈」加總出來的，所以重複鎖定或解除都不會算錯
create function public.lock_chain(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'summary' then return; end if;
  update public.chains set locked_at = now() where room_id = r.id and chain_index = r.chain_index;
  update public.rooms set phase = 'replay' where id = r.id;
  perform private.bump(r.id);
end $$;

create function public.unlock_chain(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'replay' then return; end if;
  update public.chains set locked_at = null where room_id = r.id and chain_index = r.chain_index;
  update public.rooms set phase = 'summary' where id = r.id;
  perform private.bump(r.id);
end $$;

create function public.next_chain(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase <> 'replay' then return; end if;
  if exists (select 1 from public.chains where room_id = r.id and chain_index = r.chain_index + 1) then
    perform private.start_guessing(r.id, r.chain_index + 1);
  else
    update public.rooms set phase = 'finished' where id = r.id;
    perform private.bump(r.id);
  end if;
end $$;

create or replace function public.set_player_active(p_code text, p_player_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  update public.players set is_active = p_active where id = p_player_id and room_id = r.id;
  if not found then raise exception '找不到這位玩家'; end if;
  if not p_active and r.phase = 'drawing' then
    update public.steps set status = 'missed'
      where room_id = r.id and round = r.round and artist_id = p_player_id and status = 'pending';
  elsif not p_active and r.phase = 'guessing' then
    update public.guesses set verdict = 'skipped'
      where chain_id = (private.current_chain(r)).id and player_id = p_player_id and submitted_at is null;
  end if;
  perform private.bump(r.id);
  if not p_active then perform private.finish_if_all_done(r.id); end if;
end $$;

-- ───────────── 讀取入口（取代上一版）─────────────
create or replace function public.get_room_view(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms; me public.players; c public.chains; v_role text := 'guest';
  v_task jsonb; v_chain jsonb; v_review jsonb; v_results jsonb; v_standings jsonb;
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

  return jsonb_build_object(
    'code', r.code, 'phase', r.phase, 'version', r.version, 'role', v_role,
    'server_now', clock_timestamp(), 'phase_starts_at', r.phase_starts_at,
    'phase_deadline', r.phase_deadline, 'advance_at', private.advance_at(r),
    'round', r.round, 'rounds', (r.settings->>'rounds')::int,
    'expected_players', (r.settings->>'expected_players')::int,
    'min_players', (r.settings->>'rounds')::int + 1,
    'me', case when me.id is not null
      then jsonb_build_object('id', me.id, 'nickname', me.nickname) end,
    'task', v_task, 'chain', v_chain, 'review', v_review,
    'results', v_results, 'standings', v_standings,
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
                 else false end) order by p.joined_at)
      from public.players p
      left join public.guesses g on r.phase = 'guessing' and g.chain_id = c.id and g.player_id = p.id
      where p.room_id = r.id), '[]'::jsonb)
  );
end $$;

-- ───────────── 權限 ─────────────
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.can_upload_drawing(text), private.can_view_drawing(text) to authenticated;

revoke execute on function
  public.submit_guess(text, int, text), public.judge_guess(text, int, public.verdict),
  public.rejudge(text, int, uuid), public.lock_chain(text, int),
  public.unlock_chain(text, int), public.next_chain(text, int) from public, anon;
grant execute on function
  public.submit_guess(text, int, text), public.judge_guess(text, int, public.verdict),
  public.rejudge(text, int, uuid), public.lock_chain(text, int),
  public.unlock_chain(text, int), public.next_chain(text, int) to authenticated;

commit;

notify pgrst, 'reload schema';
select '完成，猜題與評分已建立' as result;
