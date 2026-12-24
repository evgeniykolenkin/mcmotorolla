import { uniqueSlug } from '../utils/slugify'
import { isSupabaseConfigured, supabase } from './supabaseClient'

/**
 * Общий репозиторий каталога.
 *
 * Компоненты работают с нормализованной записью, а конфиг каталога
 * (src/config/catalogs.js) объясняет, в какие колонки Supabase и поля
 * localStorage её раскладывать. Благодаря этому игры и фильмы используют
 * один и тот же CRUD, не зная о таблицах и snake_case.
 */

const LATENCY_MS = 160
const wait = (ms = LATENCY_MS) => new Promise((resolve) => setTimeout(resolve, ms))

function toText(value) {
  return value === null || value === undefined ? '' : String(value).trim()
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function toYear(value) {
  const year = Number(value)
  return Number.isFinite(year) && year >= 1888 && year <= 2100 ? Math.trunc(year) : null
}

function toExternalId(value) {
  const id = Number(value)
  return Number.isFinite(id) && id > 0 ? Math.trunc(id) : null
}

function isMissingColumn(error) {
  return /column .* does not exist/i.test(String(error?.message ?? ''))
}

/** Старые локальные записи игр имели поля completedAt/hours/platform/steamAppId. */
function normalizeStored(raw, config) {
  if (!raw || typeof raw !== 'object') return null

  const finishedAt =
    raw.finishedAt !== undefined ? raw.finishedAt : raw.completedAt ?? raw.watchedAt ?? null
  const duration =
    raw.duration !== undefined ? raw.duration : raw.hours ?? raw.runtimeMinutes ?? null
  const category =
    raw.category !== undefined ? raw.category : raw.platform ?? raw.director ?? ''
  const externalId =
    raw.externalId !== undefined ? raw.externalId : raw.steamAppId ?? raw.tmdbId ?? null

  return {
    ...raw,
    finishedAt,
    duration: toNumber(duration),
    category: toText(category),
    externalId: toExternalId(externalId),
    kinopoiskId: toExternalId(raw.kinopoiskId),
    releaseYear: toYear(raw.releaseYear),
    slug: toText(raw.slug),
    title: toText(raw.title),
    coverUrl: raw.coverUrl ?? null,
    genre: toText(raw.genre),
    rating: Number(raw.rating),
    verdict: toText(raw.verdict),
    review: toText(raw.review),
    status: raw.status ?? 'completed',
    published: raw.published !== false,
    createdAt: raw.createdAt ?? null,
    updatedAt: raw.updatedAt ?? null
  }
}

function createLocalRepository(config) {
  const legacyKeys = ['completedAt', 'hours', 'platform', 'steamAppId', 'watchedAt', 'runtimeMinutes', 'director', 'tmdbId']

  function writeStore(items) {
    localStorage.setItem(config.storageKey, JSON.stringify(items))
  }

  function readStore() {
    try {
      const raw = localStorage.getItem(config.storageKey)
      if (!raw) return []

      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []

      const hasLegacy = parsed.some((item) =>
        legacyKeys.some((key) => item && Object.prototype.hasOwnProperty.call(item, key))
      )
      const items = parsed.map((item) => normalizeStored(item, config)).filter(Boolean)
      if (hasLegacy) writeStore(items)
      return items
    } catch {
      return []
    }
  }

  function normalize(payload, previous = {}, items = []) {
    const now = new Date().toISOString()
    const title = toText(payload.title)

    return {
      id: previous.id ?? crypto.randomUUID(),
      title,
      // slug при редактировании не меняем — ссылки на запись остаются живыми
      slug: previous.slug ?? uniqueSlug(title, items),
      coverUrl: toText(payload.coverUrl) || null,
      category: toText(payload.category) || config.category.default,
      genre: toText(payload.genre),
      rating: Number(payload.rating),
      duration: toNumber(payload.duration),
      finishedAt: payload.finishedAt || null,
      verdict: toText(payload.verdict),
      review: toText(payload.review),
      status: payload.status ?? 'completed',
      published: payload.published !== false,
      releaseYear: toYear(payload.releaseYear),
      externalId: toExternalId(payload.externalId),
      kinopoiskId: toExternalId(payload.kinopoiskId),
      createdAt: previous.createdAt ?? now,
      updatedAt: now
    }
  }

  function compareByFinishedDesc(a, b) {
    const byDate = String(b.finishedAt || '').localeCompare(String(a.finishedAt || ''))
    if (byDate) return byDate
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  }

  return {
    async list() {
      await wait()
      return readStore().sort(compareByFinishedDesc)
    },

    async getBySlug(slug) {
      await wait()
      return readStore().find((item) => item.slug === slug) ?? null
    },

    async create(payload) {
      await wait()
      const items = readStore()
      const created = normalize(payload, {}, items)
      items.push(created)
      writeStore(items)
      return created
    },

    async update(id, payload) {
      await wait()
      const items = readStore()
      const index = items.findIndex((item) => item.id === id)
      if (index === -1) throw new Error('Запись не найдена')

      const updated = normalize({ ...items[index], ...payload, id }, items[index], items)
      items[index] = updated
      writeStore(items)
      return updated
    },

    async remove(id) {
      await wait()
      writeStore(readStore().filter((item) => item.id !== id))
    }
  }
}

function createSupabaseRepository(config) {
  const c = config.columns
  const table = config.table

  /** snake_case из БД → общая модель приложения. */
  function rowToItem(row) {
    return {
      id: row.id,
      title: row[c.title],
      slug: row[c.slug],
      coverUrl: row[c.coverUrl],
      category: toText(row[c.category]),
      genre: row[c.genre],
      rating: Number(row[c.rating]),
      duration: toNumber(row[c.duration]),
      finishedAt: row[c.finishedAt],
      verdict: row[c.verdict],
      review: row[c.review],
      status: row[c.status],
      published: row[c.published],
      releaseYear: toYear(row[c.releaseYear]),
      externalId: toExternalId(row[c.externalId]),
      // kinopoisk_id — необязательная колонка: до миграции 0009 её нет вовсе
      kinopoiskId: c.kinopoiskId ? toExternalId(row[c.kinopoiskId]) : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  }

  /** Общая модель приложения → snake_case для БД (только переданные поля). */
  function payloadToRow(payload) {
    const row = {}

    if (payload.title !== undefined) row[c.title] = toText(payload.title)
    if (payload.coverUrl !== undefined) row[c.coverUrl] = toText(payload.coverUrl) || null
    if (payload.category !== undefined) {
      row[c.category] = toText(payload.category) || config.category.default
    }
    if (payload.genre !== undefined) row[c.genre] = toText(payload.genre)
    if (payload.rating !== undefined) row[c.rating] = Number(payload.rating)
    if (payload.duration !== undefined) row[c.duration] = toNumber(payload.duration)
    if (payload.finishedAt !== undefined) row[c.finishedAt] = payload.finishedAt || null
    if (payload.verdict !== undefined) row[c.verdict] = toText(payload.verdict)
    if (payload.review !== undefined) row[c.review] = toText(payload.review)
    if (payload.status !== undefined) row[c.status] = payload.status
    if (payload.published !== undefined) row[c.published] = payload.published !== false
    if (payload.releaseYear !== undefined) row[c.releaseYear] = toYear(payload.releaseYear)
    if (payload.externalId !== undefined) row[c.externalId] = toExternalId(payload.externalId)
    if (payload.kinopoiskId !== undefined && c.kinopoiskId) {
      row[c.kinopoiskId] = toExternalId(payload.kinopoiskId)
    }

    return row
  }

  function withoutOptionalColumns(row) {
    const copy = { ...row }
    for (const key of config.optionalColumns ?? []) delete copy[key]
    return copy
  }

  function toError(error) {
    const message = String(error?.message ?? '')

    if (/relation .* does not exist|Could not find the table|schema cache/i.test(message)) {
      return new Error(
        `В базе данных нет таблицы «${table}» — выполните ${config.migration}`
      )
    }
    if (/row-level security/i.test(message)) {
      return new Error('Нет прав на изменение: войдите как владелец')
    }
    if (/duplicate key|unique constraint/i.test(message)) {
      return new Error('Запись с таким адресом уже существует')
    }
    if (/JWT|token is expired|session/i.test(message)) {
      return new Error('Сессия истекла — войдите заново')
    }
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
      return new Error('Нет связи с базой данных — проверьте интернет')
    }
    if (isMissingColumn(error)) {
      return new Error(
        `В базе данных не выполнена миграция полей — запустите ${config.migration}`
      )
    }

    return new Error(message || 'Ошибка базы данных')
  }

  async function nextSlug(title) {
    const { data, error } = await supabase.from(table).select('slug')
    if (error) throw toError(error)
    return uniqueSlug(title, data ?? [])
  }

  return {
    async list() {
      let result = await supabase
        .from(table)
        .select('*')
        .order(c.finishedAt, { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false })

      if (result.error && isMissingColumn(result.error)) {
        result = await supabase
          .from(table)
          .select('*')
          .order('updated_at', { ascending: false })
      }

      if (result.error) throw toError(result.error)
      return (result.data ?? []).map(rowToItem)
    },

    async getBySlug(slug) {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .eq('slug', slug)
        .maybeSingle()

      if (error) throw toError(error)
      return data ? rowToItem(data) : null
    },

    async create(payload) {
      const row = payloadToRow(payload)
      row.slug = await nextSlug(row[c.title])

      let result = await supabase.from(table).insert(row).select().single()

      if (result.error && isMissingColumn(result.error)) {
        result = await supabase
          .from(table)
          .insert(withoutOptionalColumns(row))
          .select()
          .single()
      }

      if (result.error) throw toError(result.error)
      return rowToItem(result.data)
    },

    async update(id, payload) {
      // slug при редактировании не меняем — ссылки на запись остаются живыми
      const row = payloadToRow(payload)

      let result = await supabase.from(table).update(row).eq('id', id).select().maybeSingle()

      if (result.error && isMissingColumn(result.error)) {
        result = await supabase
          .from(table)
          .update(withoutOptionalColumns(row))
          .eq('id', id)
          .select()
          .maybeSingle()
      }

      if (result.error) throw toError(result.error)
      if (!result.data) throw new Error('Запись не найдена или нет прав на изменение')
      return rowToItem(result.data)
    },

    async remove(id) {
      const { data, error } = await supabase.from(table).delete().eq('id', id).select('id')

      if (error) throw toError(error)
      if (!data?.length) throw new Error('Запись не найдена или нет прав на удаление')
    }
  }
}

/** Фасад, как раньше gamesRepository: локальный режим или Supabase. */
export function createCatalogRepository(config) {
  return isSupabaseConfigured
    ? createSupabaseRepository(config)
    : createLocalRepository(config)
}
