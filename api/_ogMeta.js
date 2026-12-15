/**
 * Мета-теги Open Graph для превью ссылок в Telegram, Discord, Twitter и т.п.
 *
 * Сайт — SPA: краулеры мессенджеров не исполняют JavaScript и видят только
 * `<head>` из index.html, поэтому у каждой карточки не было своих названия и
 * картинки. Vercel отправляет ботов на `/api/og` (rewrite с условием
 * user-agent в `vercel.json`), функция собирает HTML с `og:*`-тегами из
 * Supabase, а люди получают обычное приложение.
 *
 * Ключ Supabase — publishable: он и так лежит в клиентском бандле, а RLS сама
 * отдаёт анониму только опубликованные записи. Тот же код использует
 * dev-middleware в `vite.config.js`, поэтому запросы к Supabase живут здесь,
 * а не в `api/og.js`.
 */
import { isAllowedImageUrl } from './_imageProxy.js'

export const OG_KINDS = new Set(['game', 'movie'])

const FALLBACK_ORIGIN = 'https://mcmotorolla.vercel.app'
const SITE_NAME = 'mcmotorolla'
// Подпись сайта — та же, что <title> и og:title в index.html и site.title в
// src/config/site.js (там её ставит router.afterEach). Дублируется потому, что
// index.html статический, а функция на Vercel не тянет клиентский конфиг.
const SITE_TAGLINE = 'во что играл, что смотрел'
const SITE_TITLE = `${SITE_NAME} — ${SITE_TAGLINE}`
const DEFAULT_IMAGE = '/og.png'
const DEFAULT_DESCRIPTION = 'Дневник игр и фильмов: оценки от 1 до 10, заметки о прохождении и впечатления.'
const MAX_DESCRIPTION = 200
const TIMEOUT_MS = 8000
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i

/** 'game' | 'movie' — или null, если значение неизвестно. */
export function parseOgKind(value) {
  const kind = String(value ?? '').trim().toLowerCase()
  return OG_KINDS.has(kind) ? kind : null
}

/** slug из адреса: латиница, цифры и дефисы (как у slugify). */
export function isValidOgSlug(value) {
  const slug = String(value ?? '').trim()
  return slug.length > 0 && slug.length <= 120 && SLUG_PATTERN.test(slug)
}

/** Параметры запроса — или null, если kind/slug некорректны. */
export function parseOgParams(kind, slug) {
  const parsedKind = parseOgKind(kind)
  const parsedSlug = String(slug ?? '').trim()
  return parsedKind && isValidOgSlug(parsedSlug) ? { kind: parsedKind, slug: parsedSlug } : null
}

/** Экранирование для HTML-атрибутов и текста. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function truncate(value, limit) {
  const chars = Array.from(String(value ?? '').trim())
  if (chars.length <= limit) return chars.join('')
  return `${chars.slice(0, limit - 1).join('').trimEnd()}…`
}

/** 'example.com/path' → 'https://example.com' (без пути и слэша на конце). */
export function normalizeOrigin(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return FALLBACK_ORIGIN

  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    return `${url.protocol}//${url.host}`
  } catch {
    return FALLBACK_ORIGIN
  }
}

/**
 * Базовый адрес сайта из запроса.
 * На Vercel приходят `x-forwarded-host` / `x-forwarded-proto`, в dev-middleware —
 * обычный `host` без протокола, и тогда для localhost берём http.
 */
export function requestOrigin(request) {
  const headers = request?.headers ?? {}
  const pick = (name) => {
    const value = typeof headers.get === 'function' ? headers.get(name) : headers[name]
    return value === undefined || value === null ? '' : String(value).split(',')[0].trim()
  }

  const host = pick('x-forwarded-host') || pick('host')
  if (!host) return FALLBACK_ORIGIN

  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
  const proto = pick('x-forwarded-proto') || (isLocal ? 'http' : 'https')
  return normalizeOrigin(`${proto}://${host}`)
}

/** Путь страницы карточки — как в клиентском роутере. */
export function cardPath(kind, slug) {
  return `/${kind === 'game' ? 'games' : 'movies'}/${slug}`
}

/** Абсолютный адрес картинки: внешние CDN — через наш прокси, остальное как есть. */
function cardImageUrl(card, origin) {
  const fallback = `${origin}${DEFAULT_IMAGE}`
  const cover = String(card?.cover_url ?? '').trim()
  if (!cover) return fallback
  if (cover.startsWith('/')) return `${origin}${cover}`
  if (isAllowedImageUrl(cover)) return `${origin}/api/image?src=${encodeURIComponent(cover)}`
  if (/^https?:\/\//i.test(cover)) return cover
  return fallback
}

/** «CloverPit — 7/10 · mcmotorolla» */
export function ogTitle(card) {
  const title = String(card?.title ?? '').trim()
  if (!title) return SITE_TITLE

  const rating = Number(card?.rating)
  return Number.isFinite(rating) && rating > 0
    ? `${title} — ${rating}/10 · ${SITE_NAME}`
    : `${title} · ${SITE_NAME}`
}

/** Отзыв в одну строку, иначе платформа/режиссёр · жанр · год. */
export function ogDescription(card, kind) {
  const verdict = String(card?.verdict ?? '').trim()
  if (verdict) return truncate(verdict, MAX_DESCRIPTION)

  const parts =
    kind === 'game'
      ? [card?.platform, card?.genre, card?.release_year]
      : [card?.director, card?.genre, card?.release_year]

  const meta = parts
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' · ')

  return meta ? truncate(meta, MAX_DESCRIPTION) : DEFAULT_DESCRIPTION
}

/**
 * Карточка по slug — или null, если её нет, она не опубликована
 * или Supabase не настроен/не ответил.
 */
export async function fetchOgCard(kind, slug, { env = process.env, fetchImpl = fetch } = {}) {
  const baseUrl = String(env?.VITE_SUPABASE_URL ?? env?.SUPABASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '')
  const key = String(env?.VITE_SUPABASE_ANON_KEY ?? env?.SUPABASE_ANON_KEY ?? '').trim()
  if (!baseUrl || !key) return null

  const table = kind === 'game' ? 'games' : 'movies'
  const select =
    kind === 'game'
      ? 'slug,title,rating,platform,genre,release_year,cover_url,verdict'
      : 'slug,title,rating,director,genre,release_year,cover_url,verdict'

  const url = new URL(`${baseUrl}/rest/v1/${table}`)
  url.searchParams.set('slug', `eq.${slug}`)
  url.searchParams.set('published', 'eq.true')
  url.searchParams.set('select', select)
  url.searchParams.set('limit', '1')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetchImpl(url, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json'
      },
      signal: controller.signal
    })
    if (!response.ok) return null

    const rows = await response.json()
    const card = Array.isArray(rows) ? rows[0] : null
    return card && typeof card === 'object' ? card : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** HTML-обёртка с мета-тегами: её видят только краулеры соцсетей. */
export function renderOgHtml({ card = null, kind, slug, origin }) {
  const siteOrigin = normalizeOrigin(origin)
  const pageUrl = `${siteOrigin}${cardPath(kind, slug)}`
  const title = card ? ogTitle(card) : `Страница не найдена · ${SITE_NAME}`
  const description = card ? ogDescription(card, kind) : 'Карточка не найдена или снята с публикации.'
  const image = card ? cardImageUrl(card, siteOrigin) : `${siteOrigin}${DEFAULT_IMAGE}`
  const imageAlt = card
    ? `${String(card.title ?? '').trim()} — обложка`
    : SITE_TITLE

  return `<!doctype html>
<html lang="ru" class="p-dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#1a1a20" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(pageUrl)}" />
    <title>${escapeHtml(title)}</title>

    <meta property="og:type" content="${card ? 'article' : 'website'}" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:locale" content="ru_RU" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(pageUrl)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    <meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  </head>
  <body>
    <h1>${escapeHtml(card ? String(card.title ?? '').trim() : title)}</h1>
    <p>${escapeHtml(description)}</p>
    <p><a href="${escapeHtml(pageUrl)}">Открыть карточку на ${SITE_NAME}</a></p>
    <p><a href="${escapeHtml(siteOrigin)}">Все игры и фильмы</a></p>
  </body>
</html>
`
}
