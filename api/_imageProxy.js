/**
 * Прокси картинок с внешних CDN.
 *
 * Зачем: `image.tmdb.org` и часть игровых CDN доступны не из всех сетей
 * (в РФ соединение рвётся по IP), поэтому афиши «то грузятся, то нет».
 * Ссылку в базе не меняем — браузер просит `/api/image?src=…`, а картинку
 * скачивает сервер Vercel, у которого доступ есть. Ответ кешируется на CDN
 * на год, поэтому повторных запросов к CDN почти нет.
 *
 * Прокси открытый быть не должен: разрешены только хосты из ALLOWED_HOSTS,
 * только HTTPS, только `image/*` и не больше MAX_BYTES.
 */

const ALLOWED_HOSTS = new Set([
  'image.tmdb.org',
  'cdn.cloudflare.steamstatic.com',
  'shared.akamai.steamstatic.com',
  'cdn.akamai.steamstatic.com',
  'steamcdn-a.akamaihd.net'
])

const MAX_BYTES = 8 * 1024 * 1024
const TIMEOUT_MS = 8000

export const IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable'

export class ImageProxyError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.name = 'ImageProxyError'
    this.status = status
  }
}

/** Адрес разрешён для прокси? */
export function isAllowedImageUrl(value) {
  try {
    const url = new URL(String(value ?? ''))
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * Скачивает картинку по разрешённому адресу.
 * Возвращает { body: Uint8Array, contentType: string }.
 */
export async function fetchProxiedImage(src) {
  const value = String(src ?? '').trim()

  if (!value) throw new ImageProxyError('Не указан адрес картинки', 400)
  if (!isAllowedImageUrl(value)) throw new ImageProxyError('Адрес не разрешён для прокси', 403)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(value, {
      headers: { Accept: 'image/*' },
      signal: controller.signal
    })

    if (!response.ok) {
      throw new ImageProxyError(`CDN ответил кодом ${response.status}`, 502)
    }

    const contentType = String(response.headers.get('content-type') ?? '')
    if (!contentType.startsWith('image/')) {
      throw new ImageProxyError('CDN вернул не картинку', 502)
    }

    const length = Number(response.headers.get('content-length'))
    if (Number.isFinite(length) && length > MAX_BYTES) {
      throw new ImageProxyError('Картинка слишком большая', 413)
    }

    const body = new Uint8Array(await response.arrayBuffer())
    if (body.byteLength > MAX_BYTES) {
      throw new ImageProxyError('Картинка слишком большая', 413)
    }

    return { body, contentType }
  } catch (error) {
    if (error instanceof ImageProxyError) throw error
    if (error?.name === 'AbortError') {
      throw new ImageProxyError('CDN не ответил вовремя — попробуйте ещё раз', 504)
    }
    throw new ImageProxyError('CDN недоступен — проверьте интернет', 502)
  } finally {
    clearTimeout(timer)
  }
}
