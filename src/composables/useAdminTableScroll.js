import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

/**
 * Горизонтальный drag-to-scroll для таблиц админки и горизонтальных лент.
 *
 * DataTable в PrimeVue показывает горизонтальную полосу прокрутки только после
 * появления контента, поэтому «есть ли скролл» определяется по факту через
 * ResizeObserver. Тянуть таблицу мышью удобнее, чем целиться в тонкую полосу,
 * а клик по элементу после такого перетаскивания нужно погасить — иначе вместо
 * прокрутки пользователь случайно откроет запись (или вставит эмодзи).
 *
 * По умолчанию работает с разметкой DataTable; для других контейнеров
 * передайте containerSelector (например, '.emoji-pop__grid').
 *
 * Возвращает ref'ы, которые компонент вешает на обёртку, и обработчики
 * pointer-событий.
 */
const DRAG_THRESHOLD_PX = 5

export function useAdminTableScroll({
  containerSelector = '.p-datatable-table-container',
  observeSelector = '.p-datatable-table',
  // Колбэк для замкнутых лент: после присвоения scrollLeft возвращает сдвиг,
  // на который контейнер сам себя поправил (перенос через границу кольца).
  // Без этой поправки база перетаскивания разъедется и лента «дёрнется».
  onScrollAdjust = null
} = {}) {
  const tableWrap = ref(null)
  const tableScrollable = ref(false)
  const tableDragging = ref(false)

  let tableResizeObserver = null
  let dragPointerId = null
  let dragContainer = null
  let dragStartX = 0
  let dragStartY = 0
  let dragStartScrollLeft = 0
  let dragMoved = false
  let suppressClick = false

  function updateScrollable(container) {
    tableScrollable.value = container.scrollWidth > container.clientWidth + 1
  }

  async function refreshScrollable() {
    await nextTick()
    const wrapper = tableWrap.value
    if (!wrapper) return

    const container = wrapper.querySelector(containerSelector)
    if (container instanceof HTMLElement) updateScrollable(container)
  }

  watch(
    tableWrap,
    async (wrapper) => {
      tableResizeObserver?.disconnect()
      tableResizeObserver = null
      tableScrollable.value = false

      if (!wrapper) return

      await nextTick()
      if (tableWrap.value !== wrapper) return

      const container = wrapper.querySelector(containerSelector)
      if (!(container instanceof HTMLElement)) return

      const update = () => updateScrollable(container)

      update()

      if (typeof ResizeObserver === 'undefined') return

      tableResizeObserver = new ResizeObserver(update)
      tableResizeObserver.observe(container)

      const inner = container.querySelector(observeSelector)
      if (inner) tableResizeObserver.observe(inner)
    },
    { flush: 'post' }
  )

  onBeforeUnmount(() => {
    tableResizeObserver?.disconnect()
    tableResizeObserver = null
  })

  function findTableScrollContainer(target) {
    if (!(target instanceof Element)) return null

    const container = target.closest(containerSelector)
    if (!(container instanceof HTMLElement)) return null
    if (tableWrap.value && !tableWrap.value.contains(container)) return null

    return container
  }

  function resetTableDrag() {
    if (dragPointerId !== null && tableWrap.value?.hasPointerCapture?.(dragPointerId)) {
      tableWrap.value.releasePointerCapture(dragPointerId)
    }

    dragPointerId = null
    dragContainer = null
    dragMoved = false
    tableDragging.value = false
  }

  function onTablePointerDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return

    suppressClick = false

    const container = findTableScrollContainer(event.target)
    if (!container) return
    if (container.scrollWidth <= container.clientWidth + 1) return

    dragPointerId = event.pointerId
    dragContainer = container
    dragStartX = event.clientX
    dragStartY = event.clientY
    dragStartScrollLeft = container.scrollLeft
    dragMoved = false
  }

  function onTablePointerMove(event) {
    if (dragPointerId !== event.pointerId || !dragContainer) return

    if ((event.buttons & 1) === 0) {
      resetTableDrag()
      return
    }

    const dx = event.clientX - dragStartX
    const dy = event.clientY - dragStartY

    if (!dragMoved) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) {
        return
      }

      dragMoved = true
      tableDragging.value = true
      window.getSelection()?.removeAllRanges()
      tableWrap.value?.setPointerCapture?.(dragPointerId)
    }

    event.preventDefault()

    const maxScrollLeft = dragContainer.scrollWidth - dragContainer.clientWidth
    dragContainer.scrollLeft = Math.min(
      maxScrollLeft,
      Math.max(0, dragStartScrollLeft - dx)
    )

    if (onScrollAdjust) {
      const adjust = onScrollAdjust(dragContainer)
      if (adjust) dragStartScrollLeft += adjust
    }
  }

  function onTablePointerUp(event) {
    if (dragPointerId !== event.pointerId) return
    if (dragMoved) suppressClick = true
    resetTableDrag()
  }

  function onTablePointerCancel(event) {
    if (dragPointerId !== event.pointerId) return
    resetTableDrag()
  }

  function onTableClickCapture(event) {
    if (!suppressClick) return

    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }

  function onTableDragStart(event) {
    if (dragPointerId !== null) event.preventDefault()
  }

  return {
    tableWrap,
    tableScrollable,
    tableDragging,
    refreshScrollable,
    onTablePointerDown,
    onTablePointerMove,
    onTablePointerUp,
    onTablePointerCancel,
    onTableClickCapture,
    onTableDragStart
  }
}
