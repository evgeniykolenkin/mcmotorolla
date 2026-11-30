import { computed, ref, watch } from 'vue'
import { usePreset } from '@primevue/themes'
import {
  DEFAULT_THEME_ID,
  THEMES,
  THEME_STORAGE_KEY,
  getTheme,
  normalizeThemeId
} from '../config/themes'
import { buildPrimePreset } from '../theme/presets'
import { useSiteContent } from './useSiteContent'

const themeId = ref(getInitialThemeId())
const theme = computed(() => getTheme(themeId.value))

let initialized = false

/** Тема из localStorage — нужна до первого запроса к Supabase, чтобы не мигать. */
export function getInitialThemeId() {
  try {
    return normalizeThemeId(localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return DEFAULT_THEME_ID
  }
}

/**
 * Красит <html> в цвета темы. CSS сам выбирает светлый или тёмный оттенок
 * через переменные --app-accent-light / --app-accent-dark.
 */
export function applyThemeDom(value) {
  const id = normalizeThemeId(value)
  const current = getTheme(id)
  const root = document.documentElement

  root.style.setProperty('--app-accent-light', current.accentLight)
  root.style.setProperty('--app-accent-dark', current.accentDark)
  root.style.setProperty('--app-accent-2-light', current.accent2Light)
  root.style.setProperty('--app-accent-2-dark', current.accent2Dark)
  root.dataset.siteTheme = current.id
  themeId.value = current.id

  try {
    localStorage.setItem(THEME_STORAGE_KEY, current.id)
  } catch {
    /* приватный режим — просто не запоминаем */
  }
}

/**
 * Применяет тему сразу: CSS-переменные и PrimeVue preset без перезагрузки.
 * Вызывать после app.use(PrimeVue), когда тема уже установлена.
 */
export function applySiteTheme(value) {
  const id = normalizeThemeId(value)
  applyThemeDom(id)
  usePreset(buildPrimePreset(id))
}

/**
 * Синхронизация с site_settings. Пока настройки не загрузились, остаётся
 * кэшированная тема; после загрузки применяется сохранённая у всех.
 */
export function initSiteTheme() {
  if (initialized) return
  initialized = true

  const { overrides, loaded } = useSiteContent()

  watch(
    [loaded, () => overrides.value['appearance.theme']],
    ([isLoaded, id]) => {
      if (isLoaded) applySiteTheme(id)
    },
    { immediate: true }
  )
}

export function useSiteTheme() {
  return {
    themeId,
    theme,
    themes: THEMES,
    setTheme: applySiteTheme
  }
}
