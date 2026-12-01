import { ref } from 'vue'

/**
 * Просьба «покажи комментарий с таким id» на странице материала.
 *
 * Живёт в модуле, а не в компоненте: колокольчик уведомлений и страница игры
 * не связаны напрямую, а между ними происходит переход по маршруту. Поэтому
 * id переживает смену страницы, а `tick` отличает повторный клик по тому же
 * комментарию от уже обработанного запроса.
 */
const focusRequest = ref({ id: '', tick: 0 })

export function requestCommentFocus(id) {
  focusRequest.value = {
    id: String(id ?? ''),
    tick: focusRequest.value.tick + 1
  }
}

/**
 * Сбросить запрос после того, как страница к нему прокрутилась: иначе любой
 * следующий материал будет пытаться найти этот же комментарий.
 */
export function clearCommentFocus() {
  focusRequest.value = { id: '', tick: focusRequest.value.tick }
}

export function useCommentFocus() {
  return { focusRequest, requestCommentFocus }
}
