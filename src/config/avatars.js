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

/**
 * Особое значение выбора: гость осознанно оставил иконку/инициалы вместо
 * картинки. Это не id из набора — в БД уходит пустой строкой, как раньше
 * «без аватарки», а здесь значение живёт только в localStorage.
 */
export const AVATAR_NONE = 'none'

/** id из набора? Всё остальное считаем «без аватарки». */
export function isKnownAvatar(id) {
  return BY_ID.has(String(id ?? ''))
}

/**
 * Допустимое значение выбора аватарки: '' (гость ещё не выбирал — показываем
 * дефолт по guestId), AVATAR_NONE (иконка/инициалы) или id из набора.
 * Всё прочее (старые данные, ручная правка) сбрасываем.
 */
export function isAvatarChoice(value) {
  const id = String(value ?? '')
  return id === '' || id === AVATAR_NONE || isKnownAvatar(id)
}

/**
 * Аватарка по умолчанию для гостя: одна и та же для его браузера в форме и в
 * его комментариях/ответах, чтобы лента не была однообразной, а «пустого»
 * состояния, которое выглядит как «нужно загрузить свою», не было.
 *
 * FNV-1a: дешёвый стабильный хеш, 16 вариантов распределяются ровно, а не по
 * первым символам UUID (у randomUUID они у всех разные, но лучше не полагаться
 * на это). Пустой guestId даёт первую аватарку набора.
 */
export function defaultAvatarId(guestId) {
  const text = String(guestId ?? '')
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return COMMENT_AVATARS[(hash >>> 0) % COMMENT_AVATARS.length]?.id ?? ''
}

/** Адрес картинки по id или пустая строка — для фолбэка на инициалы. */
export function avatarSrc(id) {
  return BY_ID.get(String(id ?? ''))?.src ?? ''
}
