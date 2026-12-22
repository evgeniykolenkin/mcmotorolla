const DECEMBER = 11
const JANUARY = 0
const SEASON_BOUNDARY_DAY = 15

/**
 * Год, к которому относится новогодний сезон 15 декабря — 15 января.
 *
 * Январь относится к сезону прошлого года: 10.01.2026 → сезон 2025.
 * Вне сезона возвращает `null`.
 */
export function getNewYearSeasonYear(date = new Date()) {
  const month = date.getMonth()
  const day = date.getDate()

  if (month === DECEMBER && day >= SEASON_BOUNDARY_DAY) {
    return date.getFullYear()
  }

  if (month === JANUARY && day <= SEASON_BOUNDARY_DAY) {
    return date.getFullYear() - 1
  }

  return null
}

/** Новогодний сезон активен с 15 декабря по 15 января включительно. */
export function isNewYearSeason(date = new Date()) {
  return getNewYearSeasonYear(date) !== null
}
