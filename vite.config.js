import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { getSteamGame, searchSteamGames, SteamError } from './api/_steamClient.js'
import { getTmdbMovie, searchTmdbMovies, TmdbError } from './api/_tmdbClient.js'
import { fetchProxiedImage, ImageProxyError } from './api/_imageProxy.js'
import { KinopoiskError, lookupKinopoiskId } from './api/_kinopoiskClient.js'
import { fetchOgCard, parseOgParams, renderOgHtml, requestOrigin } from './api/_ogMeta.js'

/**
 * Некоторые CDN и API недоступны из локальной сети (в РФ рвётся соединение
 * с image.tmdb.org и api.themoviedb.org). Тогда dev-middleware повторяет запрос
 * через прод-деплой, где доступ есть. Адрес задаётся в .env.local:
 *   DEV_API_FALLBACK=https://mcmotorolla.vercel.app
 */
function devFallbackOrigin(env) {
  return String(env?.DEV_API_FALLBACK ?? '').trim().replace(/\/+$/, '')
}

/** Повтор JSON-запроса через прод-функцию. null — если фолбэк не сработал. */
async function fetchFallbackJson(origin, path) {
  if (!origin) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)

  try {
    const response = await fetch(`${origin}${path}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Повтор запроса картинки через прод-прокси. null — если фолбэк не сработал. */
async function fetchFallbackImage(origin, src) {
  if (!origin) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)

  try {
    const response = await fetch(`${origin}/api/image?src=${encodeURIComponent(src)}`, {
      signal: controller.signal
    })
    const contentType = String(response.headers.get('content-type') ?? '')
    if (!response.ok || !contentType.startsWith('image/')) return null

    return { body: new Uint8Array(await response.arrayBuffer()), contentType }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * В `npm run dev` Vercel-функции не запускаются, поэтому /api/steam
 * обслуживает этот middleware — через тот же клиент api/_steamClient.js.
 */
function steamDevApi() {
  return {
    name: 'steam-dev-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = request.url ?? ''
        if (!requestUrl.startsWith('/api/steam')) {
          next()
          return
        }

        const url = new URL(requestUrl, 'http://localhost')
        const action = url.searchParams.get('action')

        const send = (status, payload) => {
          response.statusCode = status
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(JSON.stringify(payload))
        }

        try {
          if (action === 'search') {
            const query = (url.searchParams.get('q') ?? '').trim()
            if (query.length < 2) {
              send(400, { error: 'Введите минимум 2 символа' })
              return
            }
            send(200, { results: await searchSteamGames(query) })
            return
          }

          if (action === 'game') {
            send(200, { game: await getSteamGame(url.searchParams.get('appid')) })
            return
          }

          send(400, { error: 'Неизвестное действие: ожидается search или game' })
        } catch (error) {
          const status = error instanceof SteamError ? error.status : 502
          send(status, { error: error?.message ?? 'Steam недоступен' })
        }
      })
    }
  }
}

/**
 * В `npm run dev` Vercel-функции не запускаются, поэтому /api/tmdb
 * обслуживает этот middleware. env приходит из loadEnv — ключ TMDB
 * остаётся на сервере и не попадает в клиентский бандл.
 */
function tmdbDevApi(env) {
  const fallbackOrigin = devFallbackOrigin(env)

  return {
    name: 'tmdb-dev-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = request.url ?? ''
        if (!requestUrl.startsWith('/api/tmdb')) {
          next()
          return
        }

        const url = new URL(requestUrl, 'http://localhost')
        const action = url.searchParams.get('action')

        const send = (status, payload) => {
          response.statusCode = status
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(JSON.stringify(payload))
        }

        try {
          if (action === 'search') {
            const query = (url.searchParams.get('q') ?? '').trim()
            if (query.length < 2) {
              send(400, { error: 'Введите минимум 2 символа' })
              return
            }
            send(200, { results: await searchTmdbMovies(query, { env }) })
            return
          }

          if (action === 'movie') {
            send(200, { movie: await getTmdbMovie(url.searchParams.get('id'), { env }) })
            return
          }

          send(400, { error: 'Неизвестное действие: ожидается search или movie' })
        } catch (error) {
          // Локальная сеть может блокировать api.themoviedb.org — повторяем через прод
          const fallback = await fetchFallbackJson(fallbackOrigin, requestUrl)
          if (fallback) {
            send(200, fallback)
            return
          }

          const status = error instanceof TmdbError ? error.status : 502
          send(status, { error: error?.message ?? 'TMDB недоступен' })
        }
      })
    }
  }
}

/**
 * В `npm run dev` /api/image обслуживает этот middleware — те же правила,
 * что у Vercel-функции api/image.js. Если внешний CDN недоступен из локальной
 * сети (image.tmdb.org в РФ), запрос повторяется через прод-прокси.
 */
function imageDevApi(env) {
  const fallbackOrigin = devFallbackOrigin(env)

  return {
    name: 'image-dev-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = request.url ?? ''
        const path = requestUrl.split('?')[0]
        if (path !== '/api/image') {
          next()
          return
        }

        const url = new URL(requestUrl, 'http://localhost')
        const src = url.searchParams.get('src') ?? ''

        const sendImage = ({ body, contentType }) => {
          response.statusCode = 200
          response.setHeader('Content-Type', contentType)
          response.setHeader('Content-Length', body.byteLength)
          // В dev не кешируем: иначе битый ответ (например, заглушка «1×1»
          // от временного фолбэка) залипает в браузере навсегда и потом
          // копируется в Storage вместо настоящей афиши.
          // immutable с годовым max-age — только на проде, за CDN Vercel.
          response.setHeader('Cache-Control', 'no-store')
          response.setHeader('X-Content-Type-Options', 'nosniff')
          response.end(Buffer.from(body))
        }

        const sendError = (status, message) => {
          response.statusCode = status
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(JSON.stringify({ error: message }))
        }

        try {
          sendImage(await fetchProxiedImage(src))
          return
        } catch (error) {
          // Фолбэк имеет смысл только для сетевых сбоев: адрес не разрешён (403),
          // пустой src (400) или слишком большой файл (413) — это ошибки запроса.
          const canFallback =
            !(error instanceof ImageProxyError) || error.status === 502 || error.status === 504

          if (!canFallback) {
            sendError(
              error instanceof ImageProxyError ? error.status : 400,
              error?.message ?? 'Некорректный адрес картинки'
            )
            return
          }

          const fallback = await fetchFallbackImage(fallbackOrigin, src)
          if (fallback) {
            sendImage(fallback)
            return
          }

          sendError(
            error instanceof ImageProxyError ? error.status : 502,
            error?.message ?? 'Не удалось получить картинку'
          )
        }
      })
    }
  }
}

/**
 * В `npm run dev` /api/kinopoisk обслуживает этот middleware: Kinopoisk id
 * ищется по TMDB id через Wikidata. Если локальная сеть не пускает
 * query.wikidata.org, запрос повторяется через прод (DEV_API_FALLBACK).
 */
function kinopoiskDevApi(env) {
  const fallbackOrigin = devFallbackOrigin(env)

  return {
    name: 'kinopoisk-dev-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = request.url ?? ''
        const path = requestUrl.split('?')[0]
        if (path !== '/api/kinopoisk') {
          next()
          return
        }

        const url = new URL(requestUrl, 'http://localhost')

        const send = (status, payload) => {
          response.statusCode = status
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(JSON.stringify(payload))
        }

        try {
          const { kinopoiskId } = await lookupKinopoiskId(url.searchParams.get('tmdbId'))
          send(200, { kinopoiskId })
        } catch (error) {
          const fallback = await fetchFallbackJson(fallbackOrigin, requestUrl)
          if (fallback) {
            send(200, fallback)
            return
          }

          const status = error instanceof KinopoiskError ? error.status : 502
          send(status, { error: error?.message ?? 'Не удалось найти фильм на Кинопоиске' })
        }
      })
    }
  }
}

/**
 * В `npm run dev` /api/og обслуживает этот middleware — та же логика, что у
 * Vercel-функции: HTML с `og:*-тегами` карточки. На проде этот путь получают
 * только краулеры мессенджеров (rewrite по user-agent), локально его удобно
 * открывать в браузере.
 */
function ogDevApi(env) {
  return {
    name: 'og-dev-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = request.url ?? ''
        const path = requestUrl.split('?')[0]
        if (path !== '/api/og') {
          next()
          return
        }

        const url = new URL(requestUrl, 'http://localhost')
        const params = parseOgParams(
          url.searchParams.get('kind'),
          url.searchParams.get('slug')
        )

        const sendHtml = (status, html) => {
          response.statusCode = status
          response.setHeader('Content-Type', 'text/html; charset=utf-8')
          // В dev не кешируем: иначе правки карточки не видно без хард-релоада.
          response.setHeader('Cache-Control', 'no-store')
          response.end(html)
        }

        if (!params) {
          sendHtml(400, 'Некорректная ссылка на карточку')
          return
        }

        const card = await fetchOgCard(params.kind, params.slug, { env })
        const html = renderOgHtml({ card, ...params, origin: requestOrigin(request) })
        sendHtml(card ? 200 : 404, html)
      })
    }
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      vue(),
      steamDevApi(),
      tmdbDevApi(env),
      imageDevApi(env),
      kinopoiskDevApi(env),
      ogDevApi(env)
    ],

    build: {
      rollupOptions: {
        output: {
          // Supabase тянет заметный кусок — выносим его отдельным чанком,
          // чтобы кэшировался независимо от кода приложения.
          manualChunks: {
            supabase: ['@supabase/supabase-js'],
            vue: ['vue', 'vue-router']
          },
          // Имена ассетов без хеша: Вебвизор проигрывает запись, подтягивая
          // CSS/шрифты с живого сайта. С хешем старый файл исчезает после
          // первого же деплоя, SPA-rewrite отдаёт вместо него index.html
          // (text/html) — и запись показывается «голым» DOM без стилей.
          // Свежесть даёт Cache-Control: must-revalidate, который Vercel
          // уже отдаёт для /assets/*.
          entryFileNames: 'assets/[name].js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name][extname]'
        }
      }
    }
  }
})
