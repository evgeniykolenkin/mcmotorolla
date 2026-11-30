import { getTmdbMovie, searchTmdbMovies, TmdbError } from './_tmdbClient.js'

/**
 * GET /api/tmdb?action=search&q=dune  → { results: [...] }
 * GET /api/tmdb?action=movie&id=438631 → { movie: {...} }
 *
 * Нужен, чтобы ключ TMDB не попадал в клиентский бандл.
 * Ответы кешируются на CDN Vercel: метаданные фильмов меняются редко.
 */
const SUCCESS_CACHE = 'public, s-maxage=86400, stale-while-revalidate=604800'

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Cache-Control', 'no-store')
    response.status(405).json({ error: 'Поддерживается только GET' })
    return
  }

  const { action, q, id } = request.query ?? {}

  try {
    if (action === 'search') {
      const query = String(q ?? '').trim()
      if (query.length < 2) {
        response.setHeader('Cache-Control', 'no-store')
        response.status(400).json({ error: 'Введите минимум 2 символа' })
        return
      }

      const results = await searchTmdbMovies(query)
      response.setHeader('Cache-Control', SUCCESS_CACHE)
      response.status(200).json({ results })
      return
    }

    if (action === 'movie') {
      const movie = await getTmdbMovie(id)
      response.setHeader('Cache-Control', SUCCESS_CACHE)
      response.status(200).json({ movie })
      return
    }

    response.setHeader('Cache-Control', 'no-store')
    response.status(400).json({ error: 'Неизвестное действие: ожидается search или movie' })
  } catch (error) {
    const status = error instanceof TmdbError ? error.status : 502
    response.setHeader('Cache-Control', 'no-store')
    response.status(status).json({ error: error?.message ?? 'TMDB недоступен' })
  }
}
