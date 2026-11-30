import { catalogs } from '../config/catalogs'
import { createCatalogRepository } from './catalogRepository'

/**
 * Фасад данных игр. Остался отдельным модулем, чтобы существующие импорты
 * не менялись: внутри — общий репозиторий каталога.
 */
export { isSupabaseConfigured } from './supabaseClient'

export const gamesRepository = createCatalogRepository(catalogs.games)

