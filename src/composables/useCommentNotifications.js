import { computed, ref } from 'vue'
import { commentsAvailable, commentsRepository } from '../services/commentsRepository'
import { useGuestIdentity } from './useGuestIdentity'

/**
 * Уведомления владельца о новых комментариях.
 *
 * Отдельного «счётчика непрочитанных» в базе нет и не нужно: комментарии
 * открыты на чтение тому же ключу, которым пользуется сайт, поэтому каждые
 * две минуты делается один обычный SELECT «что появилось после seenAt».
 * seenAt хранится в localStorage — состояние «прочитано» у каждого браузера
 * своё, для одного владельца этого достаточно.
 *
 * Особенности, которые стоит помнить:
 *   * первый запуск не поднимает всё старое: точка отсчёта ставится на самый
 *     свежий существующий комментарий;
 *   * свои комментарии (тот же guest_id) в уведомления не попадают;
 *   * любой сбой сети просто оставляет прежний список — ошибки не вылезают в UI;
 *   * опрос стоит, пока вкладка скрыта, и сразу идёт при возврате на неё.
 */
const SEEN_KEY = 'mcmotorolla.comments-seen.v1'
const POLL_INTERVAL_MS = 2 * 60 * 1000
const MAX_ITEMS = 20

function readStoredSeenAt() {
  try {
    return localStorage.getItem(SEEN_KEY) ?? ''
  } catch {
    return ''
  }
}

function storeSeenAt(value) {
  try {
    if (value) localStorage.setItem(SEEN_KEY, value)
    else localStorage.removeItem(SEEN_KEY)
  } catch {
    /* приватный режим — работаем без запоминания */
  }
}

function timeOf(value) {
  const time = Date.parse(value ?? '')
  return Number.isNaN(time) ? 0 : time
}

const { guestId } = useGuestIdentity()

const items = ref([])
const seenAt = ref(readStoredSeenAt())
const ready = ref(false)
const pending = ref(false)
const error = ref('')

let timer = null
let started = false
let inFlight = false
let listeningVisibility = false

const unread = computed(() => items.value.length)

function isWorthShowing(item) {
  if (!item?.targetSlug) return false
  if (item.targetPublished === false) return false
  if (item.guestId && item.guestId === guestId.value) return false
  return true
}

async function poll() {
  if (!commentsAvailable || !commentsRepository || inFlight) return

  inFlight = true
  pending.value = true

  try {
    // Первый запуск: не показываем всё, что было до установки, — просто
    // запоминаем самый свежий комментарий как «уже прочитанный».
    if (!seenAt.value) {
      const latest = await commentsRepository.latestCreatedAt()
      seenAt.value = latest || new Date().toISOString()
      storeSeenAt(seenAt.value)
      items.value = []
      ready.value = true
      return
    }

    const rows = await commentsRepository.listRecent({
      since: seenAt.value,
      limit: MAX_ITEMS
    })

    items.value = rows.filter(isWorthShowing)
    error.value = ''
    ready.value = true
  } catch (err) {
    error.value = err?.message ?? 'Не удалось проверить комментарии'
  } finally {
    inFlight = false
    pending.value = false
  }
}

/**
 * Отметить один комментарий прочитанным (по клику в списке).
 */
function markSeen(comment) {
  const time = timeOf(comment?.createdAt)
  if (!time) return

  if (time > timeOf(seenAt.value)) {
    seenAt.value = comment.createdAt
    storeSeenAt(seenAt.value)
  }

  items.value = items.value.filter((item) => timeOf(item.createdAt) > timeOf(seenAt.value))
}

function onVisibilityChange() {
  if (!document.hidden) poll()
}

function bindVisibility() {
  if (listeningVisibility) return
  document.addEventListener('visibilitychange', onVisibilityChange)
  listeningVisibility = true
}

function unbindVisibility() {
  if (!listeningVisibility) return
  document.removeEventListener('visibilitychange', onVisibilityChange)
  listeningVisibility = false
}

function start() {
  if (started || !commentsAvailable) return

  started = true
  bindVisibility()
  poll()

  timer = setInterval(() => {
    if (!document.hidden) poll()
  }, POLL_INTERVAL_MS)
}

function stop() {
  started = false

  if (timer) {
    clearInterval(timer)
    timer = null
  }

  unbindVisibility()
  items.value = []
}

export function useCommentNotifications() {
  return {
    items,
    unread,
    ready,
    pending,
    error,
    start,
    stop,
    refresh: poll,
    markSeen
  }
}
