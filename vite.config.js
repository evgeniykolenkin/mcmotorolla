import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { getSteamGame, searchSteamGames, SteamError } from './api/_steamClient.js'
import { getTmdbMovie, searchTmdbMovies, TmdbError } from './api/_tmdbClient.js'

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
          const status = error instanceof TmdbError ? error.status : 502
          send(status, { error: error?.message ?? 'TMDB недоступен' })
        }
      })
    }
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [vue(), steamDevApi(), tmdbDevApi(env)],
    build: {
      rollupOptions: {
        output: {
          // Supabase тянет заметный кусок — выносим его отдельным чанком,
          // чтобы кэшировался независимо от кода приложения.
          manualChunks: {
            supabase: ['@supabase/supabase-js'],
            vue: ['vue', 'vue-router']
          }
        }
      }
    }
  }
})
