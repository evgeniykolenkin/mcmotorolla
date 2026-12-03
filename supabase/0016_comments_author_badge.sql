-- Бейдж «автор» у комментариев, написанных владельцем.
-- Выполнить в Supabase → SQL Editor → Run ДО деплоя кода с бейджем.
-- Скрипт идемпотентен — можно запускать повторно.
--
-- Зачем: гости пишут без регистрации и могут выбрать любой ник, поэтому по
-- имени отличить владельца от гостя нельзя. Признак ставит триггер на сервере
-- по JWT: auth.uid() совпадает с owner_id материала. Клиент не может прислать
-- is_owner — колонки нет в колоночном гранте insert, а триггер перезаписывает
-- значение всегда.
--
-- Старые комментарии остаются с false: восстановить авторство задним числом
-- нельзя — в строках нет ни auth.uid(), ни надёжного признака.

begin;

-- ---------------------------------------------------------------------------
-- Колонка
-- ---------------------------------------------------------------------------
alter table public.comments
  add column if not exists is_owner boolean not null default false;

comment on column public.comments.is_owner is
  'Комментарий написан владельцем материала: ставится триггером по auth.uid(), клиенту не доверяется';

create index if not exists comments_is_owner_idx
  on public.comments (is_owner)
  where is_owner;

-- ---------------------------------------------------------------------------
-- Подготовка комментария: нормализация, проверки, лимит частоты, бейдж автора
-- ---------------------------------------------------------------------------
-- Тело повторяет версию из 0007_comments_targets.sql; добавлен только блок
-- is_owner. security definer нужен, чтобы триггер мог проверить родителя и
-- посчитать частоту даже при колоночных грантах и RLS. Динамического SQL
-- здесь нет, search_path зафиксирован.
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

  -- Бейдж «автор». true только у владельца того материала, к которому
  -- оставлен комментарий: анонимная сессия и любой залогиненный не-владелец
  -- получают false независимо от того, что пришло в запросе.
  new.is_owner := auth.uid() is not null
    and (
      exists (
        select 1
          from public.games g
         where g.id = new.game_id
           and g.owner_id = auth.uid()
      )
      or exists (
        select 1
          from public.movies m
         where m.id = new.movie_id
           and m.owner_id = auth.uid()
      )
    );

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
-- Гранты
-- ---------------------------------------------------------------------------
-- Список колонок переиздаём тем же, что в 0013: is_owner в нём нет намеренно.
-- Без права на колонку гость не может прислать true, значение ставит триггер.
grant insert (game_id, movie_id, parent_id, author_name, body, guest_id, avatar_id)
  on public.comments to anon, authenticated;

-- PostgREST кэширует схему — после новой колонки сообщаем ему перечитать её.
notify pgrst, 'reload schema';

commit;

-- Проверка после запуска:
--   select is_owner, count(*) from public.comments group by 1 order by 2 desc;
-- Ожидаемо: строка false для старых комментариев; новые, отправленные под
-- залогиненной сессией владельца, — true.

