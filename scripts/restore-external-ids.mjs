/**
 * Разовая утилита: возвращает потерянные steam_app_id (у игр) и tmdb_id
 * (у фильмов), а вместе с tmdb_id — и kinopoisk_id, если его не было.
 *
 * Зачем: раньше кнопка «Убрать» рядом с обложкой обнуляла внешний id записи,
 * и кнопка-ссылка на страницу игры в Steam пропадала после замены картинки.
 * В форме это исправлено, но у записей, сохранённых до исправления, id
 * в базе уже пустой — скрипт подбирает его заново по названию и году.
 *
 * Запуск (переменные Supabase и TMDB берутся из .env.local):
 *   npm run restore:ids                    # холостой прогон, только отчёт
 *   npm run restore:ids -- --apply         # записать найденные id
 *   npm run restore:ids -- --only=games    # только игры (или --only=movies)
 *   npm run restore:ids -- --help          # справка
 *
 * По умолчанию ничего не пишется. Записывается только единственное уверенное
 * совпадение по названию (и году, если он известен); неоднозначные и
 * ненайденные записи остаются как есть — их правят вручную в /admin.
 * Повторный запуск безопасен: строки с заполненным id не выбираются.
 *
 * Пароль владельца Supabase (RLS пускает к черновикам и update только его)
 * берётся из SUPABASE_OWNER_PASSWORD, а если переменной нет — спрашивается
 * скрытым вводом. В файлы пароль не записывается.
 */

import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { searchSteamGames, getSteamGame } from '../api/_steamClient.js'
import { searchTmdbMovies, getTmdbMovie } from '../api/_tmdbClient.js'
import { lookupKinopoiskId } from '../api/_kinopoiskClient.js'

const HELP = `Восстановление потерянных steam_app_id / tmdb_id

Использование:
  npm run restore:ids [-- --apply] [-- --only=games|movies] [-- --help]

Флаги:
  --apply         записать найденные id в Supabase (без флага — только отчёт)
  --only=games    обрабатывать только игры (steam_app_id)
  --only=movies   обрабатывать только фильмы (tmdb_id и kinopoisk_id)
  --help          эта справка

Переменные окружения:
  VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY   берутся из .env.local
  VITE_OWNER_EMAIL или SUPABASE_OWNER_EMAIL   email владельца
  SUPABASE_OWNER_PASSWORD                     пароль владельца (иначе спросим)
`

/** «The Witcher® 3: Wild Hunt» и «the witcher 3 wild hunt» — одно и то же. */
function normalizeTitle(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[™®©]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function yearEquals(expected, actual) {
  // Строго: год должен быть известен с обеих сторон и совпадать.
  return Boolean(expected) && Boolean(actual) && Number(expected) === Number(actual)
}

function parseArgs(argv) {
  const options = { apply: false, only: '', help: false }

  for (const arg of argv) {
    if (arg === '--apply') options.apply = true
    else if (arg === '--help' || arg === '-h') options.help = true
    else if (arg.startsWith('--only=')) {
      const value = arg.slice('--only='.length)
      if (value !== 'games' && value !== 'movies') {
        throw new Error(`Неизвестное значение ${arg}: допустимо --only=games или --only=movies`)
      }
      options.only = value
    } else {
      throw new Error(`Неизвестный аргумент: ${arg} (справка — --help)`)
    }
  }

  return options
}

async function askPassword() {
  if (!process.stdin.isTTY) {
    throw new Error(
      'Нет пароля владельца: задайте SUPABASE_OWNER_PASSWORD=... или запустите из терминала'
    )
  }

  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    const stdout = process.stdout
    let value = ''

    stdout.write('Пароль владельца Supabase: ')
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')

    const finish = (fn, arg) => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.removeListener('data', onData)
      stdout.write('\n')
      fn(arg)
    }

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') return finish(reject, new Error('Отменено'))
        if (ch === '\r' || ch === '\n') return finish(resolve, value)
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1)
          continue
        }
        value += ch
      }
    }

    stdin.on('data', onData)
  })
}

/** Подписи кандидатов для отчёта: «123 — Название (1999); 456 — Другое». */
function describeCandidates(candidates) {
  if (!candidates?.length) return ''
  return candidates
    .map((item) => `${item.id} — ${item.name}${item.year ? ` (${item.year})` : ''}`)
    .join('; ')
}

/** Год из деталей Steam; без года в записи детали не запрашиваем. */
async function steamReleaseYear(candidate, row) {
  if (!row.release_year) return null
  const details = await getSteamGame(candidate.id)
  return details.releaseYear
}

/** Год из деталей TMDB: в результатах поиска он есть не всегда. */
async function tmdbReleaseYear(candidate, row) {
  if (candidate.year || !row.release_year) return candidate.year
  const details = await getTmdbMovie(candidate.id, { env: process.env })
  return details.releaseYear
}

/**
 * Общий отбор: точное название, иначе вхождение, спорные — по году.
 * Уверенное совпадение — единственное точное название (год, когда известен
 * с обеих сторон, должен совпасть) или единственный кандидат с нужным годом.
 */
async function pickCandidate(candidates, wanted, row, releaseYearOf, source) {
  const exact = candidates.filter((item) => normalizeTitle(item.name) === wanted)

  if (exact.length === 1) {
    const actual = await releaseYearOf(exact[0], row)
    if (row.release_year && actual && !yearEquals(row.release_year, actual)) {
      return { status: 'ambiguous', candidates: exact, note: `год в ${source} — ${actual}` }
    }
    return { status: 'matched', id: exact[0].id, candidates: exact }
  }

  const pool = exact.length
    ? exact
    : candidates.filter((item) => {
        const name = normalizeTitle(item.name)
        return name.includes(wanted) || wanted.includes(name)
      })

  if (!pool.length) return { status: 'not_found', candidates }
  if (!row.release_year) return { status: 'ambiguous', candidates: pool }

  // Тёзки или похожие названия: без совпадения года решает владелец.
  const byYear = []
  for (const item of pool.slice(0, 5)) {
    const actual = await releaseYearOf(item, row)
    if (yearEquals(row.release_year, actual)) byYear.push(item)
  }

  if (byYear.length === 1) return { status: 'matched', id: byYear[0].id, candidates: byYear }
  return { status: 'ambiguous', candidates: byYear.length ? byYear : pool }
}

/**
 * Варианты запроса в Steam: магазин не находит ничего по строкам с тире
 * («Ведьмак 3: Дикая Охота — Обновлённое издание» → пусто), поэтому пробуем
 * исходное название, затем без тире, затем первую часть до «:» или тире.
 */
function steamQueries(title) {
  const raw = String(title ?? '').trim()
  if (!raw) return []

  const queries = [raw]
  const cleaned = raw.replace(/[-–—−]/g, ' ').replace(/\s+/g, ' ').trim()
  if (cleaned && cleaned !== raw) queries.push(cleaned)

  const head = raw.split(/\s*[:—–−-]\s*/)[0].trim()
  if (head.length >= 3) queries.push(head)

  return [...new Set(queries)]
}

async function searchSteamCandidates(title) {
  for (const query of steamQueries(title)) {
    const found = await searchSteamGames(query)
    if (found.length) {
      return found.map((item) => ({ id: item.appId, name: item.name }))
    }
  }
  return []
}

/** Ищет appid игры в Steam. */
async function matchSteamGame(row) {
  const wanted = normalizeTitle(row.title)
  if (!wanted) return { status: 'not_found', candidates: [] }

  const candidates = await searchSteamCandidates(row.title)
  if (!candidates.length) return { status: 'not_found', candidates: [] }

  return pickCandidate(candidates, wanted, row, steamReleaseYear, 'Steam')
}

/** Ищет TMDB id фильма. Логика та же: название, затем год. */
async function matchTmdbMovie(row) {
  const wanted = normalizeTitle(row.title)
  if (!wanted) return { status: 'not_found', candidates: [] }

  const found = await searchTmdbMovies(row.title, { env: process.env })
  const candidates = found.map((item) => ({ id: item.id, name: item.name, year: item.year }))
  if (!candidates.length) return { status: 'not_found', candidates: [] }

  return pickCandidate(candidates, wanted, row, tmdbReleaseYear, 'TMDB')
}

const INDENT = ' '.repeat(82)

function pad(value, width) {
  const text = String(value ?? '')
  return text.length >= width ? `${text} ` : text + ' '.repeat(width - text.length)
}

function clip(value, width) {
  const text = String(value ?? '')
  return text.length > width ? `${text.slice(0, width - 1)}…` : text
}

function printRow(kind, row, result) {
  const year = row.release_year ? String(row.release_year) : '—'
  const head =
    `${pad(kind, 6)}${pad(clip(row.slug, 27), 28)}` +
    `${pad(clip(row.title, 39), 40)}${pad(year, 5)}`

  if (result.status === 'matched') {
    const note = result.note ? ` (${result.note})` : ''
    console.log(`${head}→ ${pad(result.id, 8)}✓ совпало${note}`)
    if (result.kinopoiskId) console.log(`${INDENT}kinopoisk_id → ${result.kinopoiskId}`)
    return
  }

  const labels = {
    ambiguous: '? неоднозначно',
    not_found: '— не найдено',
    error: `! ошибка: ${result.note ?? ''}`
  }
  console.log(`${head}${labels[result.status] ?? result.status}`)

  if (result.status === 'ambiguous') {
    console.log(`${INDENT}кандидаты: ${describeCandidates(result.candidates)}`)
  } else if (result.status === 'not_found' && result.candidates?.length) {
    console.log(`${INDENT}похожие: ${describeCandidates(result.candidates)}`)
  }
}

async function loadGames(supabase) {
  const { data, error } = await supabase
    .from('games')
    .select('id, slug, title, release_year, steam_app_id')
    .is('steam_app_id', null)
    .order('title')

  if (error) throw new Error(`Не удалось прочитать games: ${error.message}`)
  return data ?? []
}

async function loadMovies(supabase) {
  const { data, error } = await supabase
    .from('movies')
    .select('id, slug, title, release_year, tmdb_id, kinopoisk_id')
    .is('tmdb_id', null)
    .order('title')

  if (error) throw new Error(`Не удалось прочитать movies: ${error.message}`)
  return data ?? []
}

async function processGames(supabase, options, summary) {
  const rows = await loadGames(supabase)
  console.log(`\nИгры без steam_app_id: ${rows.length}`)
  if (!rows.length) return

  for (const row of rows) {
    let result
    try {
      result = await matchSteamGame(row)
    } catch (error) {
      result = { status: 'error', note: error?.message ?? String(error) }
    }

    printRow('game', row, result)
    summary[result.status] = (summary[result.status] ?? 0) + 1

    if (result.status !== 'matched' || !options.apply) continue

    const { data, error } = await supabase
      .from('games')
      .update({ steam_app_id: result.id })
      .eq('id', row.id)
      .is('steam_app_id', null)
      .select('id')

    if (error || !data?.length) {
      console.log(`${INDENT}! не записалось: ${error?.message ?? 'строка не изменилась'}`)
      continue
    }
    summary.updated += 1
  }
}

async function processMovies(supabase, options, summary) {
  const rows = await loadMovies(supabase)
  console.log(`\nФильмы без tmdb_id: ${rows.length}`)
  if (!rows.length) return

  for (const row of rows) {
    let result
    try {
      result = await matchTmdbMovie(row)
    } catch (error) {
      result = { status: 'error', note: error?.message ?? String(error) }
    }

    // Kinopoisk id ищем только у уверенных совпадений — заодно показываем в отчёте.
    if (result.status === 'matched' && !row.kinopoisk_id) {
      try {
        const { kinopoiskId } = await lookupKinopoiskId(result.id)
        if (kinopoiskId) result.kinopoiskId = kinopoiskId
      } catch {
        // Wikidata молчит — не страшно: kinopoisk_id подставится при открытии формы.
      }
    }

    printRow('movie', row, result)
    summary[result.status] = (summary[result.status] ?? 0) + 1

    if (result.status !== 'matched' || !options.apply) continue

    const { data, error } = await supabase
      .from('movies')
      .update({ tmdb_id: result.id })
      .eq('id', row.id)
      .is('tmdb_id', null)
      .select('id')

    if (error || !data?.length) {
      console.log(`${INDENT}! не записалось: ${error?.message ?? 'строка не изменилась'}`)
      continue
    }
    summary.updated += 1

    if (result.kinopoiskId) {
      const kp = await supabase
        .from('movies')
        .update({ kinopoisk_id: result.kinopoiskId })
        .eq('id', row.id)
        .is('kinopoisk_id', null)
        .select('id')

      if (kp.error || !kp.data?.length) {
        const reason = kp.error?.message ?? 'строка не изменилась'
        console.log(`${INDENT}! kinopoisk_id не записался: ${reason}`)
      }
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (options.help) {
    console.log(HELP)
    return
  }

  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    throw new Error(
      'Не заданы VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY — запускайте через `npm run restore:ids` (он подключает .env.local)'
    )
  }

  const email = process.env.SUPABASE_OWNER_EMAIL || process.env.VITE_OWNER_EMAIL
  if (!email) throw new Error('Не задан email владельца: VITE_OWNER_EMAIL или SUPABASE_OWNER_EMAIL')

  const password = process.env.SUPABASE_OWNER_PASSWORD || (await askPassword())
  if (!password) throw new Error('Пустой пароль — войти не получится')

  const supabase = createClient(url, anonKey, { auth: { persistSession: false } })

  const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
  if (authError) throw new Error(`Вход владельца не удался: ${authError.message}`)

  console.log(
    options.apply ? 'Режим: ЗАПИСЬ (--apply)' : 'Режим: холостой прогон (ничего не записывается)'
  )

  const summary = { matched: 0, ambiguous: 0, not_found: 0, error: 0, updated: 0 }

  if (options.only !== 'movies') await processGames(supabase, options, summary)
  if (options.only !== 'games') {
    const tmdbReady = Boolean(
      String(process.env.TMDB_API_KEY ?? '').trim() ||
        String(process.env.TMDB_READ_ACCESS_TOKEN ?? process.env.TMDB_ACCESS_TOKEN ?? '').trim()
    )
    if (tmdbReady) {
      await processMovies(supabase, options, summary)
    } else {
      console.log(
        '\nФильмы пропущены: TMDB не настроен (добавьте TMDB_API_KEY или ' +
          'TMDB_READ_ACCESS_TOKEN в .env.local)'
      )
    }
  }

  console.log(
    `\nИтог: совпало ${summary.matched}, неоднозначно ${summary.ambiguous}, ` +
      `не найдено ${summary.not_found}, ошибок ${summary.error}` +
      (options.apply ? `, записано ${summary.updated}` : '')
  )
  if (!options.apply && summary.matched > 0) {
    console.log('Если отчёт верный — повторите с --apply, чтобы записать найденные id.')
  }

  await supabase.auth.signOut()
}

// Запускаемся только при прямом вызове: модуль можно импортировать в проверках.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`\nОшибка: ${error?.message ?? error}`)
    process.exitCode = 1
  })
}

export { normalizeTitle, parseArgs, matchSteamGame, matchTmdbMovie, printRow }
