/**
 * Браузерный клиент автоподстановки Kinopoisk id.
 *
 * Сам запрос делает сервер (`/api/kinopoisk` — Vercel-функция, в dev —
 * middleware Vite): он ходит в Wikidata, а браузеру отдаёт уже готовое число.
 *
 * Ошибки тут не пробрасываются: без точного id страница фильма всё равно
 * работает — кнопка «Кинопоиск» ведёт на поиск по названию и году.
 */

const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_MAX_ENTRIES = 200
const REQUEST_TIMEOUT_MS = 10000

/** tmdbId → kinopoiskId | null */
const cache = new Map()

function cacheGet(id) {
  const entry = cache.get(id)
  if (!entry) return undefined
  if (entry.expires < Date.now()) {
    cache.delete(id)
    return undefined
  }
  return entry.value
}

function cacheSet(id, value) {
  if (cache.size >= CACHE_MAX_ENTRIES) cache.clear()
  cache.set(id, { value, expires: Date.now() + CACHE_TTL_MS })
}

function toId(value) {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

/** Kinopoisk id по TMDB id: число или null (в том числе при любой ошибке сети). */
export async function lookupKinopoiskId(tmdbId, { signal } = {}) {
  const id = toId(tmdbId)
  if (!id) return null

  const cached = cacheGet(id)
  if (cached !== undefined) return cached

  // undefined — сервер не ответил (например, холодный старт); null — «в Wikidata нет»
  const first = await request(id, { signal })
  const value = first === undefined ? await request(id, { signal }) : first
  if (value === undefined) return null

  cacheSet(id, value)
  return value
}

async function request(id, { signal } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    const response = await fetch(`/api/kinopoisk?tmdbId=${id}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
    if (!response.ok) return undefined

    const payload = await response.json()
    return toId(payload?.kinopoiskId)
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}
