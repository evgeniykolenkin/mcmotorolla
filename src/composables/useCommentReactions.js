import { reactive, ref } from 'vue'
import { reactionsAvailable, reactionsRepository } from '../services/reactionsRepository'
import { applyReaction } from '../utils/reactions'
import { useGuestIdentity } from './useGuestIdentity'

/**
 * Состояние реакций на комментарии.
 *
 * Реакции — необязательное украшение: если миграция 0011/0012 не выполнена или
 * сеть упала, supported/failed гасит чипы, а комментарии работают как обычно.
 * Пачка комментариев подгружается одним RPC, переключение — оптимистичное с
 * откатом при ошибке. У гостя на комментарий только одна реакция: выбор другого
 * эмодзи заменяет прежний, повторный клик по своему — снимает.
 */
export function useCommentReactions() {
  const { guestId } = useGuestIdentity()

  const supported = ref(reactionsAvailable)
  const loading = ref(false)
  const failed = ref(false)

  const byComment = reactive(new Map())
  const pending = reactive(new Set())
  const busyComments = reactive(new Set())

  // Служебные наборы без реактивности: нужны только для dedup и гонок.
  const loadedIds = new Set()
  const touchedIds = new Set()
  const sequences = new Map()

  function reactionsFor(commentId) {
    return byComment.get(commentId) ?? []
  }

  function isPending(commentId, emoji) {
    return pending.has(`${commentId}:${emoji}`)
  }

  // Пока летит запрос по комментарию, остальные чипы блокируем: иначе две
  // замены подряд могут прийти в обратном порядке и разойтись с базой.
  function isBusy(commentId) {
    return busyComments.has(commentId)
  }

  async function load(commentIds) {
    if (!supported.value || !reactionsRepository) return

    const ids = [
      ...new Set(
        (commentIds ?? [])
          .filter(Boolean)
          .map(String)
          .filter((id) => !loadedIds.has(id))
      )
    ]
    if (!ids.length) return

    ids.forEach((id) => loadedIds.add(id))
    loading.value = true

    try {
      const result = await reactionsRepository.listReactions(ids, guestId.value)
      for (const id of ids) {
        // Пока запрос летел, пользователь мог уже кликнуть реакцию — ответ
        // toggle свежее, поэтому не перетираем его результатом чтения.
        if (touchedIds.has(id)) continue
        byComment.set(id, result.get(id) ?? [])
      }
      failed.value = false
    } catch (err) {
      ids.forEach((id) => loadedIds.delete(id))
      const message = String(err?.message ?? '')
      // Нет миграции — реакции выключаем совсем; сетевую ошибку позволяем
      // повторить при следующем обновлении комментариев.
      if (/0011|Could not find|does not exist|permission denied/i.test(message)) {
        supported.value = false
      } else {
        failed.value = true
      }
      console.warn('[reactions] не загрузились:', message)
    } finally {
      loading.value = false
    }
  }

  /**
   * Переключает реакцию. Возвращает true, если запрос ушёл и БД ответила
   * (нужно аналитике: цель comment-react); false — клик проигнорирован
   * (реакции выключены, по комментарию уже летит запрос или этот эмодзи ждёт).
   */
  async function toggle(commentId, emoji) {
    if (!supported.value || !reactionsRepository) return false
    if (busyComments.has(commentId)) return false

    const key = `${commentId}:${emoji}`
    if (pending.has(key)) return false

    pending.add(key)
    busyComments.add(commentId)
    touchedIds.add(commentId)

    const requestId = (sequences.get(commentId) ?? 0) + 1
    sequences.set(commentId, requestId)

    const before = reactionsFor(commentId)
    byComment.set(commentId, applyReaction(before, emoji))

    try {
      const rows = await reactionsRepository.toggleReaction(commentId, guestId.value, emoji)
      // Применяем только ответ на последний клик: если запросы всё же обгонят
      // друг друга, поздний ответ не перетрёт более свежий.
      if (sequences.get(commentId) === requestId) {
        byComment.set(commentId, rows)
        loadedIds.add(commentId)
        failed.value = false
      }
      return true
    } catch (err) {
      if (sequences.get(commentId) === requestId) {
        byComment.set(commentId, before)
        const message = String(err?.message ?? '')
        if (/0011|Could not find|does not exist|permission denied/i.test(message)) {
          supported.value = false
        }
      }
      throw err
    } finally {
      pending.delete(key)
      busyComments.delete(commentId)
    }
  }

  function reset() {
    byComment.clear()
    loadedIds.clear()
    touchedIds.clear()
    sequences.clear()
    pending.clear()
    busyComments.clear()
    failed.value = false
  }

  return {
    supported,
    loading,
    failed,
    reactionsFor,
    isPending,
    isBusy,
    load,
    toggle,
    reset
  }
}
