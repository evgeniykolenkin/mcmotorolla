/**
 * Браузерный клиент автозаполнения из TMDB.
 *
 * Ключ TMDB не должен попадать в клиентский бандл, поэтому браузер ходит
 * в свой прокси /api/tmdb (Vercel-функция в проде, middleware Vite в dev).
 */

const CACHE_TTL_MS = 10 * 60 * 1000
const CACHE_MAX_ENTRIES = 60
const REQUEST_TIMEOUT_MS = 15000

const cache = new Map()

function cacheGet(key) {
  const entry = cache.get(key)
  if (!entry) return undefined
  if (entry.expires < Date.now()) {
    cache.delete(key)
    return undefined
  }
  return entry.value
}

function cacheSet(key, value) {
  if (cache.size >= CACHE_MAX_ENTRIES) cache.clear()
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS })
}

async function request(params, { signal } = {}) {
  const query = new URLSearchParams(params)
  const controller = new AbortController()
  let timedOut = false

  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    const response = await fetch(`/api/tmdb?${query.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })

    let payload = null
    try {
      payload = await response.json()
    } catch {
      /* ответ не JSON — обработаем по коду статуса */
    }

    if (!response.ok) {
      throw new Error(payload?.error ?? `TMDB недоступен (код ${response.status})`)
    }

    return payload
  } catch (error) {
    if (timedOut) throw new Error('TMDB не ответил — заполните поля вручную')
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}

/** Поиск фильмов. Возвращает [{ id, name, image, year }]. */
export async function searchTmdbMovies(query, options = {}) {
  const term = String(query ?? '').trim()
  if (term.length < 2) return []

  const key = `search:${term.toLowerCase()}`
  const cached = cacheGet(key)
  if (cached) return cached

  const payload = await request({ action: 'search', q: term }, options)
  const results = Array.isArray(payload?.results) ? payload.results : []
  cacheSet(key, results)
  return results
}

/** Детали фильма: название, постер, жанры, год, режиссёр. */
export async function getTmdbMovie(id, options = {}) {
  const tmdbId = Number(id)
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    throw new Error('Некорректный TMDB id')
  }

  const key = `movie:${tmdbId}`
  const cached = cacheGet(key)
  if (cached) return cached

  const payload = await request({ action: 'movie', id: String(tmdbId) }, options)
  const movie = payload?.movie
  if (!movie) throw new Error('Фильм не найден в TMDB')

  cacheSet(key, movie)
  return movie
}
