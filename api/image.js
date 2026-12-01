import {
  fetchProxiedImage,
  ImageProxyError,
  IMAGE_CACHE_CONTROL
} from './_imageProxy.js'

/**
 * GET /api/image?src=https%3A%2F%2Fimage.tmdb.org%2Ft%2Fp%2Fw500%2F...
 *
 * Отдаёт картинку с внешнего CDN со своего домена: сервер Vercel её скачивает
 * (у него доступ к CDN есть), браузер получает с нашего домена и кеширует на год.
 * Нужен потому, что `image.tmdb.org` доступен не из всех сетей.
 *
 * Разрешены только хосты из api/_imageProxy.js — иначе получился бы открытый прокси.
 */
export default async function handler(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Cache-Control', 'no-store')
    response.status(405).json({ error: 'Поддерживается только GET' })
    return
  }

  const src = request.query?.src

  try {
    const { body, contentType } = await fetchProxiedImage(Array.isArray(src) ? src[0] : src)

    response.setHeader('Content-Type', contentType)
    response.setHeader('Content-Length', body.byteLength)
    response.setHeader('Cache-Control', IMAGE_CACHE_CONTROL)
    response.setHeader('X-Content-Type-Options', 'nosniff')

    if (request.method === 'HEAD') {
      response.status(200).end()
      return
    }

    response.status(200).send(Buffer.from(body))
  } catch (error) {
    const status = error instanceof ImageProxyError ? error.status : 502
    response.setHeader('Cache-Control', 'no-store')
    response.status(status).json({ error: error?.message ?? 'Не удалось получить картинку' })
  }
}
