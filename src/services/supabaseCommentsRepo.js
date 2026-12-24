import { COMMENT_AUTHOR_MAX, COMMENT_BODY_MAX } from '../config/comments'
import { isKnownAvatar } from '../config/avatars'
import { supabase } from './supabaseClient'
import { countTextLength } from '../utils/text'

const TABLE = 'comments'
const TARGET_COLUMNS = {
  game: 'game_id',
  movie: 'movie_id'
}

// guest_id намеренно не запрашиваем: он нужен только базе для подписи и лимитов.
// is_owner ставит триггер в БД по JWT владельца: по имени автора отличить
// админа от гостя нельзя, гость может выбрать тот же ник.
// Для игр используем набор колонок без movie_id: код продолжает работать,
// даже если 0007_comments_targets.sql ещё не применена.
const GAME_COMMENT_COLUMNS =
  'id, game_id, parent_id, author_name, avatar_id, is_owner, body, created_at, updated_at'
const MOVIE_COMMENT_COLUMNS =
  'id, game_id, movie_id, parent_id, author_name, avatar_id, is_owner, body, created_at, updated_at'

function commentColumns(targetType) {
  return targetType === 'movie' ? MOVIE_COMMENT_COLUMNS : GAME_COMMENT_COLUMNS
}

function toText(value) {
  return value === null || value === undefined ? '' : String(value).trim()
}

function targetColumn(targetType) {
  return TARGET_COLUMNS[targetType] ?? TARGET_COLUMNS.game
}

/**
 * В БД уходит только id из предустановленного набора. Всё остальное (старое
 * значение, подмена запроса) превращается в пустую строку — «без аватарки»,
 * фронт в этом случае рисует инициалы/иконку гостя.
 */
function toAvatarId(value) {
  const id = String(value ?? '').trim().toLowerCase()
  return isKnownAvatar(id) ? id : ''
}

/** snake_case из БД → camelCase приложения. */
function rowToComment(row) {
  const targetType = row.movie_id ? 'movie' : 'game'

  return {
    id: row.id,
    targetType,
    targetId: targetType === 'movie' ? row.movie_id : row.game_id,
    gameId: row.game_id,
    movieId: row.movie_id,
    parentId: row.parent_id,
    authorName: row.author_name,
    avatarId: row.avatar_id ?? '',
    isOwner: row.is_owner === true,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    replies: []
  }
}

function toError(error) {
  const message = String(error?.message ?? '')

  if (/relation .*comments.* does not exist|Could not find the table .*comments/i.test(message)) {
    return new Error(
      'В базе данных не выполнена миграция комментариев — запустите supabase/0004_comments.sql'
    )
  }
  // Проверяем до общей «column ... does not exist»: без колонки avatar_id
  // подсказка должна вести в 0013, а не в 0004.
  if (/avatar_id/i.test(message) && /(does not exist|schema cache|unknown)/i.test(message)) {
    return new Error(
      'В базе данных не выполнена миграция аватарок — запустите supabase/0013_comment_avatars.sql'
    )
  }
  if (/comments_avatar_id_format/i.test(message)) {
    return new Error('Неизвестная аватарка — выберите из набора')
  }
  // is_owner тоже проверяем до общего «column ... does not exist».
  if (/is_owner/i.test(message) && /(does not exist|schema cache|unknown)/i.test(message)) {
    return new Error(
      'В базе данных не выполнена миграция бейджа автора — запустите supabase/0016_comments_author_badge.sql'
    )
  }
  if (/movie_id/i.test(message)) {
    return new Error(
      'В базе данных не выполнена миграция комментариев для фильмов — запустите supabase/0007_comments_targets.sql'
    )
  }
  if (/column .* does not exist/i.test(message)) {
    return new Error(
      'В базе данных не выполнена миграция комментариев — запустите supabase/0004_comments.sql'
    )
  }
  if (/permission denied for table comments|permission denied for relation comments/i.test(message)) {
    return new Error(
      'Нет доступа к комментариям: выполните supabase/0004_comments.sql, ' +
        'supabase/0013_comment_avatars.sql и проверьте гранты'
    )
  }
  if (/row-level security/i.test(message)) {
    return new Error('Комментарии можно оставлять только к опубликованным материалам')
  }
  if (/Введите комментарий|Комментарий не длиннее 500/i.test(message)) {
    return new Error(message)
  }
  if (/Ник не длиннее 40/i.test(message)) {
    return new Error(message)
  }
  if (/Слишком часто|Слишком много комментариев|Такой комментарий уже отправлен/i.test(message)) {
    return new Error(message)
  }
  if (/Родительский комментарий|Ответ должен быть|Ответы на ответы/i.test(message)) {
    return new Error(message)
  }
  if (/JWT|token is expired|session/i.test(message)) {
    return new Error('Сессия истекла — войдите заново')
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return new Error('Нет связи с базой данных — проверьте интернет')
  }

  return new Error(message || 'Ошибка базы данных')
}

function assertCommentInput({ body, authorName }) {
  const text = toText(body)
  const name = toText(authorName)

  if (!text) throw new Error('Введите комментарий')
  if (countTextLength(text) > COMMENT_BODY_MAX) {
    throw new Error(`Комментарий не длиннее ${COMMENT_BODY_MAX} символов`)
  }
  if (countTextLength(name) > COMMENT_AUTHOR_MAX) {
    throw new Error(`Ник не длиннее ${COMMENT_AUTHOR_MAX} символов`)
  }

  return { body: text, authorName: name }
}

/**
 * Первые `limit` верхнеуровневых комментариев + все ответы к ним.
 * targetType — game | movie, targetId — id игры или фильма.
 */
export async function listThreads(targetType, targetId, { limit = 20, offset = 0 } = {}) {
  if (!targetId) throw new Error('Не указан объект для комментария')

  const column = targetColumn(targetType)
  const columns = commentColumns(targetType)
  const { data, error, count } = await supabase
    .from(TABLE)
    .select(columns, { count: 'exact' })
    .eq(column, targetId)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) throw toError(error)

  const topLevel = (data ?? []).map(rowToComment)
  const repliesByParent = new Map()

  if (topLevel.length) {
    const { data: replyRows, error: replyError } = await supabase
      .from(TABLE)
      .select(columns)
      .in(
        'parent_id',
        topLevel.map((comment) => comment.id)
      )
      .order('created_at', { ascending: true })

    if (replyError) throw toError(replyError)

    for (const row of replyRows ?? []) {
      const reply = rowToComment(row)
      if (!repliesByParent.has(reply.parentId)) repliesByParent.set(reply.parentId, [])
      repliesByParent.get(reply.parentId).push(reply)
    }
  }

  return {
    threads: topLevel.map((comment) => ({
      ...comment,
      replies: repliesByParent.get(comment.id) ?? []
    })),
    topLevelTotal: count ?? topLevel.length
  }
}

/** Общее число комментариев объекта, включая ответы. */
export async function countByTarget(targetType, targetId) {
  // Обычный GET, а не HEAD: у HEAD-ошибки нет тела, и сообщение о
  // невыполненной миграции терялось бы, превращаясь в «Ошибка Supabase».
  const { count, error } = await supabase
    .from(TABLE)
    .select('id', { count: 'exact' })
    .eq(targetColumn(targetType), targetId)
    .limit(1)

  if (error) throw toError(error)
  return count ?? 0
}

// ---------------------------------------------------------------------------
// Лента для владельца: новые комментарии с названием и адресом материала
// ---------------------------------------------------------------------------
// Название и slug приходят вложенным select'ом по внешним ключам game_id и
// movie_id: PostgREST отдаёт их тем же запросом, отдельные lookup'ы не нужны.
// published тоже запрашиваем — уведомление о комментарии к снятому с публикации
// материалу вести некуда.
const FEED_COLUMNS =
  'id, game_id, movie_id, parent_id, author_name, avatar_id, body, created_at, guest_id,' +
  ' games(title, slug, published), movies(title, slug, published)'

function rowToFeedItem(row) {
  const targetType = row.movie_id ? 'movie' : 'game'
  const target = targetType === 'movie' ? row.movies : row.games

  return {
    id: row.id,
    targetType,
    targetId: targetType === 'movie' ? row.movie_id : row.game_id,
    targetTitle: toText(target?.title),
    targetSlug: toText(target?.slug),
    targetPublished: target?.published !== false,
    parentId: row.parent_id,
    authorName: row.author_name,
    avatarId: row.avatar_id ?? '',
    body: row.body,
    createdAt: row.created_at,
    guestId: row.guest_id
  }
}

/** Комментарии, созданные позже `since` (ISO-время), новые сверху. */
export async function listRecent({ since, limit = 20 } = {}) {
  let query = supabase
    .from(TABLE)
    .select(FEED_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (since) query = query.gt('created_at', since)

  const { data, error } = await query

  if (error) throw toError(error)
  return (data ?? []).map(rowToFeedItem)
}

/**
 * Время самого свежего комментария.
 * Нужно при первом запуске уведомлений: чтобы старые комментарии не всплыли
 * как новые, точка отсчёта ставится на последний существующий.
 */
export async function latestCreatedAt() {
  const { data, error } = await supabase
    .from(TABLE)
    .select('created_at')
    .order('created_at', { ascending: false })
    .limit(1)

  if (error) throw toError(error)
  return data?.[0]?.created_at ?? ''
}

// ---------------------------------------------------------------------------
// Список для панели админа: все комментарии, новые сверху
// ---------------------------------------------------------------------------

/**
 * PostgREST собирает `or` в строку вида `body.ilike.%q%,author_name.ilike.%q%`:
 * запятая и скобки внутри q ломают разбор, а `%` превращается в wildcard.
 * Для поиска по комментариям эти символы не нужны — вырезаем их, а не
 * экранируем: предсказуемее и без сюрпризов с кавычками.
 */
function sanitizeSearch(value) {
  return String(value ?? '')
    .replace(/[%(),"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
    .trim()
}

/**
 * Страница комментариев для админки.
 *
 * targetType: 'all' | 'game' | 'movie'. Разделение по типу — по movie_id:
 * он заполнен только у комментариев к фильмам.
 * search ищет по тексту и автору; пустой поиск не добавляет условий.
 */
export async function listFeedPage({
  limit = 25,
  offset = 0,
  targetType = 'all',
  search = ''
} = {}) {
  const query = String(search ?? '').trim()
  const pattern = sanitizeSearch(query)
  let request = supabase
    .from(TABLE)
    .select(FEED_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + Math.max(0, limit - 1))

  if (targetType === 'movie') request = request.not('movie_id', 'is', null)
  else if (targetType === 'game') request = request.is('movie_id', null)

  if (pattern) {
    request = request.or(`body.ilike.%${pattern}%,author_name.ilike.%${pattern}%`)
  }

  const { data, error, count } = await request

  if (error) throw toError(error)

  return {
    items: (data ?? []).map(rowToFeedItem),
    total: count ?? 0
  }
}

/** Сколько комментариев к играм и к фильмам — для счётчиков в админке. */
export async function countFeedByType() {
  const gamesRequest = supabase
    .from(TABLE)
    .select('id', { count: 'exact' })
    .is('movie_id', null)
    .limit(1)

  const moviesRequest = supabase
    .from(TABLE)
    .select('id', { count: 'exact' })
    .not('movie_id', 'is', null)
    .limit(1)

  const [games, movies] = await Promise.all([gamesRequest, moviesRequest])

  if (games.error) throw toError(games.error)
  if (movies.error) throw toError(movies.error)

  return {
    games: games.count ?? 0,
    movies: movies.count ?? 0
  }
}

export async function create({
  targetType,
  targetId,
  parentId = null,
  authorName,
  avatarId = '',
  body,
  guestId
}) {
  if (!targetId) throw new Error('Не указан объект для комментария')

  const input = assertCommentInput({ body, authorName })
  const row = {
    [targetColumn(targetType)]: targetId,
    parent_id: parentId || null,
    author_name: input.authorName,
    avatar_id: toAvatarId(avatarId),
    body: input.body,
    guest_id: guestId || crypto.randomUUID()
  }

  const { data, error } = await supabase
    .from(TABLE)
    .insert(row)
    .select(commentColumns(targetType))
    .single()

  if (error) throw toError(error)
  return rowToComment(data)
}

export async function remove(id) {
  const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id')

  if (error) throw toError(error)
  if (!data?.length) throw new Error('Комментарий не найден или нет прав на удаление')
}

