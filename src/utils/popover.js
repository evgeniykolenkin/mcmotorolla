/**
 * Доводка попапа PrimeVue до вьюпорта.
 *
 * Тема Aura позиционирует .p-popover абсолютно и флипает его над триггером,
 * но не прижимает к вьюпорту: если попап выше доступного места, PrimeVue
 * ставит top = scrollTop, попап уезжает за край, а стрелка остаётся в углу.
 * Класс p-popover-flipped и --p-popover-arrow-left при этом зависят от порядка
 * пересчётов и затираются внутренним alignOverlay (его дёргает ResizeObserver
 * на контенте) — поэтому стрелку в одиночном вызове починить нельзя.
 *
 * anchorPopover() считает позицию заново от getBoundingClientRect триггера:
 * выбирает сторону по доступному месту, ограничивает высоту (внутренний
 * скролл), клампит в вьюпорт и ставит стрелку на центр триггера.
 * bindPopoverAnchoring() оборачивает alignOverlay инстанса, чтобы расчёт
 * выполнялся последним — при каждом пересчёте, в том числе при появлении
 * попапа и изменении его контента (ResizeObserver).
 *
 * Опция preferBelow для панелей фиксированной высоты (пикер эмодзи): если попап
 * влезает снизу целиком — он всегда снизу, даже когда сверху места больше.
 * Не влезает снизу — переворачиваем наверх (кламп с внутренним скроллом
 * оставляем только для экранов, где сверху тоже не хватает места).
 */
const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 10
const ARROW_OFFSET = 20 // popover.arrow.offset из темы Aura
const ARROW_INSET = 16 // половина стрелки + скругление попапа
const MIN_HEIGHT = 120

export function anchorPopover(popover, { preferBelow = false } = {}) {
  const container = popover?.container ?? popover?.$el
  const target = popover?.target

  if (!container?.offsetParent || !target?.getBoundingClientRect) return

  // Сбрасываем прошлый расчёт: размеры контента могли измениться.
  const style = getComputedStyle(container)
  container.style.margin = '0'
  container.style.maxHeight = ''
  container.style.overflowY = ''
  container.style.width = ''
  container.style.overflowX = ''

  const targetRect = target.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const maxWidth = viewportWidth - VIEWPORT_MARGIN * 2

  // На узких экранах попап может быть шире вьюпорта: прижимаем ширину,
  // иначе правая или левая кромка уезжает за экран.
  let width = container.offsetWidth
  if (width > maxWidth) {
    container.style.width = `${maxWidth}px`
    container.style.overflowX = 'auto'
    width = maxWidth
  }

  // offsetWidth/offsetHeight не зависят от transform enter-анимации,
  // в отличие от getBoundingClientRect — иначе стрелка и клампы врут.
  const naturalHeight = container.offsetHeight
  const spaceBelow = viewportHeight - VIEWPORT_MARGIN - (targetRect.bottom + TRIGGER_GAP)
  const spaceAbove = targetRect.top - TRIGGER_GAP - VIEWPORT_MARGIN

  // preferBelow: вниз только если попап влезает целиком — иначе это не выбор
  // стороны, а кламп с внутренним вертикальным скроллом. Не влезает снизу —
  // уходим наверх (если там влезает или просто больше места), и лишь когда
  // сверху тоже тесно, остаёмся снизу с клампом.
  const fitsBelow = naturalHeight <= spaceBelow
  const placeAbove = preferBelow
    ? !fitsBelow && (spaceAbove >= naturalHeight || spaceAbove > spaceBelow)
    : spaceBelow < naturalHeight && spaceAbove >= spaceBelow
  const available = Math.max(MIN_HEIGHT, placeAbove ? spaceAbove : spaceBelow)

  if (naturalHeight > available) {
    container.style.maxHeight = `${available}px`
    container.style.overflowY = 'auto'
    // max-height не учитывает padding/border при content-box — подрезаем остаток,
    // иначе попап всё равно вылезет за край на их высоту.
    const overflow = container.offsetHeight - available
    if (overflow > 0) {
      container.style.maxHeight = `${Math.max(MIN_HEIGHT, available - overflow)}px`
    }
  }

  const height = container.offsetHeight
  // Нижний кламп держит попап в экране; верхний — страховка для случая, когда
  // триггер оказался выше вьюпорта (попап не должен уезжать в отрицательный top).
  const top = Math.max(
    VIEWPORT_MARGIN,
    placeAbove
      ? targetRect.top - TRIGGER_GAP - height
      : Math.min(viewportHeight - VIEWPORT_MARGIN - height, targetRect.bottom + TRIGGER_GAP)
  )

  // Горизонталь тоже держим сами: PrimeVue пишет inset-inline-start по своей
  // эвристике и при широком попапе прижимает его к левому краю экрана.
  const targetCenterX = targetRect.left + targetRect.width / 2
  const left = Math.min(
    Math.max(VIEWPORT_MARGIN, targetCenterX - width / 2),
    Math.max(VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN - width)
  )

  container.style.top = `${window.scrollY + top}px`
  container.style.insetInlineStart = ''
  container.style.left = `${window.scrollX + left}px`
  container.style.transformOrigin = placeAbove ? 'bottom' : 'top'
  container.classList.toggle('p-popover-flipped', placeAbove)
  container.toggleAttribute('data-p-popover-flipped', placeAbove)

  // Стрелка темы: left = ARROW_OFFSET + var(--p-popover-arrow-left),
  // margin-left: -10px, ширина 20px → центр = ARROW_OFFSET + переменная
  // (плюс border попапа, от которого отсчитывается абсолютный ::before).
  const borderLeft = parseFloat(style.borderLeftWidth) || 0
  const center = targetCenterX - left - borderLeft
  const limit = Math.max(ARROW_INSET, width - ARROW_INSET)
  const clamped = Math.min(Math.max(center, ARROW_INSET), limit)
  container.style.setProperty('--p-popover-arrow-left', `${clamped - ARROW_OFFSET}px`)
}

export function bindPopoverAnchoring(popover, options) {
  const proxy = (popover?.$ ?? popover)?.proxy

  if (!proxy || typeof proxy.alignOverlay !== 'function') return () => {}

  const original = proxy.alignOverlay
  proxy.alignOverlay = function alignOverlayWithAnchor(...args) {
    const result = original.apply(this, args)
    anchorPopover(proxy, options)
    return result
  }

  return () => {
    proxy.alignOverlay = original
  }
}
