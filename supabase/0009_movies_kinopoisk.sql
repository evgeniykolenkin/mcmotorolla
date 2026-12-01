-- ---------------------------------------------------------------------------
-- Ссылка «Кинопоиск» на странице фильма.
--
-- kinopoisk_id необязателен: если он заполнен, кнопка рядом с названием ведёт
-- на точную страницу /film/<id>/, а если пуст — на поиск Кинопоиска по
-- названию и году. В админке можно вставить как сам ID, так и ссылку вида
-- https://www.kinopoisk.ru/film/435/ — id из неё извлекается автоматически.
--
-- Без этой миграции приложение работает: колонка лежит в optionalColumns,
-- поэтому поле в форме просто не сохранится (остальные данные сохранятся).
-- Скрипт идемпотентен — можно запускать повторно.
-- ---------------------------------------------------------------------------

alter table public.movies
  add column if not exists kinopoisk_id integer
    check (kinopoisk_id is null or kinopoisk_id > 0);

comment on column public.movies.kinopoisk_id is
  'Kinopoisk film id — точная ссылка /film/<id>/ на странице фильма; null — поиск по названию';

-- Проверка после запуска:
-- select slug, title, release_year, kinopoisk_id from public.movies
--   order by created_at desc;
