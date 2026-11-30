import { ref } from 'vue'
import { isSupabaseConfigured, supabase } from '../services/supabaseClient'

/**
 * Есть ли в базе таблица movies.
 *
 * Раздел фильмов появляется в навигации и админке только после того, как
 * применена supabase/0006_movies.sql. Пока таблицы нет, вкладка «Фильмы»
 * остаётся видимой, но disabled с пометкой «скоро»: preview на общей базе
 * не показывает посетителям ошибку миграции.
 *
 * В локальном режиме фильмы доступны сразу — там нет Supabase-схемы.
 */
const available = ref(!isSupabaseConfigured)
const checked = ref(!isSupabaseConfigured)
const checking = ref(false)

let pending = null

export async function ensureMoviesAvailability(force = false) {
  if (!isSupabaseConfigured) {
    available.value = true
    checked.value = true
    return true
  }

  if (pending && !force) return pending
  if (checked.value && !force) return available.value

  checking.value = true
  pending = supabase
    .from('movies')
    .select('id')
    .limit(1)
    .then(({ error }) => {
      available.value = !error
      checked.value = true
      return available.value
    })
    .catch(() => {
      available.value = false
      checked.value = true
      return false
    })
    .finally(() => {
      checking.value = false
      pending = null
    })

  return pending
}

export function useMoviesAvailability() {
  return { available, checked, checking, ensureMoviesAvailability }
}
