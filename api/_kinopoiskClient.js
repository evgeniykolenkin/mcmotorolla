/**
 * Kinopoisk id по TMDB id — через Wikidata, без ключей и регистраций.
 *
 * В Wikidata фильм связан двумя свойствами:
 *   P4947 — TMDB movie ID,
 *   P2603 — Kinopoisk film ID.
 * Отсюда один SPARQL-запрос: по tmdb-id находим сущность фильма и берём её
 * kp-id. Связка заполняется сообществом, поэтому для свежих или редких
 * фильмов ответа может не быть — тогда на странице фильма остаётся ссылка
 * на поиск Кинопоиска по названию и году.
 *
 * Платный API (poiskkino.dev) не нужен: он требовал бы ключ и лимит запросов,
 * а нам хватает точечных запросов при редактировании карточки.
 */

const ENDPOINT = 'https://query.wikidata.org/sparql'
// Холодный инстанс функции плюс первый запрос к Wikidata занимают несколько
// секунд, поэтому ждём 15 с; лимит функции поднят в vercel.json (maxDuration).
const TIMEOUT_MS = 15000
// Wikidata требует внятный User-Agent, иначе отвечает 403
const USER_AGENT = 'mcmotorolla/1.0 (+https://mcmotorolla.vercel.app)'

export class KinopoiskError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.name = 'KinopoiskError'
    this.status = status
  }
}

function toId(value) {
  const id = Number(value)
  return Number.isFinite(id) && id > 0 ? Math.trunc(id) : null
}

/** { kinopoiskId: 301 } — или { kinopoiskId: null }, если связки в Wikidata нет. */
export async function lookupKinopoiskId(tmdbId) {
  const id = toId(tmdbId)
  if (!id) throw new KinopoiskError('Некорректный TMDB id', 400)

  const query = `SELECT ?kp WHERE { ?film wdt:P4947 "${id}" . ?film wdt:P2603 ?kp . } LIMIT 1`
  const url = `${ENDPOINT}?format=json&query=${encodeURIComponent(query)}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  let response
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
      signal: controller.signal
    })
  } catch {
    throw new KinopoiskError('Wikidata не ответила — попробуйте ещё раз')
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    throw new KinopoiskError(`Wikidata ответила кодом ${response.status}`)
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    throw new KinopoiskError('Wikidata вернула неожиданный ответ')
  }

  const raw = payload?.results?.bindings?.[0]?.kp?.value
  return { kinopoiskId: toId(raw) }
}
