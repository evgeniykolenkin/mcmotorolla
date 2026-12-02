import { supabase } from './supabaseClient'

/**
 * Реакции на комментарии.
 *
 * Запись идёт только через RPC из supabase/0011_comment_reactions.sql: RLS не
 * может сверить guest_id с клиентом, поэтому прямые insert/delete запрещены
 * грантами. Если миграция не выполнена, Supabase отвечает ошибкой — слой выше
 * просто прячет реакции, комментарии продолжают работать.
 */
const LIST_RPC = 'list_comment_reactions'
const TOGGLE_RPC = 'toggle_comment_reaction'

function toError(error) {
  const message = String(error?.message ?? '')

  if (/Could not find the function|does not exist|schema cache/i.test(message)) {
    return new Error(
      'Реакции не настроены — выполните supabase/0011_comment_reactions.sql'
    )
  }
  if (/Комментарий не найден|Неизвестная реакция|Не указан гость/i.test(message)) {
    return new Error(message)
  }
  if (/permission denied/i.test(message)) {
    return new Error('Нет доступа к реакциям: проверьте гранты supabase/0011_comment_reactions.sql')
  }
  if (/JWT|token is expired|session/i.test(message)) {
    return new Error('Сессия истекла — войдите заново')
  }

  return new Error(message || 'Не удалось обновить реакцию')
}

function toCount(value) {
  const count = Number(value)
  return Number.isFinite(count) && count > 0 ? count : 0
}

/** snake_case из БД → camelCase приложения. */
function rowToReaction(row) {
  return {
    commentId: row.comment_id,
    emoji: row.emoji,
    // В RPC колонка называется total: имя count конфликтует с агрегатом.
    count: toCount(row.total),
    reacted: Boolean(row.reacted)
  }
}

/**
 * Реакции для пачки комментариев одним запросом.
 * Возвращает Map: commentId → [{ emoji, count, reacted }].
 */
export async function listReactions(commentIds, guestId) {
  const ids = [...new Set((commentIds ?? []).filter(Boolean).map(String))]
  const result = new Map()
  if (!ids.length) return result

  const { data, error } = await supabase.rpc(LIST_RPC, {
    p_comment_ids: ids,
    p_guest_id: guestId || null
  })
  if (error) throw toError(error)

  for (const row of data ?? []) {
    const reaction = rowToReaction(row)
    const list = result.get(reaction.commentId) ?? []
    list.push(reaction)
    result.set(reaction.commentId, list)
  }

  return result
}

/** Ставит или снимает свою реакцию, возвращает полный набор реакций комментария. */
export async function toggleReaction(commentId, guestId, emoji) {
  if (!commentId || !guestId || !emoji) {
    throw new Error('Не удалось определить комментарий или реакцию')
  }

  const { data, error } = await supabase.rpc(TOGGLE_RPC, {
    p_comment_id: commentId,
    p_guest_id: guestId,
    p_emoji: emoji
  })
  if (error) throw toError(error)

  return (data ?? []).map(rowToReaction)
}
