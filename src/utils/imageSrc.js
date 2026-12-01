/**
 * Адрес картинки для <img src>.
 *
 * Ссылки на внешние CDN (афиши TMDB, обложки Steam) отдаём через свой прокси
 * `/api/image`: часть сетей режет `image.tmdb.org`, а наш сервер её достаёт.
 * Всё остальное — Supabase Storage, `data:`, `blob:`, относительные пути,
 * любые сторонние хосты — оставляем как есть.
 */

const PROXIED_HOSTS = new Set([
  'image.tmdb.org',
  'cdn.cloudflare.steamstatic.com',
  'shared.akamai.steamstatic.com',
  'cdn.akamai.steamstatic.com',
  'steamcdn-a.akamaihd.net'
])

/** Ссылка ведёт на внешний CDN, который проксируется? */
export function isProxiedImageUrl(url) {
  try {
    const parsed = new URL(String(url ?? ''))
    return /^https?:$/.test(parsed.protocol) && PROXIED_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

/** Если адрес на внешнем CDN — возвращает путь к нашему прокси, иначе исходный адрес. */
export function imageSrc(url) {
  const value = String(url ?? '').trim()
  if (!value) return ''
  if (!isProxiedImageUrl(value)) return value
  return `/api/image?src=${encodeURIComponent(value)}`
}
