import { reactive } from 'vue'

/**
 * Состояние карточки Twitch-клипов, которое живёт дольше страницы.
 *
 * В localStorage (как тема и режим списка, а не в настройках сайта) уходит
 * только «свёрнуто / развёрнуто»: это про окно браузера. Открепление и позиция
 * живут до перезагрузки — иначе вернувшийся через несколько дней посетитель
 * нашёл бы свёрнутую плашку «Плеер клипов» в случайном углу экрана и не понял
 * бы, откуда она взялась (карточку он сам не откреплял). После перезагрузки
 * карточка снова на своём месте: в колонке hero или в потоке под рейтингом.
 *
 * Сторов два, чтобы виджеты не мешали друг другу:
 * - `hero` — главная и страница фильмов, карточка закреплена в hero (как раньше);
 * - `item` — страницы игр и фильмов, карточка сразу развёрнута в потоке под
 *   рейтингом (чтобы клипы не прятались за кнопкой), а сворачивается в кнопку
 *   «Плеер клипов».
 * Внутри каждого — свой ключ: свёрнутость главной не теряется, а свёрнутость
 * страниц записей общая для всех записей.
 */
const PANEL_NAMESPACES = {
  hero: { key: 'mcmotorolla.clips-panel.v1' },
  item: { key: 'mcmotorolla.clips-panel.item.v1' }
}

const DEFAULT_NAMESPACE = 'hero'
const stores = new Map()

function createStore(namespace) {
  const config = PANEL_NAMESPACES[namespace] ?? PANEL_NAMESPACES[DEFAULT_NAMESPACE]
  const state = reactive({
    detached: false, // карточка плавает по окну вместо колонки — до перезагрузки
    collapsed: false, // вместо карточки — кнопка «Плеер клипов» (запоминается)
    x: null, // левый край плавающей карточки, px от левого края окна — до перезагрузки
    y: null // верхний край плавающей карточки, px от верхнего края окна — до перезагрузки
  })

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(config.key) || 'null')
      if (!saved || typeof saved !== 'object') return
      // Из сохранённого берём только свёрнутость: detached/x/y, оставшиеся от
      // прошлых версий, игнорируем — карточка стартует на своём месте
      state.collapsed = Boolean(saved.collapsed)
    } catch {
      /* приватный режим или битый JSON — стартуем с дефолтов */
    }
  }

  /** В localStorage уходит только свёрнутость (см. комментарий выше). */
  function remember() {
    try {
      localStorage.setItem(config.key, JSON.stringify({ collapsed: state.collapsed }))
    } catch {
      /* приватный режим — просто не запоминаем */
    }
  }

  read()

  return {
    state,
    detach() {
      state.detached = true
    },
    pin() {
      state.detached = false
    },
    collapse() {
      state.collapsed = true
      remember()
    },
    expand() {
      state.collapsed = false
      remember()
    },
    setPosition(x, y) {
      state.x = x
      state.y = y
    }
  }
}

function storeFor(namespace) {
  const name = PANEL_NAMESPACES[namespace] ? namespace : DEFAULT_NAMESPACE
  if (!stores.has(name)) stores.set(name, createStore(name))
  return stores.get(name)
}

export function useClipsPanel(namespace = DEFAULT_NAMESPACE) {
  const store = storeFor(namespace)

  return {
    panel: store.state,
    detach: store.detach,
    pin: store.pin,
    collapse: store.collapse,
    expand: store.expand,
    setPosition: store.setPosition
  }
}
