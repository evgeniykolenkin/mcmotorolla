import { computed, ref } from 'vue'
import { catalogs } from '../config/catalogs'
import { catalogRepositories } from '../services/catalogRegistry'

/**
 * Состояние одного каталога: список, поиск, сортировка и CRUD.
 *
 * Хранилище модульное и создаётся один раз на каталог — главная, карточки,
 * статистика и админка видят одни и те же данные. Игры и фильмы используют
 * этот composable с разными конфигами.
 */

const ALL_CATEGORIES = 'all'
const stores = new Map()

function statusRank(item, catalog) {
  const options = catalog.statusOptions ?? []
  const index = options.findIndex((option) => option.value === (item.status || 'completed'))
  return index === -1 ? options.length : index
}

function createSorters(catalog) {
  function byRecent(a, b) {
    const byDate = String(b.finishedAt || '').localeCompare(String(a.finishedAt || ''))
    if (byDate) return byDate
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  }

  function byCreated(a, b) {
    const byDate = String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    if (byDate) return byDate
    return byRecent(a, b)
  }

  return {
    added: byCreated,
    recent: byRecent,
    rating: (a, b) => b.rating - a.rating || byRecent(a, b),
    title: (a, b) => a.title.localeCompare(b.title, 'ru'),
    status: (a, b) =>
      statusRank(a, catalog) - statusRank(b, catalog) || byRecent(a, b)
  }
}

/**
 * Сортировка произвольного списка тем же порядком, что и в каталоге.
 * Нужна страницам, которые строят подборку из своего пула записей
 * (например, лента «Рядом по подборке» на карточке).
 */
export function sortCatalogItems(items, sortBy, catalog) {
  const sorters = createSorters(catalog)
  return [...items].sort(sorters[sortBy] ?? sorters.recent)
}

function createStore(catalog) {
  const repository = catalogRepositories[catalog.key]
  const items = ref([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref(null)
  // id записи, которая публикуется прямо сейчас: кнопка в подробном просмотре
  // показывает loading и не даёт нажать второй раз.
  const publishingId = ref(null)

  const search = ref('')
  const sortBy = ref('added')
  // Фильтр категории пока скрыт в интерфейсе, но логика общая для каталогов
  const category = ref(ALL_CATEGORIES)

  const sorters = createSorters(catalog)

  // Номер последнего запроса: медленный ответ не должен перетирать свежий.
  let requestId = 0

  async function refresh() {
    const id = ++requestId
    loading.value = true
    error.value = null

    try {
      const result = await repository.list()

      if (id !== requestId) return

      items.value = result
      loaded.value = true
    } catch (err) {
      if (id !== requestId) return
      error.value = err?.message ?? 'Не удалось загрузить каталог'
    } finally {
      if (id === requestId) loading.value = false
    }
  }

  function ensureLoaded() {
    if (!loaded.value && !loading.value) refresh()
  }

  const categories = computed(() => {
    const unique = new Set(items.value.map((item) => item.category).filter(Boolean))
    return [...unique].sort((a, b) => a.localeCompare(b, 'ru'))
  })

  const publishedItems = computed(() =>
    items.value.filter((item) => item.published)
  )

  const filteredItems = computed(() => {
    const query = search.value.trim().toLowerCase()

    return publishedItems.value
      .filter((item) => {
        if (category.value !== ALL_CATEGORIES && item.category !== category.value) return false
        if (!query) return true

        return [item.title, item.genre, item.verdict, item.category]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(query))
      })
      .sort(sorters[sortBy.value] ?? sorters.recent)
  })

  // В админке — по дате просмотра/прохождения: записи без даты в конце.
  const allItems = computed(() => sortCatalogItems(items.value, 'recent', catalog))

  const stats = computed(() => {
    const published = publishedItems.value
    const count = published.length
    const completed = published.filter(
      (item) => (item.status || 'completed') === 'completed'
    ).length
    const dropped = published.filter((item) => item.status === 'dropped').length
    const duration = published.reduce(
      (sum, item) => sum + (Number(item.duration) || 0),
      0
    )
    const average = count
      ? published.reduce((sum, item) => sum + (Number(item.rating) || 0), 0) / count
      : 0

    return {
      count,
      completed,
      dropped,
      duration: Math.round(duration * 10) / 10,
      average: count ? average.toFixed(1).replace('.', ',') : '—'
    }
  })

  function resetFilters() {
    search.value = ''
    category.value = ALL_CATEGORIES
    sortBy.value = 'added'
  }

  function findBySlug(slug) {
    return items.value.find((item) => item.slug === slug) ?? null
  }

  async function save(payload) {
    const saved = payload.id
      ? await repository.update(payload.id, payload)
      : await repository.create(payload)

    const index = items.value.findIndex((item) => item.id === saved.id)
    if (index === -1) items.value.push(saved)
    else items.value[index] = saved

    return saved
  }

  async function remove(id) {
    await repository.remove(id)
    items.value = items.value.filter((item) => item.id !== id)
  }

  /**
   * Публикация и снятие с публикации одним движением: в БД уходит только
   * published. Возвращает сохранённую запись — стор уже обновлён, поэтому
   * страница перерисовывается сама (бейдж «Черновик» и кнопки исчезают).
   */
  async function setPublished(id, published) {
    if (!id) throw new Error('Запись не найдена')

    publishingId.value = id
    try {
      const saved = await repository.update(id, { published })
      const index = items.value.findIndex((item) => item.id === saved.id)
      if (index === -1) items.value.push(saved)
      else items.value[index] = saved
      return saved
    } finally {
      publishingId.value = null
    }
  }

  function publish(id) {
    return setPublished(id, true)
  }

  function unpublish(id) {
    return setPublished(id, false)
  }

  return {
    catalog,
    ALL_CATEGORIES,
    items,
    loading,
    loaded,
    error,
    search,
    sortBy,
    category,
    categories,
    publishedItems,
    filteredItems,
    allItems,
    stats,
    refresh,
    ensureLoaded,
    resetFilters,
    findBySlug,
    save,
    setPublished,
    publish,
    unpublish,
    publishingId,
    remove
  }
}

export function useCatalog(catalogOrKey) {
  const catalog =
    typeof catalogOrKey === 'string'
      ? catalogs[catalogOrKey] ?? catalogs.games
      : catalogOrKey

  if (!catalog?.key) throw new Error('Неизвестный каталог')

  if (!stores.has(catalog.key)) stores.set(catalog.key, createStore(catalog))
  return stores.get(catalog.key)
}
