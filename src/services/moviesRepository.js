import { catalogs } from '../config/catalogs'
import { createCatalogRepository } from './catalogRepository'

/** Фасад данных фильмов — тот же общий CRUD, что у игр. */
export { isSupabaseConfigured } from './supabaseClient'

export const moviesRepository = createCatalogRepository(catalogs.movies)
