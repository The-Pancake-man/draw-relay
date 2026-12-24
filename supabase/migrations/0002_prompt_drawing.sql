-- 畫圖接龍走鐘猜題：出題 + 5 輪畫圖接龍
-- 用法：先執行過 0001_lobby.sql，再把這份整份貼到 SQL Editor，按一次 Run。
begin;

-- ───────────── 畫作儲存空間（私有，只收 PNG，單檔 1 MB）─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drawings', 'drawings', false, 1048576, array['image/png'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 只有「這一輪輪到的畫師」能上傳到自己那一格。路徑：房間/步驟/隨機碼.png
create function private.can_upload_drawing(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.steps s
    join public.rooms r on r.id = s.room_id
    join public.players p on p.id = s.artist_id
    where p.user_id = auth.uid() and r.phase = 'drawing' and s.round = r.round
      and s.status = 'pending' and p_path like r.id || '/' || s.id || '/%.png');
$$;

-- 只能看自己畫的，或「這一輪派給自己的上一張圖」
create function private.can_view_drawing(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.steps s
    join public.players p on p.id = s.artist_id
    where p.user_id = auth.uid() and p_path like s.room_id || '/' || s.id || '/%')
  or exists (
    select 1 from public.steps mine
    join public.rooms r on r.id = mine.room_id
    join public.players p on p.id = mine.artist_id
    join public.steps src on src.id = mine.source_step_id
    where p.user_id = auth.uid() and r.phase = 'drawing' and mine.round = r.round
      and mine.status <> 'missed' and src.image_path = p_path);
$$;

create policy "drawings upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'drawings' and private.can_upload_drawing(name));
create policy "drawings view" on storage.objects for select to authenticated
  using (bucket_id = 'drawings' and private.can_view_drawing(name));

-- ───────────── 推進流程（內部函式，呼叫前都已鎖住房間）─────────────

-- 截止後再多等幾秒，讓手機把畫到一半的內容自動送上來
create function private.advance_at(r public.rooms) returns timestamptz
language sql immutable set search_path = '' as $$
  select r.phase_deadline + make_interval(secs => (r.settings->>'upload_grace_seconds')::int);
$$;

create function private.start_round(p_room uuid, p_round int) returns void
language plpgsql set search_path = '' as $$
begin
  -- 上一棒缺圖時，往前找最近一張有效的圖；完全沒有圖才給原線索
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
    phase_deadline = clock_timestamp() + make_interval(secs => (settings->>'draw_seconds')::int)
    where id = p_room;
  perform private.bump(p_room);
end $$;

-- 結束目前階段，進入下一階段
create function private.finish_phase(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms; n int;
begin
  select * into r from public.rooms where id = p_room;
  if r.phase = 'prompt' then
    -- 沒交題目的人，用備用題補上
    update public.chains c set original_prompt = b.prompt
      from (select id, row_number() over (order by random()) k from public.chains
            where room_id = p_room and original_prompt is null) m
      join (select prompt, row_number() over (order by random()) k from unnest(array[
        '貓咪在開會','會飛的珍珠奶茶','恐龍排隊買雞排','外星人搭捷運','阿嬤騎機車衝浪','熊貓當健身教練',
        '太空人在曬棉被','殭屍上瑜珈課','企鵝開計程車','鯊魚看牙醫','忍者掉了拖鞋','聖誕老人塞車',
        '香蕉在談戀愛','雪人吃麻辣鍋','長頸鹿坐雲霄飛車','機器人尿床','鴨子搶銀行','章魚彈鋼琴',
        '烏龜參加賽車','河馬跳芭蕾','樹懶趕上班','獅子燙頭髮','海盜在洗碗','吸血鬼做日光浴',
        '蝸牛搬家','大象躲貓貓','青蛙求婚','無尾熊熬夜','公雞睡過頭','駱駝在游泳']) prompt) b
      on b.k = m.k
      where c.id = m.id;
    -- 循環位移：第 r 輪，第 i 條鏈交給第 (i + r) mod N 位玩家
    select count(*) into n from public.players where room_id = p_room;
    insert into public.steps (room_id, chain_id, round, artist_id)
      select p_room, c.id, g.round, p.id
      from public.chains c
      cross join generate_series(1, (r.settings->>'rounds')::int) as g(round)
      join public.players p on p.room_id = p_room and p.seat = (c.chain_index + g.round) % n
      where c.room_id = p_room;
    perform private.start_round(p_room, 1);
  elsif r.phase = 'drawing' then
    update public.steps set status = 'missed'
      where room_id = p_room and round = r.round and status = 'pending';
    if r.round < (r.settings->>'rounds')::int then
      perform private.start_round(p_room, r.round + 1);
    else
      update public.rooms set phase = 'guessing', chain_index = 0,
        phase_starts_at = null, phase_deadline = null where id = p_room;
      perform private.bump(p_room);
    end if;
  end if;
end $$;

-- 在場的人都交了就提早進下一階段
create function private.finish_if_all_done(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms; v_waiting int; v_active int;
begin
  select * into r from public.rooms where id = p_room;
  select count(*) into v_active from public.players where room_id = p_room and is_active;
  if v_active = 0 then return; end if;
  if r.phase = 'prompt' then
    select count(*) into v_waiting from public.chains c join public.players p on p.id = c.owner_id
      where c.room_id = p_room and p.is_active and c.original_prompt is null;
  elsif r.phase = 'drawing' then
    select count(*) into v_waiting from public.steps
      where room_id = p_room and round = r.round and status = 'pending';
  else return;
  end if;
  if v_waiting = 0 then perform private.finish_phase(p_room); end if;
end $$;

-- 沒有常駐後端，所以由任何一台來抓狀態的裝置順便觸發。鎖住後會再檢查一次，只會推進一次。
create function private.advance_if_due(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if r.phase_deadline is null or clock_timestamp() < private.advance_at(r) then return; end if;
  select * into r from public.rooms where id = p_room for update;
  if r.phase_deadline is null or clock_timestamp() < private.advance_at(r) then return; end if;
  perform private.finish_phase(p_room);
end $$;

-- ───────────── 玩家操作 ─────────────
create function public.submit_prompt(p_code text, p_prompt text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v text := trim(regexp_replace(coalesce(p_prompt, ''), '\s+', ' ', 'g'));
begin
  r := private.lock_room(p_code);
  if r.phase <> 'prompt' then raise exception '出題時間已經結束'; end if;
  if char_length(v) not between 1 and 30 then raise exception '題目要 1 到 30 個字'; end if;
  update public.chains c set original_prompt = v from public.players p
    where c.room_id = r.id and p.id = c.owner_id and p.user_id = auth.uid();
  if not found then raise exception '你不在這一局裡'; end if;
  perform private.finish_if_all_done(r.id);
end $$;

-- p_path 傳 null 代表交白卷，下一棒會改看更前面的圖
create function public.submit_drawing(p_code text, p_step_id uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; s public.steps;
begin
  r := private.lock_room(p_code);
  select st.* into s from public.steps st join public.players p on p.id = st.artist_id
    where st.id = p_step_id and st.room_id = r.id and p.user_id = auth.uid();
  if not found then raise exception '這張圖不是派給你的'; end if;
  if s.status = 'submitted' then return; end if;      -- 網路重送：當作成功
  if r.phase <> 'drawing' or s.round <> r.round or s.status <> 'pending' then
    raise exception '這一輪已經結束';
  end if;
  if p_path is null then
    update public.steps set status = 'missed', submitted_at = clock_timestamp() where id = s.id;
  else
    if p_path not like r.id || '/' || s.id || '/%' or not exists (
      select 1 from storage.objects where bucket_id = 'drawings' and name = p_path) then
      raise exception '圖片沒有上傳成功，請再試一次';
    end if;
    update public.steps set status = 'submitted', image_path = p_path,
      submitted_at = clock_timestamp() where id = s.id;
  end if;
  perform private.finish_if_all_done(r.id);
end $$;

-- ───────────── 裁判操作 ─────────────
create function public.extend_time(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase_deadline is null then return; end if;
  update public.rooms set phase_deadline =
    greatest(phase_deadline, clock_timestamp()) + interval '30 seconds' where id = r.id;
  perform private.bump(r.id);
end $$;

-- 立即截止：把截止時間改成現在，手機仍有幾秒自動上傳目前的內容
create function public.end_now(p_code text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  if r.version <> p_version or r.phase_deadline is null
     or r.phase_deadline <= clock_timestamp() then return; end if;
  update public.rooms set phase_deadline = clock_timestamp() where id = r.id;
  perform private.bump(r.id);
end $$;

-- 標記離場：之後每一輪都不用等他
create function public.set_player_active(p_code text, p_player_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room_as_host(p_code);
  update public.players set is_active = p_active where id = p_player_id and room_id = r.id;
  if not found then raise exception '找不到這位玩家'; end if;
  if not p_active and r.phase = 'drawing' then
    update public.steps set status = 'missed'
      where room_id = r.id and round = r.round and artist_id = p_player_id and status = 'pending';
  end if;
  perform private.bump(r.id);
  if not p_active then perform private.finish_if_all_done(r.id); end if;
end $$;

-- ───────────── 讀取入口（取代上一版）─────────────
create or replace function public.get_room_view(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me public.players; v_role text := 'guest'; v_task jsonb;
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

  -- 只給「這一輪輪到自己的那一份」
  if me.id is not null and r.phase = 'prompt' then
    select jsonb_build_object('my_prompt', c.original_prompt) into v_task
      from public.chains c where c.owner_id = me.id;
  elsif me.id is not null and r.phase = 'drawing' then
    select jsonb_build_object('step_id', s.id, 'status', s.status,
        'upload_prefix', r.id || '/' || s.id)
      || case when s.status = 'missed' then '{}'::jsonb
              when s.source_step_id is null then jsonb_build_object('prompt', c.original_prompt)
              else jsonb_build_object('image_path', src.image_path) end
      into v_task
      from public.steps s join public.chains c on c.id = s.chain_id
      left join public.steps src on src.id = s.source_step_id
      where s.artist_id = me.id and s.round = r.round;
  end if;

  return jsonb_build_object(
    'code', r.code, 'phase', r.phase, 'version', r.version, 'role', v_role,
    'server_now', clock_timestamp(), 'phase_deadline', r.phase_deadline,
    'advance_at', private.advance_at(r),
    'round', r.round, 'rounds', (r.settings->>'rounds')::int,
    'expected_players', (r.settings->>'expected_players')::int,
    'min_players', (r.settings->>'rounds')::int + 1,
    'me', case when me.id is not null
      then jsonb_build_object('id', me.id, 'nickname', me.nickname) end,
    'task', v_task,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
               'online', p.last_seen_at > now() - interval '15 seconds',
               'active', p.is_active,
               'done', case r.phase
                 when 'prompt' then exists (select 1 from public.chains c
                   where c.owner_id = p.id and c.original_prompt is not null)
                 when 'drawing' then exists (select 1 from public.steps s
                   where s.artist_id = p.id and s.round = r.round and s.status <> 'pending')
                 else false end) order by p.joined_at)
      from public.players p where p.room_id = r.id), '[]'::jsonb)
  );
end $$;

-- ───────────── 權限 ─────────────
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;   -- 只為了下面兩個 Storage 規則用的函式
grant execute on function private.can_upload_drawing(text), private.can_view_drawing(text) to authenticated;

revoke execute on function
  public.submit_prompt(text, text), public.submit_drawing(text, uuid, text),
  public.extend_time(text, int), public.end_now(text, int),
  public.set_player_active(text, uuid, boolean) from public, anon;
grant execute on function
  public.submit_prompt(text, text), public.submit_drawing(text, uuid, text),
  public.extend_time(text, int), public.end_now(text, int),
  public.set_player_active(text, uuid, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
select '完成，出題與畫圖接龍已建立' as result;
