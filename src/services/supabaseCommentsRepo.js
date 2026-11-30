import { COMMENT_AUTHOR_MAX, COMMENT_BODY_MAX } from '../config/comments'
import { supabase } from './supabaseClient'

const TABLE = 'comments'
const TARGET_COLUMNS = {
  game: 'game_id',
  movie: 'movie_id'
}

// guest_id намеренно не запрашиваем: он нужен только базе для подписи и лимитов.
// Для игр используем набор колонок без movie_id: код продолжает работать,
// даже если 0007_comments_targets.sql ещё не применена.
const GAME_COMMENT_COLUMNS =
  'id, game_id, parent_id, author_name, body, created_at, updated_at'
const MOVIE_COMMENT_COLUMNS =
  'id, game_id, movie_id, parent_id, author_name, body, created_at, updated_at'

function commentColumns(targetType) {
  return targetType === 'movie' ? MOVIE_COMMENT_COLUMNS : GAME_COMMENT_COLUMNS
}

function toText(value) {
  return value === null || value === undefined ? '' : String(value).trim()
}

function targetColumn(targetType) {
  return TARGET_COLUMNS[targetType] ?? TARGET_COLUMNS.game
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
      'В Supabase не выполнена миграция комментариев — запустите supabase/0004_comments.sql'
    )
  }
  if (/movie_id/i.test(message)) {
    return new Error(
      'В Supabase не выполнена миграция комментариев для фильмов — запустите supabase/0007_comments_targets.sql'
    )
  }
  if (/column .* does not exist/i.test(message)) {
    return new Error(
      'В Supabase не выполнена миграция комментариев — запустите supabase/0004_comments.sql'
    )
  }
  if (/permission denied for table comments|permission denied for relation comments/i.test(message)) {
    return new Error(
      'Нет доступа к комментариям: выполните supabase/0004_comments.sql и проверьте гранты'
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
    return new Error('Нет связи с Supabase — проверьте интернет')
  }

  return new Error(message || 'Ошибка Supabase')
}

function assertCommentInput({ body, authorName }) {
  const text = toText(body)
  const name = toText(authorName)

  if (!text) throw new Error('Введите комментарий')
  if (text.length > COMMENT_BODY_MAX) {
    throw new Error(`Комментарий не длиннее ${COMMENT_BODY_MAX} символов`)
  }
  if (name.length > COMMENT_AUTHOR_MAX) {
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

export async function create({
  targetType,
  targetId,
  parentId = null,
  authorName,
  body,
  guestId
}) {
  if (!targetId) throw new Error('Не указан объект для комментария')

  const input = assertCommentInput({ body, authorName })
  const row = {
    [targetColumn(targetType)]: targetId,
    parent_id: parentId || null,
    author_name: input.authorName,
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

