/**
 * Выбор соседей для ленты «Дальше по подборке».
 *
 * Работает по уже отсортированному и отфильтрованному списку: берём записи
 * после текущей, при нехватке добираем с начала, текущую и дубли исключаем.
 * Если кандидатов меньше min, возвращаем пустой массив — лента из одной
 * карточки выглядит случайной.
 */
export const UP_NEXT_LIMIT = 5
export const UP_NEXT_MIN = 2

export function selectUpNext(
  items,
  currentId,
  { limit = UP_NEXT_LIMIT, min = UP_NEXT_MIN } = {}
) {
  const list = Array.isArray(items) ? items : []
  if (!list.length || !currentId) return []

  const index = list.findIndex((item) => item.id === currentId)
  const ordered =
    index === -1 ? list : [...list.slice(index + 1), ...list.slice(0, index)]

  const result = ordered.filter((item) => item.id !== currentId).slice(0, limit)

  return result.length >= min ? result : []
}
