-- Реакции: один гость — одна реакция на комментарий, 🫡 убираем из набора.
-- Выполнить в Supabase → SQL Editor → Run после 0011. Скрипт идемпотентен:
-- повторный запуск ничего не меняет.
--
-- Что меняется относительно 0011:
--   * из набора убрана 🫡 (на старых ОС она рисовалась «тофу»);
--   * ключ (comment_id, guest_id, emoji) заменён на (comment_id, guest_id) —
--     один гость больше не может поставить две реакции на один комментарий;
--   * toggle_comment_reaction теперь не добавляет вторую, а заменяет прежнюю
--     (повторный клик по своей — снимает).

begin;

-- ---------------------------------------------------------------------------
-- 1. Чистим данные под новый набор и новый ключ
-- ---------------------------------------------------------------------------
delete from public.comment_reactions
 where emoji not in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '😐');

-- Старое правило разрешало несколько реакций одному гостю: оставляем самую
-- свежую, иначе новый primary key не создастся.
delete from public.comment_reactions older
 using public.comment_reactions newer
 where older.comment_id = newer.comment_id
   and older.guest_id = newer.guest_id
   and (older.created_at, older.emoji) < (newer.created_at, newer.emoji);

-- ---------------------------------------------------------------------------
-- 2. Один гость — одна реакция на комментарий
-- ---------------------------------------------------------------------------
do $$
declare
  v_name text;
  v_def text;
begin
  select conname, pg_get_constraintdef(oid)
    into v_name, v_def
    from pg_constraint
   where conrelid = 'public.comment_reactions'::regclass
     and contype = 'p';

  if v_def is distinct from 'PRIMARY KEY (comment_id, guest_id)' then
    if v_name is not null then
      execute format('alter table public.comment_reactions drop constraint %I', v_name);
    end if;
    alter table public.comment_reactions
      add constraint comment_reactions_pkey primary key (comment_id, guest_id);
  end if;
end;
$$;

alter table public.comment_reactions
  drop constraint if exists comment_reactions_emoji_check;
alter table public.comment_reactions
  add constraint comment_reactions_emoji_check
  check (emoji in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '😐'));

comment on table public.comment_reactions is
  'Реакции гостей на комментарии: один гость — одна реакция на комментарий';

-- ---------------------------------------------------------------------------
-- 3. Переключение: поставить, заменить или снять свою реакцию
-- ---------------------------------------------------------------------------
create or replace function public.toggle_comment_reaction(
  p_comment_id uuid,
  p_guest_id uuid,
  p_emoji text
)
returns table (emoji text, total integer, reacted boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emoji text := btrim(coalesce(p_emoji, ''));
  v_current text;
begin
  if p_guest_id is null then
    raise exception 'Не указан гость' using errcode = '22023';
  end if;

  if not public.comment_is_visible(p_comment_id) then
    raise exception 'Комментарий не найден' using errcode = '22023';
  end if;

  if v_emoji not in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '😐') then
    raise exception 'Неизвестная реакция' using errcode = '22023';
  end if;

  select r.emoji
    into v_current
    from public.comment_reactions r
   where r.comment_id = p_comment_id
     and r.guest_id = p_guest_id;

  if v_current is null then
    insert into public.comment_reactions (comment_id, guest_id, emoji)
    values (p_comment_id, p_guest_id, v_emoji)
    on conflict (comment_id, guest_id) do update
      set emoji = excluded.emoji,
          created_at = now();
  elsif v_current = v_emoji then
    delete from public.comment_reactions r
     where r.comment_id = p_comment_id
       and r.guest_id = p_guest_id;
  else
    -- Замена: прежняя реакция гостя уходит, новая встаёт на её место.
    update public.comment_reactions r
       set emoji = v_emoji,
           created_at = now()
     where r.comment_id = p_comment_id
       and r.guest_id = p_guest_id;
  end if;

  -- Возвращаем полный набор реакций комментария: клиенту не нужно гадать,
  -- что стало с остальными чипами.
  return query
    select r.emoji,
           count(*)::integer as total,
           coalesce(bool_or(r.guest_id = p_guest_id), false) as reacted
      from public.comment_reactions r
     where r.comment_id = p_comment_id
     group by r.emoji
     order by count(*) desc, r.emoji;
end;
$$;

grant execute on function public.toggle_comment_reaction(uuid, uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- Проверка после запуска (должно быть ноль строк на каждого гостя):
-- select comment_id, guest_id, count(*)
--   from public.comment_reactions group by 1, 2 having count(*) > 1;
