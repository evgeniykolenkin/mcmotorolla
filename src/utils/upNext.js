/**
 * Выбор окна для ленты «Рядом по подборке».
 *
 * Работает по уже отсортированному и отфильтрованному списку: текущая запись
 * встаёт в середину, вокруг неё — по половине limit соседей слева и справа
 * в том же порядке. Края замыкаются: у первой записи «предыдущие» — последние
 * из пула, поэтому подборка бесконечна в обе стороны, а текущая и дубли
 * исключены.
 *
 * Если записей в пуле меньше min, возвращаем пустой массив: у единственной
 * записи нет соседей, а лента из одной карточки выглядит случайной.
 */
export const UP_NEXT_LIMIT = 5
export const UP_NEXT_MIN = 2

export function selectUpNextWindow(
  items,
  currentId,
  { limit = UP_NEXT_LIMIT, min = UP_NEXT_MIN } = {}
) {
  const list = Array.isArray(items) ? items : []
  if (!list.length || !currentId || list.length < min) return []

  const index = list.findIndex((item) => item.id === currentId)
  // Лента без центра бессмысленна: текущая запись должна быть в пуле.
  if (index === -1) return []

  const half = Math.floor(limit / 2)
  const prev = []
  const next = []
  const taken = new Set([currentId])

  for (let step = 1; step <= list.length; step += 1) {
    if (prev.length >= half && next.length >= half) break

    // unshift держит порядок слева-направо: сначала дальний сосед.
    if (prev.length < half) {
      const item = list[(index - step + list.length) % list.length]
      if (!taken.has(item.id)) {
        prev.unshift({ item, isCurrent: false })
        taken.add(item.id)
      }
    }

    if (next.length < half) {
      const item = list[(index + step) % list.length]
      if (!taken.has(item.id)) {
        next.push({ item, isCurrent: false })
        taken.add(item.id)
      }
    }
  }

  const entries = [...prev, { item: list[index], isCurrent: true }, ...next]

  return entries.length >= Math.min(min, limit) ? entries : []
}
