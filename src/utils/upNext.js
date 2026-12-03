/**
 * Кольцо «Рядом по подборке».
 *
 * Работает по уже отсортированному и отфильтрованному списку: возвращает весь
 * пул, начиная с текущей записи, — current, следующие по порядку и, замкнув
 * круг, предыдущие. В ленте это даёт бесконечную прокрутку в обе стороны:
 * после последней записи снова идёт первая.
 *
 * Текущая запись обязана быть в пуле: иначе кольцо пустое. Если записей меньше
 * min, лента не нужна — у единственной записи нет соседей.
 */
export const UP_NEXT_MIN = 2

export function buildUpNextRing(items, currentId, { min = UP_NEXT_MIN } = {}) {
  const list = Array.isArray(items) ? items : []
  if (!list.length || !currentId || list.length < min) return []

  const index = list.findIndex((item) => item.id === currentId)
  if (index === -1) return []

  return list
    .slice(index)
    .concat(list.slice(0, index))
    .map((item) => ({ item, isCurrent: item.id === currentId }))
}
