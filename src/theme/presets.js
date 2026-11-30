import Aura from '@primevue/themes/aura'
import { definePreset, palette } from '@primevue/themes'
import { getTheme } from '../config/themes'

const presetCache = new Map()

/**
 * PrimeVue preset для выбранной темы.
 *
 * Палитра строится из яркого оттенка (он используется в тёмной теме), а
 * конкретные цвета кнопок для светлой и тёмной темы задаются явно. Так
 * светлая тема получает достаточно контрастный акцент, а тёмная — яркий.
 */
export function buildPrimePreset(value) {
  const theme = getTheme(value)
  const cached = presetCache.get(theme.id)
  if (cached) return cached

  const lightPalette = palette(theme.primaryLight)
  const darkPalette = palette(theme.primaryDark)

  const preset = definePreset(Aura, {
    semantic: {
      primary: theme.primaryPalette ?? palette(theme.primaryDark),
      colorScheme: {
        light: {
          primary: {
            color: theme.primaryLight,
            contrastColor: theme.contrastLight,
            hoverColor: lightPalette[600],
            activeColor: lightPalette[700]
          }
        },
        dark: {
          primary: {
            color: theme.primaryDark,
            contrastColor: theme.contrastDark,
            hoverColor: darkPalette[300],
            activeColor: darkPalette[200]
          }
        }
      }
    }
  })

  presetCache.set(theme.id, preset)
  return preset
}
