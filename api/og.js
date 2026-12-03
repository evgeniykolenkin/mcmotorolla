import { fetchOgCard, parseOgParams, renderOgHtml, requestOrigin } from './_ogMeta.js'

/**
 * GET /api/og?kind=game&slug=cloverpit
 *
 * HTML с `og:*-тегами` для одной карточки: обложка, название, оценка и отзыв.
 * Краулеры мессенджеров приходят сюда через rewrite с условием user-agent
 * (`vercel.json`), а люди по тем же адресам получают обычное приложение.
 *
 * Ответ кешируется на час: правка карточки в `/admin` обновит превью в
 * течение этого времени (мессенджеры кешируют превью и дольше — у Telegram
 * кеш сбрасывается через @WebpageBot).
 */
const CARD_CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400'
const MISS_CACHE = 'public, s-maxage=300'
const HTML_TYPE = 'text/html; charset=utf-8'

export default async function handler(request, response) {
  // Обёртка — не для поисковиков: индексировать должен сам сайт.
  response.setHeader('X-Robots-Tag', 'noindex, follow')

  const method = request.method ?? 'GET'
  if (method !== 'GET' && method !== 'HEAD') {
    response.setHeader('Cache-Control', 'no-store')
    response.status(405).send('Поддерживается только GET')
    return
  }

  const { kind: rawKind, slug: rawSlug } = request.query ?? {}
  const params = parseOgParams(rawKind, rawSlug)

  if (!params) {
    response.setHeader('Content-Type', HTML_TYPE)
    response.setHeader('Cache-Control', 'no-store')
    response.status(400).send('Некорректная ссылка на карточку')
    return
  }

  const origin = requestOrigin(request)
  const card = await fetchOgCard(params.kind, params.slug)

  response.setHeader('Content-Type', HTML_TYPE)
  response.setHeader('Cache-Control', card ? CARD_CACHE : MISS_CACHE)
  response
    .status(card ? 200 : 404)
    .send(renderOgHtml({ card, kind: params.kind, slug: params.slug, origin }))
}
