-- Аватарки гостевых комментариев: предустановленный набор, без загрузок.
-- Выполнить в Supabase → SQL Editor → Run ДО деплоя кода, который их
-- использует. Скрипт идемпотентен — можно запускать повторно.
--
-- Что меняется:
--   * в comments появляется текстовый avatar_id — id картинки из
--     src/config/avatars.js; пустая строка = «без аватарки» (инициалы/иконка);
--   * сам файл живёт в статике сайта (public/avatars), Supabase Storage не
--     задействован: база хранит только id;
--   * в CHECK — формат, а не список значений. Новая аватарка добавляется
--     файлом и строкой в конфиге, без новой миграции;
--   * грант insert колоночный, поэтому новую колонку обязательно перечислить
--     в нём — иначе вставка упадёт с permission denied.
--
-- Правила комментариев (лимиты, RLS, лимит частоты) не меняются: avatar_id
-- ни на что не влияет, кроме внешнего вида.

begin;

-- ---------------------------------------------------------------------------
-- Колонка
-- ---------------------------------------------------------------------------
alter table public.comments
  add column if not exists avatar_id text not null default '';

comment on column public.comments.avatar_id is
  'id предустановленной аватарки из src/config/avatars.js; пусто — инициалы/иконка гостя';

-- Формат id: латиница в нижнем регистре, цифры и дефис, до 24 символов —
-- ровно те же имена, что у файлов public/avatars/<id>.webp.
alter table public.comments drop constraint if exists comments_avatar_id_format;
alter table public.comments add constraint comments_avatar_id_format
  check (avatar_id = '' or avatar_id ~ '^[a-z0-9][a-z0-9-]{0,23}$');

-- ---------------------------------------------------------------------------
-- Гранты
-- ---------------------------------------------------------------------------
-- Перечисление колонок заменяет прежний грант из 0007 (там не было avatar_id).
grant insert (game_id, movie_id, parent_id, author_name, body, guest_id, avatar_id)
  on public.comments to anon, authenticated;

-- PostgREST кэширует схему — после новой колонки сообщаем ему перечитать её.
notify pgrst, 'reload schema';

commit;

-- Проверка после запуска:
--   select avatar_id, count(*) from public.comments group by 1 order by 2 desc;
-- Ожидаемо: одна строка '' для старых комментариев; новые — с id аватарок.
