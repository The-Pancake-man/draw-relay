-- 畫圖接龍走鐘猜題：多四個角色（貓咪、小怪、麋鹿、雪人）
-- 用法：先執行過 0001～0006，再把這份整份貼到 SQL Editor，按一次 Run。
begin;

alter table public.players drop constraint if exists players_avatar_check;
alter table public.players add constraint players_avatar_check
  check (avatar ~ '^(clock|crayon|gift|mouse|rabbit|dog|cat|monster|reindeer|snowman)-[0-5]$');

create or replace function public.set_avatar(p_code text, p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  r := private.lock_room(p_code);
  if r.phase <> 'lobby' then raise exception '遊戲開始後不能換角色'; end if;
  if p_avatar is null or p_avatar !~
    '^(clock|crayon|gift|mouse|rabbit|dog|cat|monster|reindeer|snowman)-[0-5]$' then
    raise exception '沒有這個角色';
  end if;
  update public.players set avatar = p_avatar where room_id = r.id and user_id = auth.uid();
  if not found then raise exception '你不在這個房間裡'; end if;
end $$;

commit;

notify pgrst, 'reload schema';
select '完成，新角色已加入' as result;
