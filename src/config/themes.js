/**
 * Цветовые пресеты сайта.
 *
 * `accentLight` / `accentDark` — цвета текста, ссылок, иконок и декоративных
 * градиентов для светлой и тёмной темы. `primaryLight` / `primaryDark` —
 * цвета заливки кнопок PrimeVue: у ярких оттенков контрастный текст тёмный,
 * у глубоких — белый.
 *
 * Светлая тема использует более глубокие оттенки, тёмная — более яркие:
 * так акцент остаётся читаемым на обоих фонах.
 */
export const DEFAULT_THEME_ID = 'purple'
export const THEME_STORAGE_KEY = 'mcmotorolla.site-theme.v1'

// Фирменная фиолетовая палитра из прежнего main.js — оставляем без изменений,
// чтобы текущий вид сайта не менялся после появления выбора тем.
const PURPLE_PRIMARY_PALETTE = {
  50: '#f6f2ff',
  100: '#ebe1ff',
  200: '#d6c2ff',
  300: '#b794ff',
  400: '#9d67ff',
  500: '#9146ff',
  600: '#7b2ff0',
  700: '#6821d1',
  800: '#541ba8',
  900: '#421586',
  950: '#2a0c5c'
}

export const THEMES = [
  {
    id: 'purple',
    label: 'Фиолетовая',
    accentLight: '#8238f5',
    accentDark: '#a970ff',
    accent2Light: '#25c8ff',
    accent2Dark: '#25c8ff',
    primaryLight: '#9146ff',
    primaryDark: '#9d67ff',
    contrastLight: '#ffffff',
    contrastDark: '#18181b',
    swatch: 'linear-gradient(135deg, #9146ff, #25c8ff)',
    primaryPalette: PURPLE_PRIMARY_PALETTE
  },
  {
    id: 'emerald',
    label: 'Изумрудная',
    accentLight: '#047857',
    accentDark: '#34d399',
    accent2Light: '#0d9488',
    accent2Dark: '#5eead4',
    primaryLight: '#047857',
    primaryDark: '#34d399',
    contrastLight: '#ffffff',
    contrastDark: '#062a20',
    swatch: 'linear-gradient(135deg, #047857, #34d399)'
  },
  {
    id: 'cyber',
    label: 'Неоново-розовая',
    accentLight: '#be185d',
    accentDark: '#ff57c6',
    accent2Light: '#0e7490',
    accent2Dark: '#22d3ee',
    primaryLight: '#be185d',
    primaryDark: '#ff57c6',
    contrastLight: '#ffffff',
    contrastDark: '#220416',
    swatch: 'linear-gradient(135deg, #ff57c6, #22d3ee)'
  },
  {
    id: 'burgundy',
    label: 'Бордовая',
    accentLight: '#9f1239',
    accentDark: '#fb7185',
    accent2Light: '#be123c',
    accent2Dark: '#f43f5e',
    primaryLight: '#9f1239',
    primaryDark: '#fb7185',
    contrastLight: '#ffffff',
    contrastDark: '#2b0710',
    swatch: 'linear-gradient(135deg, #9f1239, #fb7185)'
  },
  {
    id: 'gold',
    label: 'Золотистая',
    accentLight: '#8a650f',
    accentDark: '#fbbf24',
    accent2Light: '#b45309',
    accent2Dark: '#f59e0b',
    primaryLight: '#947010',
    primaryDark: '#fbbf24',
    contrastLight: '#ffffff',
    contrastDark: '#221703',
    swatch: 'linear-gradient(135deg, #947010, #fbbf24)'
  },
  {
    id: 'orange',
    label: 'Оранжевая',
    accentLight: '#b83c0b',
    accentDark: '#fb923c',
    accent2Light: '#b45309',
    accent2Dark: '#fbbf24',
    primaryLight: '#c2410c',
    primaryDark: '#fb923c',
    contrastLight: '#ffffff',
    contrastDark: '#241004',
    swatch: 'linear-gradient(135deg, #c2410c, #fb923c)'
  },
  {
    id: 'red',
    label: 'Красная',
    accentLight: '#b91c1c',
    accentDark: '#f87171',
    accent2Light: '#c2410c',
    accent2Dark: '#fb923c',
    primaryLight: '#b91c1c',
    primaryDark: '#f87171',
    contrastLight: '#ffffff',
    contrastDark: '#240707',
    swatch: 'linear-gradient(135deg, #b91c1c, #f87171)'
  },
  {
    id: 'mint',
    label: 'Мятная',
    accentLight: '#0f766e',
    accentDark: '#5eead4',
    accent2Light: '#0d9488',
    accent2Dark: '#99f6e4',
    primaryLight: '#0f766e',
    primaryDark: '#5eead4',
    contrastLight: '#ffffff',
    contrastDark: '#042f2e',
    swatch: 'linear-gradient(135deg, #0f766e, #5eead4)'
  }
]

const THEME_BY_ID = new Map(THEMES.map((theme) => [theme.id, theme]))

/** Неизвестный id из базы или localStorage заменяется фирменной темой. */
export function normalizeThemeId(value) {
  const id = String(value ?? '').trim()
  return THEME_BY_ID.has(id) ? id : DEFAULT_THEME_ID
}

export function getTheme(value) {
  return THEME_BY_ID.get(normalizeThemeId(value))
}
