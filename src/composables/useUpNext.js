import { computed, unref } from 'vue'
import { sortCatalogItems, useCatalog } from './useCatalog'
import { catalogContextQuery } from '../utils/catalogContext'
import { buildUpNextRing } from '../utils/upNext'

/**
 * Подборка «Рядом по подборке» для страницы карточки.
 *
 * Соседи берутся из того же упорядоченного списка, что видит пользователь
 * в каталоге: сортировка и поиск уже применены, поэтому лента начинается
 * с текущей записи и замыкается по кругу — соседи есть и до, и после неё.
 *
 * Если текущая запись не попала в результаты поиска, поиск для подборки
 * отключаем — иначе «соседи по поиску» превратились бы в пустоту.
 */
function readValue(value) {
  return typeof value === 'function' ? value() : unref(value)
}

export function useUpNext(catalog, current) {
  const { publishedItems, filteredItems, search, sortBy, sortDir } = useCatalog(catalog)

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

    return (
      matched.value ??
      sortCatalogItems(publishedItems.value, sortBy.value, catalog, sortDir.value)
    )
  })

  // Кольцо подборки: текущая запись и все остальные по порядку, по кругу.
  const entries = computed(() => {
    const value = item.value
    const list = pool.value
    if (!value || !list.length) return []

    // Текущая запись — в пуле не всегда: при «кривой» ссылке поиск её отрезал.
    return buildUpNextRing(list, value.id)
  })

  const sortLabel = computed(() => catalog.sort?.[sortBy.value] ?? '')

  const scopeLabel = computed(() => {
    const query = search.value.trim()
    if (query && matched.value) return `Поиск: «${query}»`
    return sortLabel.value.toLowerCase()
  })

  // В подписи только срез подборки: число записей дублирует счётчик каталога.
  const subtitle = computed(() => (entries.value.length ? scopeLabel.value : ''))

  // В резервном режиме поиск ссылкам не передаём: карточки ленты его не проходили.
  const linkContext = computed(() =>
    catalogContextQuery({
      search: matched.value ? search.value : '',
      sortBy: sortBy.value,
      sortDir: sortDir.value
    })
  )

  const allLink = computed(() => ({
    name: catalog.routes.list,
    query: catalogContextQuery({
      search: search.value,
      sortBy: sortBy.value,
      sortDir: sortDir.value
    })
  }))

  return { entries, subtitle, linkContext, allLink }
}
