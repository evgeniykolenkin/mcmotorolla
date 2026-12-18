import { catalogSortOptions } from '../config/catalogs'
import { naturalSortDir, useCatalog } from '../composables/useCatalog'

/**
 * Контекст каталога в адресной строке.
 *
 * Поиск и сортировка живут в модульном хранилище и переживают переходы внутри
 * SPA, но теряются при перезагрузке и не передаются ссылкой. Чтобы страница
 * карточки могла показать «рядом по подборке» в том же порядке, а «Назад»
 * возвращал к отфильтрованному списку, контекст дублируется в query:
 *
 *   /games?sort=rating&q=hades&dir=asc
 *
 * Дефолтные значения в адрес не пишем — обычный список остаётся чистым:
 * нет `sort` при «По дате добавления», нет `dir` при естественном для
 * выбранной сортировки направлении.
 */

/** Длиннее поисковый запрос в адресе не нужен: это защита от мусорных ссылок.
 *  Поле поиска ограничено тем же значением, чтобы адрес и состояние совпадали. */
export const CATALOG_SEARCH_MAX = 80

const SORT_DIRS = new Set(['asc', 'desc'])

function sortValues(catalog) {
  return new Set(catalogSortOptions(catalog).map((option) => option.value))
}

function firstString(value) {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : ''
}

/**
 * Читает контекст из query.
 * sort === null означает «в адресе сортировки нет» — хранилище не трогаем,
 * dir === null — направление возьмём естественное для выбранной сортировки.
 */
export function readCatalogContext(query, catalog) {
  const source = query ?? {}
  const rawSort = firstString(source.sort)
  const sort = sortValues(catalog).has(rawSort) ? rawSort : null
  const rawDir = firstString(source.dir)
  const dir = SORT_DIRS.has(rawDir) ? rawDir : null
  const search = firstString(source.q).trim().slice(0, CATALOG_SEARCH_MAX)

  return { sort, dir, search }
}

/** Состояние каталога → query для ссылок и router.replace. */
export function catalogContextQuery({
  search = '',
  sortBy = 'added',
  sortDir = naturalSortDir(sortBy)
} = {}) {
  const query = {}
  const trimmed = String(search ?? '').trim().slice(0, CATALOG_SEARCH_MAX)

  if (trimmed) query.q = trimmed
  if (sortBy && sortBy !== 'added') query.sort = sortBy
  // Направление пишем, только когда оно перевёрнуто относительно естественного
  // для этой сортировки: «обычный» список остаётся без лишних ключей.
  if (sortDir && sortDir !== naturalSortDir(sortBy)) query.dir = sortDir

  return query
}

/**
 * Применяет контекст из query к хранилищу каталога.
 *
 * Пустой query ничего не меняет: пользователь мог отфильтровать список, уйти
 * в карточку и вернуться — фильтр должен остаться. Если же в ссылке есть хотя
 * бы один ключ, применяем контекст целиком: «/games?sort=rating» означает
 * «покажи по оценке», даже если в памяти остался старый поиск.
 *
 * Возвращает true, если контекст был в query.
 */
export function applyCatalogContext(query, catalog) {
  const source = query ?? {}
  const hasContext =
    typeof source.sort === 'string' ||
    typeof source.q === 'string' ||
    typeof source.dir === 'string'
  if (!hasContext) return false

  const { sort, dir, search } = readCatalogContext(source, catalog)
  const store = useCatalog(catalog)

  const nextSort = sort ?? 'added'
  // Сначала порядок, потом направление: в адресе без `dir` это естественное
  // направление новой сортировки, а не оставшееся от прежней.
  const nextDir = dir ?? naturalSortDir(nextSort)
  if (store.sortBy.value !== nextSort) store.sortBy.value = nextSort
  if (store.sortDir.value !== nextDir) store.sortDir.value = nextDir
  if (store.search.value !== search) store.search.value = search

  return true
}
