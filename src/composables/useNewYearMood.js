import { computed, ref } from 'vue'
import { getNewYearSeasonYear } from '../utils/newYearSeason'

export const NEW_YEAR_MOOD_STORAGE_KEY = 'mcmotorolla.new-year.v1'

const DEFAULT_PREFERENCE = { enabled: true, garland: true }

/**
 * Сохранённый выбор пользователя действует только в рамках своего сезона.
 * Запись от прошлого сезона, битый JSON или чужая структура → дефолт «включено»:
 * каждый новый сезон стартует с включённым новогодним настроением.
 *
 * `garland` — отдельный выключатель гирлянды (шнурок в шапке). В записях
 * прошлых версий его нет — тогда гирлянда горит.
 */
function readStoredPreference(season) {
  try {
    const raw = localStorage.getItem(NEW_YEAR_MOOD_STORAGE_KEY)

    if (!raw) {
      return { ...DEFAULT_PREFERENCE }
    }

    const parsed = JSON.parse(raw)

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_PREFERENCE }
    }

    if (parsed.season !== season) {
      return { ...DEFAULT_PREFERENCE }
    }

    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      garland: typeof parsed.garland === 'boolean' ? parsed.garland : true
    }
  } catch {
    return { ...DEFAULT_PREFERENCE }
  }
}

// Сезон проверяется один раз при загрузке страницы: граница сезона — полночь,
// и перезагрузки вкладки в этот момент достаточно, чтобы состояние обновилось.
const season = getNewYearSeasonYear()
const isNewYearMoodAvailable = ref(season !== null)
const stored = season !== null ? readStoredPreference(season) : { enabled: false, garland: false }
const isEnabled = ref(stored.enabled)
const isGarlandOn = ref(stored.garland)
const isNewYearMoodEnabled = computed(() => isNewYearMoodAvailable.value && isEnabled.value)
// Гирлянда горит, только когда включено настроение и шнурок её не выключил
const isGarlandEnabled = computed(() => isNewYearMoodEnabled.value && isGarlandOn.value)

function persistPreference() {
  if (season === null) {
    return
  }

  try {
    localStorage.setItem(
      NEW_YEAR_MOOD_STORAGE_KEY,
      JSON.stringify({ season, enabled: isEnabled.value, garland: isGarlandOn.value })
    )
  } catch {
    /* приватный режим — настройка не переживёт перезагрузку, но сессия работает */
  }
}

/**
 * Общее состояние новогоднего настроения для всех виджетов (шапка, снегопад).
 * Доступность привязана к дате (15 декабря — 15 января включительно),
 * выбор пользователя хранится в `localStorage` вместе с номером сезона.
 */
export function useNewYearMood() {
  function setNewYearMood(enabled) {
    if (season === null) {
      return
    }

    isEnabled.value = Boolean(enabled)

    // Включение настроения зажигает гирлянду, даже если её гасили шнурком
    if (isEnabled.value) {
      isGarlandOn.value = true
    }

    persistPreference()
  }

  function toggleNewYearMood() {
    setNewYearMood(!isEnabled.value)
  }

  function setGarlandEnabled(enabled) {
    if (season === null) {
      return
    }

    isGarlandOn.value = Boolean(enabled)
    persistPreference()
  }

  function toggleGarland() {
    setGarlandEnabled(!isGarlandOn.value)
  }

  return {
    isNewYearMoodAvailable,
    isNewYearMoodEnabled,
    isGarlandEnabled,
    setNewYearMood,
    toggleNewYearMood,
    setGarlandEnabled,
    toggleGarland
  }
}
