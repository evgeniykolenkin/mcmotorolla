import { gamesRepository } from './gamesRepository'
import { moviesRepository } from './moviesRepository'

/** Репозитории каталогов по ключу — чтобы админка и общие компоненты
 *  не импортировали каждый модуль отдельно. */
export const catalogRepositories = {
  games: gamesRepository,
  movies: moviesRepository
}
