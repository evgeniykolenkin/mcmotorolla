/**
 * Вид каталога: сетка плиток или список строк.
 *
 * Один источник правды о ключе в браузере, виде по умолчанию и классе
 * контейнера карточек. Читают двое: страница каталога (`CatalogView.vue`) и её
 * скелетон (`CatalogPageSkeleton.vue`) — иначе, пока грузится раздел фильмов,
 * скелетон рисовал бы сетку, а приходил список, и секция прыгала бы.
 *
 * По умолчанию — список: плитки сетки на экран не помещались, а посетитель не
 * догадывался, что вид можно переключить. Сетка остаётся осознанным выбором:
 * если её включили вручную, она запоминается в браузере и не теряется —
 * поэтому версия ключа не поднималась.
 */

export const CATALOG_VIEW_DEFAULT = 'list'

/** Ключ localStorage: у каждого раздела свой (`games`, `movies`). */
export function catalogViewStorageKey(catalogKey) {
  return `mcmotorolla.${catalogKey}-view.v1`
}

/**
 * Сохранённый вид раздела. Всё, кроме явного `grid`, — список: так ключ
 * старого формата, пустое значение и приватный режим дают один и тот же вид.
 */
export function readCatalogViewMode(catalogKey) {
  try {
    return localStorage.getItem(catalogViewStorageKey(catalogKey)) === 'grid'
      ? 'grid'
      : CATALOG_VIEW_DEFAULT
  } catch {
    /* приватный режим — просто вид по умолчанию */
    return CATALOG_VIEW_DEFAULT
  }
}

/** Класс контейнера карточек: `.card-grid` и `.catalog-list` живут в base.css. */
export function catalogViewClass(viewMode) {
  return viewMode === 'list' ? 'catalog-list' : 'card-grid'
}
