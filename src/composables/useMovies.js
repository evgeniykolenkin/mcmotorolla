import { catalogs } from '../config/catalogs'
import { useCatalog } from './useCatalog'

/** Фасад фильмов над общим ядром каталога. */
export function useMovies() {
  const store = useCatalog(catalogs.movies)

  return {
    movies: store.items,
    loading: store.loading,
    loaded: store.loaded,
    error: store.error,
    search: store.search,
    sortBy: store.sortBy,
    filteredMovies: store.filteredItems,
    allMovies: store.allItems,
    stats: store.stats,
    refresh: store.refresh,
    ensureLoaded: store.ensureLoaded,
    resetFilters: store.resetFilters,
    findMovieBySlug: store.findBySlug,
    saveMovie: store.save,
    deleteMovie: store.remove
  }
}
