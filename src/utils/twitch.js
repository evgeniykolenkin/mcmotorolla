/**
 * Twitch-клипы: разбор ссылок и сборка адресов для встроенного плеера.
 *
 * Владелец вставляет в настройках обычную ссылку на клип — здесь она
 * превращается в slug, из которого собираются адрес iframe и ссылка
 * «открыть на Twitch». Внешний API не нужен: плеер Twitch сам показывает
 * название клипа и канал.
 *
 * Embed требует параметр parent, совпадающий с хостом страницы, поэтому
 * по умолчанию подставляется window.location.hostname — это работает и на
 * localhost, и на превью Vercel, и на продовом домене без настройки.
 */

const CLIP_HOSTS = new Set(['clips.twitch.tv', 'twitch.tv', 'player.twitch.tv'])
// Slug клипа — латиница, цифры, дефис и подчёркивание; длину не ограничиваем
// жёстко, но отсекаем пустые строки и явный мусор.
const SLUG_PATTERN = /^[A-Za-z0-9_-]{4,100}$/
const CHANNEL_PATTERN = /^[A-Za-z0-9_]{2,40}$/
const SCHEME_PATTERN = /^https?:\/\//i

/** Хост без www: twitch.tv и www.twitch.tv — один и тот же сайт. */
function normalizeHost(hostname) {
  return String(hostname ?? '')
    .toLowerCase()
    .replace(/^www\./, '')
}

/**
 * Ссылка на клип → slug клипа (или пустая строка).
 *
 * allowBare разрешает голый slug («AbCdEf123») — так могли сохраниться старые
 * настройки; форма ввода его не принимает, ей нужна полная ссылка.
 */
function clipSlugFromLink(value, allowBare) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''

  // Голый slug: без схемы, слэшей и точек
  if (allowBare && SLUG_PATTERN.test(raw)) return raw

  // В строгом режиме без схемы это не ссылка: «clips.twitch.tv/Abc» и «asdas»
  // иначе не отличить от мусора
  if (!SCHEME_PATTERN.test(raw)) return ''

  let url
  try {
    url = new URL(raw)
  } catch {
    return ''
  }

  const host = normalizeHost(url.hostname)
  if (!CLIP_HOSTS.has(host)) return ''

  let slug = ''
  if (host === 'clips.twitch.tv') {
    const parts = url.pathname.split('/').filter(Boolean)
    // clips.twitch.tv/embed?clip=<slug> — тот же плеер, slug лежит в параметре
    slug = parts[0] === 'embed' ? url.searchParams.get('clip') ?? '' : parts[0] ?? ''
  } else if (host === 'player.twitch.tv') {
    slug = url.searchParams.get('clip') ?? ''
  } else {
    const parts = url.pathname.split('/').filter(Boolean)
    const clipIndex = parts.indexOf('clip')
    slug = clipIndex >= 0 ? parts[clipIndex + 1] ?? '' : ''
  }

  return SLUG_PATTERN.test(slug) ? slug : ''
}

/**
 * Ссылка на клип или готовый slug → slug клипа (или пустая строка).
 * Мягкий разбор для чтения настроек. Понимает:
 *   https://clips.twitch.tv/<slug>
 *   https://www.twitch.tv/<channel>/clip/<slug>
 *   https://player.twitch.tv/?clip=<slug>&parent=…
 *   https://clips.twitch.tv/embed?clip=<slug>&parent=…
 *   <slug> (без схемы и слэшей)
 */
export function parseTwitchClipUrl(value) {
  return clipSlugFromLink(value, true)
}

/**
 * Строгая проверка для формы: только полная ссылка Twitch на клип.
 * Голый slug и адрес без схемы не принимаются — иначе любой мусор в строке
 * молча превращался бы в «рабочую» ссылку clips.twitch.tv/<мусор>.
 */
export function parseTwitchClipLink(value) {
  return clipSlugFromLink(value, false)
}

/** Каноническая ссылка на клип: https://clips.twitch.tv/<slug> */
export function clipPageUrl(slug) {
  return slug ? `https://clips.twitch.tv/${slug}` : ''
}

/**
 * Адрес iframe-плеера клипа.
 * parent — хост страницы (обязателен по правилам Twitch). Автоплей всегда
 * выключен явно: по умолчанию Twitch его включает, а нам нужно превью
 * с кнопкой Play, запуск — по клику пользователя.
 */
export function clipEmbedUrl(slug, { parent = '' } = {}) {
  if (!slug) return ''

  const host = normalizeHost(parent) || (typeof window !== 'undefined' ? normalizeHost(window.location.hostname) : '')
  const params = new URLSearchParams()
  params.set('clip', slug)
  if (host) params.set('parent', host)
  params.set('autoplay', 'false')

  return `https://clips.twitch.tv/embed?${params.toString()}`
}

/** Ссылка на список клипов канала: https://www.twitch.tv/<channel>/clips */
export function channelClipsUrl(channel) {
  const name = String(channel ?? '').trim()
  if (!CHANNEL_PATTERN.test(name)) return ''
  return `https://www.twitch.tv/${name}/clips`
}
