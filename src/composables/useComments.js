import { computed, ref, unref } from 'vue'
import { COMMENT_PAGE_SIZE } from '../config/comments'
import { commentsRepository } from '../services/commentsRepository'
import { useGuestIdentity } from './useGuestIdentity'

function readValue(value) {
  return typeof value === 'function' ? value() : unref(value)
}

/**
 * Состояние комментариев одного объекта: игры или фильма.
 *
 * targetType — 'game' | 'movie', targetId — id записи. Оба значения могут быть
 * getter-функциями: при переходе между страницами composable видит новый id.
 *
 * Пагинация — по верхнеуровневым комментариям: первые 20 и все ответы к ним,
 * дальше «Показать ещё». total считается отдельным запросом и включает ответы.
 */
export function useComments(targetType, targetId) {
  const { guestId } = useGuestIdentity()

  const threads = ref([])
  const total = ref(0)
  const topLevelTotal = ref(0)
  const loading = ref(false)
  const loadingMore = ref(false)
  const submitting = ref(false)
  const deletingId = ref(null)
  const error = ref('')
  const loaded = ref(false)

  // Сколько верхнеуровневых строк уже пришло с сервера — это offset для
  // следующей страницы. Новые локальные комментарии его не сдвигают.
  const serverTopLevel = ref(0)
  let requestId = 0

  const currentType = computed(() => readValue(targetType) || 'game')
  const currentId = computed(() => readValue(targetId))
  const hasMore = computed(() => serverTopLevel.value < topLevelTotal.value)

  function requireRepository() {
    if (!commentsRepository) {
      throw new Error('Комментарии доступны только с Supabase')
    }
    return commentsRepository
  }

  function reset() {
    requestId += 1
    threads.value = []
    total.value = 0
    topLevelTotal.value = 0
    loading.value = false
    loadingMore.value = false
    submitting.value = false
    deletingId.value = null
    error.value = ''
    loaded.value = false
    serverTopLevel.value = 0
  }

  async function refresh() {
    if (!currentId.value) return
    const repo = commentsRepository
    if (!repo) {
      error.value = 'Комментарии доступны только с Supabase'
      return
    }
    const request = ++requestId

    loading.value = true
    error.value = ''

    try {
      const [page, count] = await Promise.all([
        repo.listThreads(currentType.value, currentId.value, {
          limit: COMMENT_PAGE_SIZE,
          offset: 0
        }),
        repo.countByTarget(currentType.value, currentId.value)
      ])

      if (request !== requestId) return

      threads.value = page.threads
      serverTopLevel.value = page.threads.length
      topLevelTotal.value = page.topLevelTotal
      total.value = count
      loaded.value = true
    } catch (err) {
      if (request !== requestId) return
      error.value = err?.message ?? 'Не удалось загрузить комментарии'
    } finally {
      if (request === requestId) loading.value = false
    }
  }

  async function loadMore() {
    if (!currentId.value || loadingMore.value || !hasMore.value) return
    const repo = commentsRepository
    if (!repo) {
      error.value = 'Комментарии доступны только с Supabase'
      return
    }
    loadingMore.value = true
    error.value = ''

    try {
      const page = await repo.listThreads(currentType.value, currentId.value, {
        limit: COMMENT_PAGE_SIZE,
        offset: serverTopLevel.value
      })

      const byId = new Map(threads.value.map((thread) => [thread.id, thread]))
      for (const serverThread of page.threads) {
        // Локальный комментарий догрузился с сервера — дальше считаем его
        // серверным, чтобы удаление и пагинация не разъезжались.
        if (byId.has(serverThread.id)) byId.get(serverThread.id).local = false
      }
      const fresh = page.threads.filter((thread) => !byId.has(thread.id))
      threads.value.push(...fresh)

      // offset считаем по полученным строкам, а не по количеству после дедупликации:
      // иначе при сдвиге страницы из-за нового комментария можно зациклиться.
      serverTopLevel.value += page.threads.length
      topLevelTotal.value = page.topLevelTotal
    } catch (err) {
      error.value = err?.message ?? 'Не удалось загрузить ещё комментарии'
    } finally {
      loadingMore.value = false
    }
  }


  async function addComment({ authorName, body, avatarId }) {
    if (!currentId.value || submitting.value) {
      if (!currentId.value) throw new Error('Не указан объект для комментария')
      return null
    }
    const repo = requireRepository()

    submitting.value = true
    try {
      const created = await repo.create({
        targetType: currentType.value,
        targetId: currentId.value,
        parentId: null,
        authorName,
        avatarId,
        body,
        guestId: guestId.value
      })

      threads.value = [{ ...created, replies: [], local: true }, ...threads.value]
      total.value += 1
      // topLevelTotal не увеличиваем: новый комментарий уже в списке, а
      // серверный счётчик нужен только для «Показать ещё».
      return created
    } finally {
      submitting.value = false
    }
  }

  async function addReply(thread, { authorName, body, avatarId }) {
    if (!thread?.id) throw new Error('Комментарий для ответа не найден')
    if (submitting.value) return null
    const repo = requireRepository()

    submitting.value = true
    try {
      const created = await repo.create({
        targetType: currentType.value,
        targetId: currentId.value,
        parentId: thread.id,
        authorName,
        avatarId,
        body,
        guestId: guestId.value
      })

      thread.replies = [...(thread.replies ?? []), created]
      total.value += 1
      return created
    } finally {
      submitting.value = false
    }
  }

  async function removeComment(comment, thread) {
    if (!comment?.id) return
    const repo = requireRepository()

    deletingId.value = comment.id
    try {
      await repo.remove(comment.id)

      if (comment.parentId) {
        thread.replies = (thread.replies ?? []).filter((reply) => reply.id !== comment.id)
        total.value = Math.max(0, total.value - 1)
        return
      }

      const removedReplies = comment.replies?.length ?? 0
      threads.value = threads.value.filter((item) => item.id !== comment.id)
      total.value = Math.max(0, total.value - 1 - removedReplies)

      // Локально добавленный комментарий ещё не входил в серверный счётчик.
      if (!comment.local) {
        topLevelTotal.value = Math.max(0, topLevelTotal.value - 1)
        serverTopLevel.value = Math.max(0, serverTopLevel.value - 1)
      }
    } finally {
      deletingId.value = null
    }
  }

  return {
    threads,
    total,
    topLevelTotal,
    loading,
    loadingMore,
    submitting,
    deletingId,
    error,
    loaded,
    hasMore,
    reset,
    refresh,
    loadMore,
    addComment,
    addReply,
    removeComment
  }
}
