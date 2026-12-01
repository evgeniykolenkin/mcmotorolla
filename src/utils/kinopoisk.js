/**
 * Ссылки на Кинопоиск.
 *
 * TMDB остаётся источником метаданных (название, постер, режиссёр), но зрителю
 * показываем Кинопоиск: у него привычные русские страницы. Точная ссылка
 * /film/<id>/ требует kinopoisk_id, поэтому в админке можно вставить как сам ID,
 * так и полную ссылку с сайта — id из неё извлекается парсером ниже.
 */

const SITE = 'https://www.kinopoisk.ru'

/**
 * '435' → 435, 'https://www.kinopoisk.ru/film/435/?ref=1' → 435.
 * Понимает и адреса сериалов (/series/435/): id у Кинопоиска общий.
 * Пустая строка, мусор и нули → null.
 */
export function parseKinopoiskId(value) {
  const text = String(value ?? '').trim()
  if (!text) return null

  const fromUrl = text.match(/(?:film|series)\/(\d{1,9})/i)
  const digits = fromUrl ? fromUrl[1] : text.match(/\d{1,9}/)?.[0]
  if (!digits) return null

  const id = Number(digits)
  return Number.isInteger(id) && id > 0 ? id : null
}

/** Страница фильма: https://www.kinopoisk.ru/film/435/ */
export function kinopoiskFilmUrl(id) {
  return `${SITE}/film/${Number(id)}/`
}

/**
 * Поиск по названию и году — работает, когда kinopoisk_id ещё не заполнен.
 * https://www.kinopoisk.ru/index.php?kp_query=Обсессия%202023
 */
export function kinopoiskSearchUrl(title, year) {
  const query = [String(title ?? '').trim(), year].filter(Boolean).join(' ')
  return `${SITE}/index.php?kp_query=${encodeURIComponent(query)}`
}
