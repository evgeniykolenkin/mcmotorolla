import { computed, ref, watch } from 'vue'
import { COMMENT_AUTHOR_MAX } from '../config/comments'
import { defaultAvatarId as avatarIdByGuest, isAvatarChoice } from '../config/avatars'
import { truncateText } from '../utils/text'

/**
 * Гостевая идентичность для комментариев.
 *
 * guestId — случайный UUID браузера. Он нужен только для анонимной подписи
 * «Аноним #XXXX» и простого лимита частоты; подменить его несложно, поэтому
 * это не защита от целенаправленного флуда.
 *
 * Ник хранится отдельно и необязателен: пустое значение превращается в
 * «Аноним #XXXX» уже в базе. Ник не считается признаком владельца — бейдж
 * администратора нигде не строится по имени.
 *
 * Аватарка живёт только в localStorage до отправки и имеет три состояния:
 *   '' — гость ещё не выбирал, показываем и отправляем дефолт по guestId
 *        (у каждого гостя своя картинка из набора, config/avatars.js);
 *   AVATAR_NONE — осознанно оставил иконку/инициалы (в БД уходит '');
 *   id из набора — выбранная картинка (в БД уходит этот id).
 * Неизвестное значение в хранилище сбрасывается: картинку выбираем только из
 * набора. Дефолт считаем по guestId, поэтому он стабилен между визитами.
 */
const GUEST_KEY = 'mcmotorolla.comment-guest.v1'
const NAME_KEY = 'mcmotorolla.comment-name.v1'
const AVATAR_KEY = 'mcmotorolla.comment-avatar.v1'

function readStorage(key) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeStorage(key, value) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    /* приватный режим или отключённое хранилище — работаем без запоминания */
  }
}

function makeGuestId() {
  try {
    return crypto.randomUUID()
  } catch {
    // Очень старый браузер: запасной UUID v4 из случайных байт.
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
}

const storedGuestId = readStorage(GUEST_KEY)
const guestId = ref(storedGuestId || makeGuestId())
if (!storedGuestId) writeStorage(GUEST_KEY, guestId.value)

const authorName = ref(truncateText(readStorage(NAME_KEY), COMMENT_AUTHOR_MAX))

watch(authorName, (value) => {
  const text = String(value ?? '')
  const clipped = truncateText(text, COMMENT_AUTHOR_MAX)
  // Ник в поле ограничиваем по code points (эмодзи не разрезаются).
  if (clipped !== text) authorName.value = clipped
  writeStorage(NAME_KEY, clipped.trim())
})

const storedAvatarId = readStorage(AVATAR_KEY)
const avatarId = ref(isAvatarChoice(storedAvatarId) ? storedAvatarId : '')
// Мусор в хранилище (старое значение, ручная правка) не оставляем: иначе он
// останется в localStorage и всплывёт в другой вкладке.
if (storedAvatarId && !avatarId.value) writeStorage(AVATAR_KEY, '')

watch(avatarId, (value) => {
  const id = isAvatarChoice(value) ? String(value ?? '') : ''
  // Значение могло прийти не из пикера — оставляем только id из набора
  // (или AVATAR_NONE, или пусто).
  if (id !== value) avatarId.value = id
  writeStorage(AVATAR_KEY, id)
})

// Дефолтная картинка гостя: показываем её в форме, пока гость не выбрал
// другую, и отправляем вместе с комментарием, чтобы лента не была «серой».
const defaultAvatarId = computed(() => avatarIdByGuest(guestId.value))

export function useGuestIdentity() {
  return { guestId, authorName, avatarId, defaultAvatarId }
}
