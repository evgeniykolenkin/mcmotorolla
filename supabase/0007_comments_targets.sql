-- Комментарии к играм и фильмам.
-- Выполнить в Supabase → SQL Editor → Run ДО деплоя кода, который комментирует фильмы.
-- Скрипт идемпотентен — можно запускать повторно.
--
-- Вариант A: одна таблица comments, две nullable-ссылки game_id/movie_id
-- и жёсткая проверка «ровно одна цель». Старые комментарии к играм не меняются,
-- старый клиент продолжает писать game_id и видит свои строки.

begin;

alter table public.comments
  add column if not exists movie_id uuid references public.movies (id) on delete cascade;

alter table public.comments
  alter column game_id drop not null;

comment on column public.comments.game_id is
  'Игра, к которой оставлен комментарий; null для комментариев к фильмам';
comment on column public.comments.movie_id is
  'Фильм, к которому оставлен комментарий; null для комментариев к играм';

-- Ровно одна цель: либо игра, либо фильм. not valid + validate не блокирует
-- таблицу на время проверки и сразу отлавливает битые старые строки.
alter table public.comments drop constraint if exists comments_one_target;
alter table public.comments add constraint comments_one_target
  check (num_nonnulls(game_id, movie_id) = 1) not valid;
alter table public.comments validate constraint comments_one_target;

create index if not exists comments_movie_id_created_at_idx
  on public.comments (movie_id, created_at desc);
create index if not exists comments_movie_top_level_idx
  on public.comments (movie_id, created_at desc)
  where parent_id is null;

-- ---------------------------------------------------------------------------
-- Подготовка комментария: нормализация, проверки, лимит частоты
-- ---------------------------------------------------------------------------
create or replace function public.prepare_comment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  parent_game_id uuid;
  parent_movie_id uuid;
  parent_parent_id uuid;
  recent_count integer;
  hour_count integer;
begin
  new.body := btrim(coalesce(new.body, ''));
  new.author_name := regexp_replace(
    btrim(coalesce(new.author_name, '')),
    '[[:cntrl:]]',
    '',
    'g'
  );
  new.guest_id := coalesce(new.guest_id, gen_random_uuid());
  new.created_at := now();
  new.updated_at := now();

  if num_nonnulls(new.game_id, new.movie_id) <> 1 then
    raise exception 'Комментарий должен относиться ровно к одной игре или фильму'
      using errcode = '22023';
  end if;

  if char_length(new.body) = 0 then
    raise exception 'Введите комментарий' using errcode = '22023';
  end if;

  if char_length(new.body) > 500 then
    raise exception 'Комментарий не длиннее 500 символов' using errcode = '22023';
  end if;

  if char_length(new.author_name) > 40 then
    raise exception 'Ник не длиннее 40 символов' using errcode = '22023';
  end if;

  if new.author_name = '' then
    new.author_name := 'Аноним #' || upper(substr(replace(new.guest_id::text, '-', ''), 1, 4));
  end if;

  if new.parent_id is not null then
    select c.game_id, c.movie_id, c.parent_id
      into parent_game_id, parent_movie_id, parent_parent_id
      from public.comments c
     where c.id = new.parent_id;

    if parent_game_id is null and parent_movie_id is null then
      raise exception 'Родительский комментарий не найден' using errcode = '23503';
    end if;

    if parent_game_id is distinct from new.game_id
       or parent_movie_id is distinct from new.movie_id then
      raise exception 'Ответ должен быть к комментарию этого же материала'
        using errcode = '22023';
    end if;

    if parent_parent_id is not null then
      raise exception 'Ответы на ответы пока недоступны' using errcode = '22023';
    end if;
  end if;

  -- Владелец может отвечать без ограничений; для гостя — простой тормоз от
  -- случайных двойных отправок и мелкого флуда. guest_id можно подменить,
  -- поэтому это не защита от целенаправленного бота.
  if auth.uid() is null then
    select count(*)
      into recent_count
      from public.comments c
     where c.guest_id = new.guest_id
       and c.created_at > now() - interval '15 seconds';

    if recent_count >= 1 then
      raise exception 'Слишком часто: подождите 15 секунд' using errcode = 'P0001';
    end if;

    select count(*)
      into hour_count
      from public.comments c
     where c.guest_id = new.guest_id
       and c.created_at > now() - interval '1 hour';

    if hour_count >= 10 then
      raise exception 'Слишком много комментариев: попробуйте позже' using errcode = 'P0001';
    end if;

    if exists (
      select 1
        from public.comments c
       where c.guest_id = new.guest_id
         and c.body = new.body
         and c.created_at > now() - interval '10 minutes'
    ) then
      raise exception 'Такой комментарий уже отправлен' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists comments_prepare on public.comments;
create trigger comments_prepare
  before insert on public.comments
  for each row
  execute function public.prepare_comment();


-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.comments enable row level security;

drop policy if exists "comments_public_read" on public.comments;
create policy "comments_public_read"
  on public.comments
  for select
  to anon, authenticated
  using (
    (
      comments.game_id is not null
      and exists (
        select 1
          from public.games g
         where g.id = comments.game_id
           and (g.published or g.owner_id = auth.uid())
      )
    )
    or (
      comments.movie_id is not null
      and exists (
        select 1
          from public.movies m
         where m.id = comments.movie_id
           and (m.published or m.owner_id = auth.uid())
      )
    )
  );

drop policy if exists "comments_guest_insert" on public.comments;
create policy "comments_guest_insert"
  on public.comments
  for insert
  to anon, authenticated
  with check (
    (
      (
        comments.game_id is not null
        and exists (
          select 1
            from public.games g
           where g.id = comments.game_id
             and g.published
        )
      )
      or (
        comments.movie_id is not null
        and exists (
          select 1
            from public.movies m
           where m.id = comments.movie_id
             and m.published
        )
      )
    )
    and char_length(btrim(body)) between 1 and 500
    and char_length(btrim(author_name)) <= 40
  );

drop policy if exists "comments_owner_delete" on public.comments;
create policy "comments_owner_delete"
  on public.comments
  for delete
  to authenticated
  using (
    (
      comments.game_id is not null
      and exists (
        select 1
          from public.games g
         where g.id = comments.game_id
           and g.owner_id = auth.uid()
      )
    )
    or (
      comments.movie_id is not null
      and exists (
        select 1
          from public.movies m
         where m.id = comments.movie_id
           and m.owner_id = auth.uid()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Гранты
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.comments to anon, authenticated;
grant insert (game_id, movie_id, parent_id, author_name, body, guest_id)
  on public.comments to anon, authenticated;
grant delete on public.comments to authenticated;

notify pgrst, 'reload schema';

commit;

-- Проверка после запуска:
-- select id, game_id, movie_id, parent_id, author_name,
--        char_length(body) as len
--   from public.comments order by created_at desc limit 20;

