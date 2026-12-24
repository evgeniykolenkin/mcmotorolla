import { ymCounterId } from '../config/site'

/**
 * Яндекс Метрика: счётчик, хиты на переходах SPA и цели.
 *
 * Сайт — SPA на vue-router: страница загружается один раз, дальше меняется
 * только адрес. Сниппет из кабинета Метрики посчитал бы в этом случае один
 * визит и одну страницу, поэтому:
 *  - tag.js подключается из JS, а не из index.html: так счётчик не грузится
 *    в npm run dev и на превью-деплоях Vercel;
 *  - на каждый переход роутера отправляется свой хит (trackPageView);
 *  - действия, которые интересны владельцу, отмечаются целями (trackGoal).
 *
 * Опции init: Вебвизор (записи действий посетителей), карта кликов, точный
 * отказ и переходы по внешним ссылкам. ssr и ecommerce из сниппета кабинета
 * не нужны: серверного рендеринга и магазина с dataLayer на сайте нет.
 */
const TAG_URL = `https://mc.yandex.ru/metrika/tag.js?id=${ymCounterId}`

// Прод-адреса на vercel.app: остальные *.vercel.app — превью-деплои веток
const PROD_VERCEL_HOSTS = new Set(['mcmotorolla.vercel.app'])

// Счётчик реально подключён в этом окне (initMetrics прошёл проверки)
let active = false

/** Прод-домен: localhost, локальная сеть и превью Vercel не считаются. */
function isProdHost() {
  const host = window.location.hostname
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return false
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false
  // Превью-деплои Vercel: mcmotorolla-git-ветка-пользователь.vercel.app
  if (host.endsWith('.vercel.app')) return PROD_VERCEL_HOSTS.has(host)
  // Свой домен (если появится) — считаем всегда
  return true
}

/** Загрузчик tag.js тем же способом, что и официальный сниппет. */
function loadTag() {
  if (typeof window.ym === 'function') return

  window.ym = function () {
    window.ym.a = window.ym.a || []
    window.ym.a.push(arguments)
  }
  window.ym.l = 1 * new Date()

  const script = document.createElement('script')
  script.async = true
  script.src = TAG_URL
  document.head.appendChild(script)

  window.ym(ymCounterId, 'init', {
    webvisor: true,
    clickmap: true,
    accurateTrackBounce: true,
    trackLinks: true
  })
}

/**
 * Включает счётчик. Вызывается один раз при старте приложения (main.js).
 * Пустой номер счётчика или не прод-адрес — аналитика молчит.
 */
export function initMetrics() {
  if (active || !ymCounterId) return
  if (!import.meta.env.PROD || !isProdHost()) return

  loadTag()
  active = true
}

/**
 * Хит на смену маршрута (router.afterEach).
 *
 * Не считается:
 *  - первый переход приложения (from.matched пуст): первую страницу уже
 *    посчитал init счётчика;
 *  - админка (meta.requiresOwner) — это владелец, а не посетители;
 *  - смена только query: поиск и сортировка каталога переписывают адрес через
 *    router.replace на каждые пару букв, и одна страница /games размножилась
 *    бы в отчётах на «/games?q=…&sort=…». Что поиском и сортировкой
 *    пользуются, видно целями search-use и filter-use, а не десятками строк
 *    в «Популярном».
 */
export function trackPageView(to, from) {
  if (!active || !to) return
  if (to.meta?.requiresOwner) return
  if (!from || !from.matched?.length) return
  if (to.path === from.path) return

  // Адрес шлём без query и hash: контекст каталога (?q=, ?sort=) нужен только
  // интерфейсу, а в отчётах он дробил бы страницу на десятки строк
  window.ym(ymCounterId, 'hit', `${window.location.origin}${to.path}`, {
    title: document.title
  })
}

/**
 * Цель (reachGoal) с идентификатором из кабинета Метрики.
 *
 * В кабинете цель создаётся типом «Целевое событие» с условием «Совпадает»,
 * идентификатор — ровно имя из вызова. Полный список и места вызовов —
 * в таблице «Аналитика» в README.
 *
 * params — необязательный объект (третий аргумент reachGoal, «параметры
 * визита»): в кабинете он нигде не настраивается, значения просто уходят
 * вместе с целью и видны в отчёте «Параметры». Ключи — латиницей, значения —
 * простые строки: { view: 'grid' }, { pinned: 'true' }, { target: 'theme' }.
 */
export function trackGoal(name, params) {
  if (!active || !name) return
  // Цели из админки (вход, редактирование) — не поведение посетителей
  if (window.location.pathname.startsWith('/admin')) return

  // Без параметров вызываем короткую форму: undefined третьим аргументом
  // Метрике не нужен, а старые цели работают и без него
  if (params) {
    window.ym(ymCounterId, 'reachGoal', name, params)
    return
  }

  window.ym(ymCounterId, 'reachGoal', name)
}
