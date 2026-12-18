import { computed, ref } from 'vue'
import { catalogs } from '../config/catalogs'
import { catalogRepositories } from '../services/catalogRegistry'
import { buildSearchEntry, searchTier } from '../utils/searchMatch'

/**
 * Состояние одного каталога: список, поиск, сортировка и CRUD.
 *
 * Хранилище модульное и создаётся один раз на каталог — главная, карточки,
 * статистика и админка видят одни и те же данные. Игры и фильмы используют
 * этот composable с разными конфигами.
 */

const ALL_CATEGORIES = 'all'
const stores = new Map()

/**
 * Направление сортировки по умолчанию для каждого порядка.
 *
 * У дат и оценки «естественно» сначала новые и высокие, у названия — по
 * алфавиту, у статуса — по порядку в `statusOptions` (пройдено → брошено).
 * Кнопка направления в панели переворачивает этот порядок, а смена самой
 * сортировки возвращает направление к естественному: выбрав «По названию»
 * после перевёрнутой «По оценке», пользователь ждёт обычный алфавит.
 */
export function naturalSortDir(sortBy) {
  return sortBy === 'title' || sortBy === 'status' ? 'asc' : 'desc'
}

function createSorters(catalog) {
  const statusOptions = catalog.statusOptions ?? []

  function statusRank(item) {
    const index = statusOptions.findIndex(
      (option) => option.value === (item.status || 'completed')
    )
    return index === -1 ? statusOptions.length : index
  }

  /**
   * Сравнение по дате: в естественном порядке новые сверху, reverse — старые.
   * Запись без даты остаётся в конце при любом направлении: пустое значение
   * не «самое старое» и не «самое новое», ему не место в начале списка.
   */
  function byDate(a, b, field, reverse) {
    const left = String(a[field] || '')
    const right = String(b[field] || '')
    if (!left || !right) return left === right ? 0 : left ? -1 : 1
    const order = right.localeCompare(left)
    return reverse ? -order : order
  }

  function byRecent(a, b, reverse) {
    return byDate(a, b, 'finishedAt', reverse) || byDate(a, b, 'updatedAt', reverse)
  }

  function byCreated(a, b, reverse) {
    return byDate(a, b, 'createdAt', reverse) || byRecent(a, b, reverse)
  }

  function byStatus(a, b, reverse) {
    const left = statusRank(a)
    const right = statusRank(b)
    const knownLeft = left < statusOptions.length
    const knownRight = right < statusOptions.length
    // Неизвестный статус не переворачиваем: он всегда в конце.
    if (!knownLeft || !knownRight) {
      if (knownLeft === knownRight) return byRecent(a, b, reverse)
      return knownLeft ? -1 : 1
    }
    const order = left - right
    return (reverse ? -order : order) || byRecent(a, b, reverse)
  }

  return {
    added: byCreated,
    recent: byRecent,
    rating: (a, b, reverse) => {
      const order = b.rating - a.rating
      return (reverse ? -order : order) || byRecent(a, b, reverse)
    },
    title: (a, b, reverse) => {
      const order = a.title.localeCompare(b.title, 'ru')
      return reverse ? -order : order
    },
    status: byStatus
  }
}

/**
 * Компаратор выбранной сортировки с учётом направления: компараторы выше
 * заданы в естественном порядке, обратное направление переворачивает их.
 */
function directedSorter(sorters, sortBy, sortDir) {
  const sorter = sorters[sortBy] ?? sorters.recent
  const reverse = sortDir !== naturalSortDir(sortBy)
  return (a, b) => sorter(a, b, reverse)
}

/**
 * Сортировка произвольного списка тем же порядком, что и в каталоге.
 * Нужна страницам, которые строят подборку из своего пула записей
 * (например, лента «Рядом по подборке» на карточке).
 */
export function sortCatalogItems(items, sortBy, catalog, sortDir = naturalSortDir(sortBy)) {
  const sorters = createSorters(catalog)
  return [...items].sort(directedSorter(sorters, sortBy, sortDir))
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
  // Направление сортировки: естественное для выбранного порядка, кнопка
  // в панели фильтров его переворачивает.
  const sortDir = ref(naturalSortDir('added'))
  // Фильтр категории пока скрыт в интерфейсе, но логика общая для каталогов
  const category = ref(ALL_CATEGORIES)

  const sorters = createSorters(catalog)

  /**
   * Сортировка для селекта: смена порядка возвращает направление к
   * естественному для него. Отдельным сеттером, а не watch — контекст из
   * адреса (`applyCatalogContext`) ставит sortBy и sortDir парой, и отложенный
   * наблюдатель перетёр бы пришедшее из ссылки направление.
   */
  const sortByModel = computed({
    get: () => sortBy.value,
    set: (value) => {
      sortBy.value = value
      sortDir.value = naturalSortDir(value)
    }
  })

  function toggleSortDir() {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  }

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

  // Заготовки для поиска: транслитерация и аббревиатуры считаются один раз
  // на запись, а не на каждое нажатие клавиши в поле поиска.
  const searchEntries = computed(() => {
    const map = new Map()
    for (const item of publishedItems.value) map.set(item, buildSearchEntry(item))
    return map
  })

  const filteredItems = computed(() => {
    const query = search.value.trim()
    const sorter = directedSorter(sorters, sortBy.value, sortDir.value)
    const matched = []

    for (const item of publishedItems.value) {
      if (category.value !== ALL_CATEGORIES && item.category !== category.value) continue

      if (!query) {
        matched.push({ item, tier: 0 })
        continue
      }

      const entry = searchEntries.value.get(item) ?? buildSearchEntry(item)
      const tier = searchTier(entry, query)
      if (tier !== null) matched.push({ item, tier })
    }

    // При поиске выше точные совпадения, ниже транслит и нечёткие слова;
    // внутри группы — выбранная сортировка (с учётом направления), а сами
    // группы точности направление не переворачивает. Без запроса всех уровень 0.
    return matched
      .sort((a, b) => a.tier - b.tier || sorter(a.item, b.item))
      .map(({ item }) => item)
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

    return {
      count,
      completed,
      dropped,
      duration: Math.round(duration * 10) / 10
    }
  })

  function resetFilters() {
    search.value = ''
    category.value = ALL_CATEGORIES
    sortByModel.value = 'added'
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
    sortByModel,
    sortDir,
    toggleSortDir,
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
