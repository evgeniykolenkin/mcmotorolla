import { reactive } from 'vue'

/**
 * Состояние карточки Twitch-клипов, которое живёт дольше страницы.
 *
 * Сворачивание и открепление — это про окно браузера, а не про каталог:
 * настройка общая для главной и фильмов и переживает перезагрузку, поэтому
 * лежит в localStorage (как тема и режим списка), а не в настройках сайта.
 * По умолчанию карточка закреплена в hero — ровно как раньше.
 */
const STORAGE_KEY = 'mcmotorolla.clips-panel.v1'

const state = reactive({
  detached: false, // карточка плавает по окну вместо колонки hero
  collapsed: false, // вместо карточки — кнопка «Плеер клипов»
  x: null, // левый край плавающей карточки, px от левого края окна
  y: null // верхний край плавающей карточки, px от верхнего края окна
})

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return
    state.detached = Boolean(saved.detached)
    state.collapsed = Boolean(saved.collapsed)
    state.x = Number.isFinite(saved.x) ? saved.x : null
    state.y = Number.isFinite(saved.y) ? saved.y : null
  } catch {
    /* приватный режим или битый JSON — стартуем с закреплённой карточки */
  }
}

function write() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state }))
  } catch {
    /* приватный режим — просто не запоминаем */
  }
}

read()

export function useClipsPanel() {
  function detach() {
    state.detached = true
    write()
  }

  function pin() {
    state.detached = false
    write()
  }

  function collapse() {
    state.collapsed = true
    write()
  }

  function expand() {
    state.collapsed = false
    write()
  }

  function setPosition(x, y) {
    state.x = x
    state.y = y
    write()
  }

  return { panel: state, detach, pin, collapse, expand, setPosition }
}
