import { reactive } from 'vue'

/**
 * Состояние карточки Twitch-клипов, которое живёт дольше страницы.
 *
 * Сворачивание и открепление — это про окно браузера, а не про каталог:
 * настройка переживает перезагрузку, поэтому лежит в localStorage (как тема
 * и режим списка), а не в настройках сайта.
 *
 * Сторов два, чтобы виджеты не мешали друг другу:
 * - `hero` — главная и страница фильмов, карточка закреплена в hero (как раньше);
 * - `item` — страницы игр и фильмов, карточка сразу развёрнута в потоке под
 *   рейтингом (чтобы клипы не прятались за кнопкой), а сворачивается в кнопку
 *   «Плеер клипов».
 * Внутри каждого — свой ключ: старые настройки главной не теряются, а
 * свёрнутость и позиция страниц записей общие для всех записей.
 */
const PANEL_NAMESPACES = {
  hero: {
    key: 'mcmotorolla.clips-panel.v1',
    defaults: { detached: false, collapsed: false }
  },
  item: {
    key: 'mcmotorolla.clips-panel.item.v1',
    defaults: { detached: false, collapsed: false }
  }
}

const DEFAULT_NAMESPACE = 'hero'
const stores = new Map()

function createStore(namespace) {
  const config = PANEL_NAMESPACES[namespace] ?? PANEL_NAMESPACES[DEFAULT_NAMESPACE]
  const state = reactive({
    detached: config.defaults.detached, // карточка плавает по окну вместо колонки
    collapsed: config.defaults.collapsed, // вместо карточки — кнопка «Плеер клипов»
    x: null, // левый край плавающей карточки, px от левого края окна
    y: null // верхний край плавающей карточки, px от верхнего края окна
  })

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(config.key) || 'null')
      if (!saved || typeof saved !== 'object') return
      state.detached = Boolean(saved.detached)
      state.collapsed = Boolean(saved.collapsed)
      state.x = Number.isFinite(saved.x) ? saved.x : null
      state.y = Number.isFinite(saved.y) ? saved.y : null
    } catch {
      /* приватный режим или битый JSON — стартуем с дефолтов */
    }
  }

  function write() {
    try {
      localStorage.setItem(config.key, JSON.stringify({ ...state }))
    } catch {
      /* приватный режим — просто не запоминаем */
    }
  }

  read()

  return {
    state,
    detach() {
      state.detached = true
      write()
    },
    pin() {
      state.detached = false
      write()
    },
    collapse() {
      state.collapsed = true
      write()
    },
    expand() {
      state.collapsed = false
      write()
    },
    setPosition(x, y) {
      state.x = x
      state.y = y
      write()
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
