import { computed, unref } from 'vue'
import { sortCatalogItems, useCatalog } from './useCatalog'
import { catalogContextQuery } from '../utils/catalogContext'
import { selectUpNext } from '../utils/upNext'

/**
 * Подборка «Дальше по подборке» для страницы карточки.
 *
 * Соседи берутся из того же упорядоченного списка, что видит пользователь
 * в каталоге: сортировка и поиск уже применены, поэтому «По оценке» даёт
 * следующие по оценке, а поиск — следующие результаты.
 *
 * Если текущая запись не попала в результаты поиска, поиск для подборки
 * отключаем — иначе «соседи по поиску» превратились бы в пустоту.
 */
function readValue(value) {
  return typeof value === 'function' ? value() : unref(value)
}

export function useUpNext(catalog, current) {
  const { publishedItems, filteredItems, search, sortBy } = useCatalog(catalog)

  const item = computed(() => readValue(current) ?? null)

  // Поиск оставляем, только если текущая запись сама попала в результаты:
  // иначе «соседи по поиску» превратились бы в пустоту.
  const matched = computed(() => {
    const value = item.value
    if (!value) return null

    return filteredItems.value.some((entry) => entry.id === value.id)
      ? filteredItems.value
      : null
  })

  const pool = computed(() => {
    const value = item.value
    if (!value?.published) return []

    return matched.value ?? sortCatalogItems(publishedItems.value, sortBy.value, catalog)
  })

  const items = computed(() => {
    const value = item.value
    const list = pool.value
    if (!value || !list.length) return []

    // Текущая запись — в пуле не всегда: при «кривой» ссылке поиск её отрезал.
    return selectUpNext(list, value.id)
  })

  const sortLabel = computed(() => catalog.sort?.[sortBy.value] ?? '')

  const scopeLabel = computed(() => {
    const query = search.value.trim()
    if (query && matched.value) return `Поиск: «${query}»`
    return sortLabel.value.toLowerCase()
  })

  const subtitle = computed(() => {
    if (!items.value.length) return ''

    return [scopeLabel.value, String(pool.value.length)].filter(Boolean).join(' · ')
  })

  // В резервном режиме поиск ссылкам не передаём: карточки ленты его не проходили.
  const linkContext = computed(() =>
    catalogContextQuery({
      search: matched.value ? search.value : '',
      sortBy: sortBy.value
    })
  )

  const allLink = computed(() => ({
    name: catalog.routes.list,
    query: catalogContextQuery({ search: search.value, sortBy: sortBy.value })
  }))

  return { items, subtitle, linkContext, allLink }
}
