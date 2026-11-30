import { catalogs } from '../config/catalogs'
import { useCatalog } from './useCatalog'

/**
 * Совместимый фасад игр над общим ядром каталога.
 * Новые компоненты используют useCatalog(catalogs.games); старые имена
 * (games, filteredGames, allGames, saveGame) сохранены для плавного перехода.
 */
export function useGames() {
  const store = useCatalog(catalogs.games)

  return {
    ALL_PLATFORMS: store.ALL_CATEGORIES,
    games: store.items,
    loading: store.loading,
    loaded: store.loaded,
    error: store.error,
    search: store.search,
    sortBy: store.sortBy,
    platform: store.category,
    platforms: store.categories,
    filteredGames: store.filteredItems,
    allGames: store.allItems,
    stats: store.stats,
    refresh: store.refresh,
    ensureLoaded: store.ensureLoaded,
    resetFilters: store.resetFilters,
    findGameBySlug: store.findBySlug,
    saveGame: store.save,
    deleteGame: store.remove
  }
}
