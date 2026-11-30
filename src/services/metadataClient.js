import { searchSteamGames, getSteamGame } from './steamClient'
import { searchTmdbMovies, getTmdbMovie } from './tmdbClient'

/**
 * Единый клиент метаданных для формы каталога.
 * Steam и TMDB возвращают разные структуры — здесь они приводятся
 * к одному виду: id, name, image, subtitle для подсказок и
 * title, coverUrl, genre, releaseYear, category, externalId для формы.
 */

async function searchSteam(query, options) {
  const results = await searchSteamGames(query, options)
  return results.map((item) => ({
    id: item.appId,
    name: item.name,
    image: item.image,
    subtitle: item.metacritic ? `Metacritic ${item.metacritic}` : ''
  }))
}

async function getSteam(id, options) {
  const game = await getSteamGame(id, options)
  return {
    title: game.title,
    coverUrl: game.coverUrl,
    genre: game.genre,
    releaseYear: game.releaseYear,
    category: '',
    externalId: game.appId
  }
}

async function searchTmdb(query, options) {
  const results = await searchTmdbMovies(query, options)
  return results.map((item) => ({
    id: item.id,
    name: item.name,
    image: item.image,
    subtitle: item.year ? String(item.year) : ''
  }))
}

async function getTmdb(id, options) {
  const movie = await getTmdbMovie(id, options)
  return {
    title: movie.title,
    coverUrl: movie.coverUrl,
    genre: movie.genre,
    releaseYear: movie.releaseYear,
    duration: movie.runtime,
    category: movie.director,
    externalId: movie.id
  }
}

export function searchMetadata(provider, query, options = {}) {
  if (provider === 'tmdb') return searchTmdb(query, options)
  return searchSteam(query, options)
}

export function getMetadata(provider, id, options = {}) {
  if (provider === 'tmdb') return getTmdb(id, options)
  return getSteam(id, options)
}
