-- ---------------------------------------------------------------------------
-- Storage: разрешаем папку posters/ для афиш, скопированных из TMDB.
-- Афиши копируются в бакет при сохранении фильма (см. src/services/mediaRepo.js),
-- поэтому браузер грузит их с нашего домена, а не с image.tmdb.org.
-- Скрипт идемпотентен — можно запускать повторно.
-- ---------------------------------------------------------------------------

drop policy if exists "media_owner_insert" on storage.objects;
create policy "media_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] in ('avatar', 'hero', 'posters'));

drop policy if exists "media_owner_update" on storage.objects;
create policy "media_owner_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] in ('avatar', 'hero', 'posters'));

drop policy if exists "media_owner_delete" on storage.objects;
create policy "media_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] in ('avatar', 'hero', 'posters'));

-- Проверка после запуска:
-- select name, (storage.foldername(name))[1] as folder from storage.objects
--   where bucket_id = 'media' order by created_at desc limit 10;
