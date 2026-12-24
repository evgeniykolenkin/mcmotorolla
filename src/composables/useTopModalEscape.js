import { onBeforeUnmount, onMounted } from 'vue'

const DIALOG_SELECTOR = '.p-dialog'
const CLOSE_SELECTOR = '.p-dialog-close-button'
// После visible=false Vue ещё держит узел в DOM, пока идёт leave-переход.
// Такие «уходящие» окна уже закрыты — верхними их не считаем.
const LEAVING_RE = /p-dialog-leave-(from|active|to)/

function openDialogs() {
  return [...document.querySelectorAll(DIALOG_SELECTOR)].filter(
    (el) => !LEAVING_RE.test(el.className)
  )
}

/**
 * PrimeVue поднимает z-index маски при каждом открытии (ZIndex.set), поэтому
 * верхнее окно — то, у которого маска выше. При равных значениях (например,
 * autoZIndex выключен) верхним считаем последний в DOM.
 */
function topmostDialog(dialogs) {
  let top = null
  let topZ = -Infinity

  for (const dialog of dialogs) {
    const z = Number(dialog.closest('.p-dialog-mask')?.style.zIndex || 0)

    if (z >= topZ) {
      top = dialog
      topZ = z
    }
  }

  return top
}

/**
 * Escape закрывает только верхнее модальное окно.
 *
 * PrimeVue вешает keydown-слушатель на document у каждого открытого Dialog
 * (dialog/index.mjs, bindDocumentKeyDownListener) и не знает про стек окон —
 * поэтому один Escape закрывал все открытые окна разом: и подтверждение,
 * и модалку под ним.
 *
 * Перехватываем Escape в фазе захвата: если открыто больше одного окна,
 * гасим событие до document-слушателей PrimeVue и закрываем верхнее тем же
 * путём, что и пользователь, — кликом по его крестику. Одно окно по-прежнему
 * закрывает сам PrimeVue, поведение не меняется.
 */
export function useTopModalEscape() {
  function onKeydown(event) {
    if (event.key !== 'Escape' || event.isComposing) return

    const dialogs = openDialogs()

    // Одно окно (или ни одного) — не вмешиваемся: работают штатные обработчики
    // PrimeVue и остальные слушатели Escape в приложении.
    if (dialogs.length < 2) return

    event.preventDefault()
    event.stopImmediatePropagation()

    topmostDialog(dialogs)?.querySelector(CLOSE_SELECTOR)?.click()
  }

  onMounted(() => document.addEventListener('keydown', onKeydown, true))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown, true))
}
