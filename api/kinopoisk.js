import { KinopoiskError, lookupKinopoiskId } from './_kinopoiskClient.js'

/**
 * GET /api/kinopoisk?tmdbId=27205 → { kinopoiskId: 447301 }
 * GET /api/kinopoisk?tmdbId=…     → { kinopoiskId: null }  (в Wikidata нет связки)
 *
 * Нужен, чтобы поле «Кинопоиск» в форме заполнялось само: владелец выбирает
 * фильм в подсказках TMDB и не ищет числа вручную. Ключи не нужны — источник
 * Wikidata. Найденные связки кешируются на CDN надолго, «не найдено» — на сутки.
 */
const FOUND_CACHE = 'public, s-maxage=604800, stale-while-revalidate=2592000'
const MISSING_CACHE = 'public, s-maxage=86400'

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Cache-Control', 'no-store')
    response.status(405).json({ error: 'Поддерживается только GET' })
    return
  }

  try {
    const { kinopoiskId } = await lookupKinopoiskId(request.query?.tmdbId)
    response.setHeader('Cache-Control', kinopoiskId ? FOUND_CACHE : MISSING_CACHE)
    response.status(200).json({ kinopoiskId })
  } catch (error) {
    const status = error instanceof KinopoiskError ? error.status : 502
    response.setHeader('Cache-Control', 'no-store')
    response
      .status(status)
      .json({ error: error?.message ?? 'Не удалось найти фильм на Кинопоиске' })
  }
}
