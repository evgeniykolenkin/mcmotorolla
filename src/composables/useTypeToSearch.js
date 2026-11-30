import { nextTick, onBeforeUnmount, onMounted } from 'vue'

/**
 * Печать в любом месте страницы сразу переносит фокус в поиск.
 *
 * Работает только пока компонент с поиском смонтирован: на главной это
 * GamesToolbar, позже тем же способом можно подключить поиск фильмов.
 *
 * @param {import('vue').Ref} inputRef ссылка на InputText (или сразу на <input>)
 * @param {import('vue').Ref<string>} valueRef модель строки поиска
 */

// Всё, где пользователь может набирать текст или управлять значением с клавиатуры.
// Проверяем не только сам input, но и родителей: клик может прийтись на обёртку.
const TEXT_ENTRY_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="spinbutton"]',
  '[role="slider"]',
  '[role="listbox"]',
  '[role="menu"]'
].join(',')

// Модалки и поповеры PrimeVue. Даже если фокус оказался не в поле, а на
// заголовке диалога или подложке, поиск за ним активировать нельзя.
// Берём именно панельные классы: .p-datepicker — это всегда видимое поле,
// а .p-menu бывает и встроенным меню без оверлея.
const OVERLAY_SELECTOR = [
  '.p-dialog-mask',
  '.p-drawer-mask',
  '.p-overlay-mask',
  '.p-confirmdialog',
  '.p-popover',
  '.p-select-overlay',
  '.p-autocomplete-overlay',
  '.p-datepicker-panel',
  '.p-menu-overlay',
  '[role="dialog"]'
].join(',')

function isVisible(element) {
  if (!(element instanceof HTMLElement)) return false
  // getClientRects() не зависит от position: fixed, в отличие от offsetParent,
  // и возвращает пустой список у display: none.
  if (element.getClientRects().length === 0) return false
  return getComputedStyle(element).visibility !== 'hidden'
}

function hasOpenOverlay() {
  return [...document.querySelectorAll(OVERLAY_SELECTOR)].some(isVisible)
}

function isTextEntryTarget(target) {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return Boolean(target.closest(TEXT_ENTRY_SELECTOR))
}

export function useTypeToSearch(inputRef, valueRef) {
  function getInput() {
    const instance = inputRef.value
    // PrimeVue InputText — компонент, поэтому сам <input> лежит в $el.
    // Заодно поддерживаем обычный DOM-ref, чтобы composable был переиспользуемым.
    const element = instance?.$el ?? instance
    return element instanceof HTMLInputElement ? element : null
  }

  function onKeydown(event) {
    if (event.defaultPrevented || event.isComposing) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    // Служебные клавиши, стрелки и Enter имеют key длиннее одного символа.
    // Пробел не перехватываем: без фокуса в поле он должен прокручивать страницу.
    if (event.key.length !== 1 || event.key === ' ') return
    if (isTextEntryTarget(event.target)) return
    if (hasOpenOverlay()) return

    const input = getInput()
    if (!input || input.disabled || input.readOnly) return
    if (document.activeElement === input) return

    // Печать вне поля начинает новый запрос: первый символ заменяет старый,
    // дальнейшие символы браузер уже сам дописывает в сфокусированное поле.
    event.preventDefault()
    valueRef.value = event.key

    nextTick(() => {
      const current = getInput()
      if (!current) return

      current.focus()
      const end = current.value.length
      current.setSelectionRange?.(end, end)
    })
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
