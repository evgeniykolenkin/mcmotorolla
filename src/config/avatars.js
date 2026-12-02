/**
 * Набор аватарок для гостевых комментариев.
 *
 * Картинки — статика `public/avatars/<id>.webp`: 112×112, WebP, ~6 КБ каждая.
 * 112px с запасом хватает на кружок 38px даже в тройной плотности
 * (38 × 3 = 114 — разница в 2px не видна), поэтому других размеров в проекте
 * нет: srcset для аватарки такого размера только добавляет лишние запросы.
 *
 * `id` приходит только из этого списка. Значение из БД никогда не попадает
 * в `src` напрямую — иначе в аватарку можно было бы подставить внешний адрес.
 * Неизвестный id (старые данные, подмена запроса) даёт пустой src, и
 * комментарий показывает инициалы/иконку гостя, как раньше.
 *
 * Формат id совпадает с CHECK comments_avatar_id_format из
 * supabase/0013_comment_avatars.sql: `^[a-z0-9][a-z0-9-]{0,23}$`.
 * Новая аватарка = файл в public/avatars + строка здесь; миграция не нужна.
 */
const AVATARS = [
  { id: 'angry', label: 'Злой' },
  { id: 'beer', label: 'С пивом' },
  { id: 'bush', label: 'В кустах' },
  { id: 'clown', label: 'Клоун' },
  { id: 'cross-brown', label: 'С крестом' },
  { id: 'cry-puddle', label: 'Рыдает' },
  { id: 'fun', label: 'Конфетти' },
  { id: 'glasses', label: 'В очках' },
  { id: 'hurt', label: 'Смущённый' },
  { id: 'laugh', label: 'Смеётся' },
  { id: 'lllser', label: 'Лузер' },
  { id: 'loading', label: 'Загрузка' },
  { id: 'peek', label: 'В бинокль' },
  { id: 'sheih', label: 'Шейх' },
  { id: 'thug-life', label: 'Гангста' },
  { id: 'toxic', label: 'Токсик' }
]

/** Для сетки выбора: id, подпись и готовый адрес картинки. */
export const COMMENT_AVATARS = AVATARS.map((avatar) => ({
  ...avatar,
  src: `/avatars/${avatar.id}.webp`
}))

const BY_ID = new Map(COMMENT_AVATARS.map((avatar) => [avatar.id, avatar]))

/** id из набора? Всё остальное считаем «без аватарки». */
export function isKnownAvatar(id) {
  return BY_ID.has(String(id ?? ''))
}

/** Адрес картинки по id или пустая строка — для фолбэка на инициалы. */
export function avatarSrc(id) {
  return BY_ID.get(String(id ?? ''))?.src ?? ''
}
