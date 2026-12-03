-- Реакции: расширяем набор пятью эмодзи — 👏 🙈 🙃 💯 ✍️.
-- Выполнить в Supabase → SQL Editor → Run после 0012 (0013 про аватарки
-- сюда не пересекается, порядок между ними любой). Скрипт идемпотентен:
-- повторный запуск ничего не меняет.
--
-- Что меняется относительно 0012:
--   * CHECK на comment_reactions.emoji принимает новые эмодзи;
--   * toggle_comment_reaction валидирует тот же расширенный список;
--   * правила прежние: один гость — одна реакция на комментарий, повторный
--     клик по своей снимает её, клик по чужой заменяет.

begin;

-- ---------------------------------------------------------------------------
-- 1. Новый набор эмодзи в таблице
-- ---------------------------------------------------------------------------
alter table public.comment_reactions
  drop constraint if exists comment_reactions_emoji_check;
alter table public.comment_reactions
  add constraint comment_reactions_emoji_check
  check (emoji in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '😐', '👏', '🙈', '🙃', '💯', '✍️'));

-- ---------------------------------------------------------------------------
-- 2. Та же функция, что в 0012, но с расширенным списком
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

  if v_emoji not in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '😐', '👏', '🙈', '🙃', '💯', '✍️') then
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

-- Проверка после запуска: ограничение принимает все двенадцать эмодзи.
-- select pg_get_constraintdef(oid)
--   from pg_constraint
--  where conrelid = 'public.comment_reactions'::regclass
--    and conname = 'comment_reactions_emoji_check';
