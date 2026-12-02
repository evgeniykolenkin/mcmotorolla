-- Реакции на комментарии: 👍 ❤️ 🤡 💩 🔥 🤣 🫡 😐
-- Выполнить в Supabase → SQL Editor → Run. Скрипт идемпотентен — можно
-- запускать повторно.
--
-- Модель доступа:
--   * читать реакции может любой — но только у видимых комментариев (та же
--     логика, что в comments_public_read);
--   * писать напрямую нельзя: прямые insert/delete выключены грантами, потому
--     что RLS не умеет сверять guest_id с клиентом, а delete using(true)
--     позволил бы удалять чужие реакции;
--   * переключение идёт через security definer RPC: он сам проверяет
--     видимость комментария и держит ключ (comment_id, guest_id, emoji);
--   * guest_id подменяем — это та же анонимная модель, что у комментариев.

begin;

-- ---------------------------------------------------------------------------
-- Таблица
-- ---------------------------------------------------------------------------
create table if not exists public.comment_reactions (
  comment_id uuid not null references public.comments (id) on delete cascade,
  guest_id   uuid not null,
  emoji      text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, guest_id, emoji),
  constraint comment_reactions_emoji_check
    check (emoji in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '🫡', '😐'))
);

comment on table public.comment_reactions is
  'Реакции гостей на комментарии: один гость — один эмодзи — один раз на комментарий';
comment on column public.comment_reactions.guest_id is
  'Случайный id браузера: тот же анонимный ключ, что и у комментариев';

-- Индекс не нужен отдельно: PK (comment_id, guest_id, emoji) уже начинается
-- с comment_id, и выборка по комментарию идёт по нему.

-- ---------------------------------------------------------------------------
-- Видимость комментария
-- ---------------------------------------------------------------------------
-- Повторяет условие comments_public_read, чтобы реакции не утекали к
-- неопубликованным материалам. security definer — чтобы проверка работала
-- и из RPC, и из RLS-политики при колоночных грантах.
create or replace function public.comment_is_visible(target_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.comments c
     where c.id = target_comment_id
       and (
         (
           c.game_id is not null
           and exists (
             select 1
               from public.games g
              where g.id = c.game_id
                and (g.published or g.owner_id = auth.uid())
           )
         )
         or (
           c.movie_id is not null
           and exists (
             select 1
               from public.movies m
              where m.id = c.movie_id
                and (m.published or m.owner_id = auth.uid())
           )
         )
       )
  );
$$;

-- ---------------------------------------------------------------------------
-- Чтение: агрегат по пачке комментариев за один вызов
-- ---------------------------------------------------------------------------
drop function if exists public.list_comment_reactions(uuid[], uuid);
create function public.list_comment_reactions(
  p_comment_ids uuid[],
  p_guest_id uuid default null
)
returns table (comment_id uuid, emoji text, total integer, reacted boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.comment_id,
         r.emoji,
         count(*)::integer as total,
         coalesce(bool_or(r.guest_id = p_guest_id), false) as reacted
    from public.comment_reactions r
   where r.comment_id = any (coalesce(p_comment_ids, array[]::uuid[]))
     and public.comment_is_visible(r.comment_id)
   group by r.comment_id, r.emoji
   order by r.comment_id, count(*) desc, r.emoji;
$$;

-- ---------------------------------------------------------------------------
-- Переключение: поставить или снять свою реакцию
-- ---------------------------------------------------------------------------
drop function if exists public.toggle_comment_reaction(uuid, uuid, text);
create function public.toggle_comment_reaction(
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
  v_exists boolean;
begin
  if p_guest_id is null then
    raise exception 'Не указан гость' using errcode = '22023';
  end if;

  if not public.comment_is_visible(p_comment_id) then
    raise exception 'Комментарий не найден' using errcode = '22023';
  end if;

  if v_emoji not in ('👍', '❤️', '🤡', '💩', '🔥', '🤣', '🫡', '😐') then
    raise exception 'Неизвестная реакция' using errcode = '22023';
  end if;

  select exists (
    select 1
      from public.comment_reactions r
     where r.comment_id = p_comment_id
       and r.guest_id = p_guest_id
       and r.emoji = v_emoji
  )
  into v_exists;

  if v_exists then
    delete from public.comment_reactions r
     where r.comment_id = p_comment_id
       and r.guest_id = p_guest_id
       and r.emoji = v_emoji;
  else
    insert into public.comment_reactions (comment_id, guest_id, emoji)
    values (p_comment_id, p_guest_id, v_emoji)
    on conflict do nothing;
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

-- ---------------------------------------------------------------------------
-- RLS и гранты
-- ---------------------------------------------------------------------------
alter table public.comment_reactions enable row level security;

drop policy if exists "comment_reactions_public_read" on public.comment_reactions;
create policy "comment_reactions_public_read"
  on public.comment_reactions
  for select
  to anon, authenticated
  using (public.comment_is_visible(comment_reactions.comment_id));

-- Прямая запись запрещена: только через RPC выше.
revoke all on public.comment_reactions from anon, authenticated;
grant select on public.comment_reactions to anon, authenticated;

revoke all on function public.comment_is_visible(uuid) from public;
grant execute on function public.comment_is_visible(uuid) to anon, authenticated;
grant execute on function public.list_comment_reactions(uuid[], uuid) to anon, authenticated;
grant execute on function public.toggle_comment_reaction(uuid, uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- Проверка после запуска:
-- select comment_id, emoji, count(*)
--   from public.comment_reactions group by 1, 2 order by 3 desc limit 20;

