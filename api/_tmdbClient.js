/**
 * Серверный клиент TMDB.
 *
 * Ключ TMDB читается только на сервере (Vercel env или .env.local для dev).
 * В клиентский бандл он не попадает: переменная называется TMDB_API_KEY,
 * без префикса VITE_.
 */

const API_BASE = 'https://api.themoviedb.org/3'
const IMAGE_BASE = 'https://image.tmdb.org/t/p'
const LANGUAGE = 'ru-RU'
const REQUEST_TIMEOUT_MS = 8000
const CACHE_TTL_MS = 6 * 60 * 60 * 1000
const CACHE_MAX_ENTRIES = 300

export class TmdbError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.name = 'TmdbError'
    this.status = status
  }
}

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

function getCredentials(env) {
  const apiKey = String(env?.TMDB_API_KEY ?? '').trim()
  const accessToken = String(
    env?.TMDB_READ_ACCESS_TOKEN ?? env?.TMDB_ACCESS_TOKEN ?? ''
  ).trim()
  return { apiKey, accessToken }
}

async function request(path, params, env) {
  const { apiKey, accessToken } = getCredentials(env)
  if (!apiKey && !accessToken) {
    throw new TmdbError(
      'TMDB не настроен: добавьте TMDB_API_KEY в окружение сервера',
      503
    )
  }

  const url = new URL(`${API_BASE}${path}`)
  url.searchParams.set('language', LANGUAGE)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value))
  }
  if (apiKey) url.searchParams.set('api_key', apiKey)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      signal: controller.signal
    })

    if (response.status === 401) {
      throw new TmdbError('TMDB отклонил ключ — проверьте TMDB_API_KEY', 502)
    }
    if (response.status === 429) {
      throw new TmdbError('TMDB ограничил частоту запросов — попробуйте позже', 429)
    }
    if (!response.ok) {
      throw new TmdbError(`TMDB ответил кодом ${response.status}`, 502)
    }

    try {
      return await response.json()
    } catch {
      throw new TmdbError('TMDB вернул неожиданный ответ', 502)
    }
  } catch (error) {
    if (error instanceof TmdbError) throw error
    if (error?.name === 'AbortError') {
      throw new TmdbError('TMDB не ответил вовремя — попробуйте ещё раз', 504)
    }
    throw new TmdbError('TMDB недоступен — проверьте интернет', 502)
  } finally {
    clearTimeout(timer)
  }
}

/** '2021-10-22' → 2021 */
function parseYear(value) {
  const match = String(value ?? '').match(/(19|20)\d{2}/)
  return match ? Number(match[0]) : null
}

function posterUrl(path, size = 'w500') {
  return path ? `${IMAGE_BASE}/${size}${path}` : ''
}

/** Поиск фильмов. Возвращает [{ id, name, image, year }]. */
export async function searchTmdbMovies(query, { limit = 7, env = process.env } = {}) {
  const term = String(query ?? '').trim()
  if (term.length < 2) return []

  const key = `search:${term.toLowerCase()}`
  const cached = cacheGet(key)
  if (cached) return cached

  const payload = await request(
    '/search/movie',
    { query: term, include_adult: 'false', page: 1 },
    env
  )

  const results = (Array.isArray(payload?.results) ? payload.results : [])
    .filter((item) => Number(item?.id) > 0)
    .slice(0, limit)
    .map((item) => ({
      id: Number(item.id),
      name: String(item.title || item.original_title || '').trim(),
      image: posterUrl(item.poster_path, 'w342'),
      year: parseYear(item.release_date)
    }))
    .filter((item) => item.name)

  cacheSet(key, results)
  return results
}

/** Детали фильма: название, постер, жанры, год, режиссёр. */
export async function getTmdbMovie(id, { env = process.env } = {}) {
  const tmdbId = Number(id)
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    throw new TmdbError('Некорректный TMDB id', 400)
  }

  const key = `movie:${tmdbId}`
  const cached = cacheGet(key)
  if (cached) return cached

  const data = await request(
    `/movie/${tmdbId}`,
    { append_to_response: 'credits' },
    env
  )

  const genres = Array.isArray(data.genres)
    ? data.genres.map((genre) => String(genre?.name ?? '').trim()).filter(Boolean)
    : []
  const director = Array.isArray(data.credits?.crew)
    ? data.credits.crew
        .filter((person) => person?.job === 'Director')
        .map((person) => String(person.name ?? '').trim())
        .filter(Boolean)
        .join(', ')
    : ''

  const movie = {
    id: tmdbId,
    title: String(data.title || data.original_title || '').trim(),
    coverUrl: posterUrl(data.poster_path),
    genre: genres.join(', '),
    releaseYear: parseYear(data.release_date),
    director,
    runtime: Number(data.runtime) > 0 ? Math.trunc(Number(data.runtime)) : null,
    tmdbUrl: `https://www.themoviedb.org/movie/${tmdbId}`
  }

  cacheSet(key, movie)
  return movie
}
