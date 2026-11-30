-- Фильмы: отдельная таблица для второго каталога.
-- Выполнить в Supabase → SQL Editor → Run ДО деплоя кода с разделом «Фильмы».
-- Скрипт идемпотентен — можно запускать повторно.
--
-- Общая модель приложения совпадает с играми:
--   category = director, duration = runtime_minutes, finishedAt = watched_at,
--   externalId = tmdb_id.

begin;

create table if not exists public.movies (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique,
  title           text not null,
  cover_url       text,
  director        text not null default '',
  genre           text not null default '',
  rating          smallint not null check (rating between 1 and 10),
  runtime_minutes integer check (runtime_minutes is null or runtime_minutes > 0),
  watched_at      date,
  verdict         text not null default '',
  review          text not null default '',
  status          text not null default 'completed',
  published       boolean not null default true,
  release_year    smallint check (release_year is null or release_year between 1888 and 2100),
  tmdb_id         integer check (tmdb_id is null or tmdb_id > 0),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.movies is
  'Просмотренные фильмы: оценка 1–10, режиссёр, длительность, вердикт и отзыв';
comment on column public.movies.watched_at is
  'Дата просмотра; null — дата неизвестна (в интерфейсе «Не помню»)';
comment on column public.movies.runtime_minutes is
  'Длительность фильма в минутах — подставляется из TMDB, можно поправить вручную';
comment on column public.movies.tmdb_id is
  'TMDB id — для повторного автозаполнения карточки и ссылки на TMDB';

create index if not exists movies_watched_at_idx on public.movies (watched_at desc);
create index if not exists movies_published_idx on public.movies (published);
create index if not exists movies_owner_id_idx on public.movies (owner_id);
create index if not exists movies_tmdb_id_idx on public.movies (tmdb_id);

-- set_updated_at() уже создана в 0001_games.sql.
drop trigger if exists movies_set_updated_at on public.movies;
create trigger movies_set_updated_at
  before update on public.movies
  for each row
  execute function public.set_updated_at();

alter table public.movies enable row level security;

drop policy if exists "movies_public_read" on public.movies;
create policy "movies_public_read"
  on public.movies
  for select
  to anon, authenticated
  using (published or owner_id = auth.uid());

drop policy if exists "movies_owner_insert" on public.movies;
create policy "movies_owner_insert"
  on public.movies
  for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "movies_owner_update" on public.movies;
create policy "movies_owner_update"
  on public.movies
  for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "movies_owner_delete" on public.movies;
create policy "movies_owner_delete"
  on public.movies
  for delete
  to authenticated
  using (owner_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select on public.movies to anon, authenticated;
grant insert, update, delete on public.movies to authenticated;

notify pgrst, 'reload schema';

commit;

-- Проверка после запуска:
-- select slug, title, director, runtime_minutes, watched_at, tmdb_id
--   from public.movies order by watched_at desc nulls last;
