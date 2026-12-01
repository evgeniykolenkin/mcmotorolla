-- ---------------------------------------------------------------------------
-- Индекс под «свежие сверху» для лент комментариев.
--
-- Необязательная миграция: без неё приложение работает как раньше, просто база
-- на каждый такой запрос читает всю таблицу и сортирует её целиком.
-- Существующие индексы начинаются с game_id / movie_id / parent_id / guest_id,
-- поэтому глобальный порядок по времени они не дают.
--
-- Индекс нужен трём запросам в src/services/supabaseCommentsRepo.js:
--   * latestCreatedAt() — «есть ли новое», order by created_at desc limit 1;
--   * listRecent()      — колокольчик, order by created_at desc limit 40;
--   * listFeedPage()    — список админки, order by created_at desc + range.
--
-- Скрипт идемпотентен — можно запускать повторно.
-- ---------------------------------------------------------------------------

create index if not exists comments_created_at_idx
  on public.comments (created_at desc);

-- Проверка: в плане должен появиться Index Scan вместо Seq Scan + Sort.
-- explain (analyze, buffers)
-- select created_at from public.comments order by created_at desc limit 1;
