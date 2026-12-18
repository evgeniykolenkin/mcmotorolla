<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import HeroClips from './HeroClips.vue'
import { useClipsPanel } from '../composables/useClipsPanel'

/**
 * Карточка клипов, которую на широком экране можно открепить от hero и
 * свернуть в кнопку «Плеер клипов».
 *
 * По умолчанию карточка стоит на своём месте в потоке (как раньше). Кнопка
 * с канцелярской кнопкой отрывает её от колонки hero: карточка уезжает в
 * <body> через Teleport (из hero её иначе режет overflow: hidden) и дальше
 * живёт в position: fixed — перетаскивается за шапку по всему окну и
 * остаётся на месте при прокрутке. Кнопка со свёртыванием прячет карточку
 * целиком (плеер Twitch при этом не грузится) — на её месте появляется
 * кнопка «Плеер клипов». На главной её рисует CatalogHero в правом верхнем
 * углу hero (у владельца — слева от «Фон»/«Клипы», у остальных — одна в том
 * же углу); на страницах записей — сам компонент (showChip) прямо на месте
 * карточки. Откреплённая карточка видна сама, кнопки для неё нет; раскладка
 * hero при этом не меняется — статистика под ней не прыгает.
 *
 * Пока карточка стоит в потоке (не свёрнута и не плавает), на корне висит
 * класс clips-panel--inline: по нему родитель отличает развёрнутую карточку
 * от кнопки «Плеер клипов» и сам решает, какую ширину ей дать.
 *
 * Ниже 1100px (canDetach = false) открепление выключено: карточка и так
 * стоит под hero во всю ширину контейнера. Состояние при этом не теряется —
 * при расширении окна плавающая карточка возвращается на своё место.
 *
 * Состояние (свёрнутость, открепление, позиция) — своё у каждого panelKey:
 * 'hero' для главной и фильмов, 'item' для страниц игр и фильмов (там
 * карточка по умолчанию свёрнута и сворачивание работает на любой ширине).
 */
const props = defineProps({
  clips: { type: Array, default: () => [] },
  // Широкий экран: только там есть колонка hero, от которой можно открепить карточку
  canDetach: { type: Boolean, default: false },
  // Пространство состояний виджета: 'hero' или 'item'
  panelKey: { type: String, default: 'hero' },
  // Сворачивание в кнопку «Плеер клипов»; по умолчанию — там же, где открепление
  canCollapse: { type: Boolean, default: null },
  // Рисовать кнопку «Плеер клипов» самому (на главной её рисует CatalogHero)
  showChip: { type: Boolean, default: false }
})

// Зазор между плавающей карточкой и краями окна, px
const EDGE = 8
// Сдвиг мыши, после которого нажатие на шапку считается перетаскиванием, px
const DRAG_THRESHOLD = 3

const { panel, detach, pin, collapse, expand, setPosition } = useClipsPanel(props.panelKey)

const root = ref(null)
const box = ref(null)
const dragging = ref(false)
// Позиция плавающей карточки посчитана: до этого её не показываем, чтобы не
// мелькала в левом верхнем углу на первом кадре
const ready = ref(false)
const pos = ref({ x: 0, y: 0 })
// Активное перетаскивание (объявлено до watch: он с immediate и зовёт endDrag)
let drag = null
let userSelect = ''

const items = computed(() => (Array.isArray(props.clips) ? props.clips.filter(Boolean) : []))
const hasClips = computed(() => items.value.length > 0)

// Всё, что про открепление, имеет смысл только на широком экране
const detached = computed(() => props.canDetach && panel.detached)
// Сворачивание задаётся отдельно: на главной — вместе с откреплением, на
// странице записи включено всегда, даже на узком экране
const canCollapse = computed(() =>
  props.canCollapse === null ? props.canDetach : props.canCollapse
)
const collapsed = computed(() => canCollapse.value && panel.collapsed)
const floating = computed(() => hasClips.value && detached.value && !collapsed.value)

/**
 * Прижимает левый верхний угол плавающей карточки к окну: за края её не
 * утащить. Если карточка выше окна, верх всё равно остаётся у верхнего края.
 */
function clampPosition(x, y) {
  const element = box.value
  const width = element?.offsetWidth ?? 0
  const height = element?.offsetHeight ?? 0
  const maxX = Math.max(EDGE, window.innerWidth - width - EDGE)
  const maxY = Math.max(EDGE, window.innerHeight - height - EDGE)
  return {
    x: Math.min(Math.max(x, EDGE), maxX),
    y: Math.min(Math.max(y, EDGE), maxY)
  }
}

watch(
  floating,
  async (value) => {
    if (!value) {
      endDrag()
      return
    }
    // Размеры плавающей карточки отличаются от колоночных, а сохранённая
    // позиция могла остаться от окна другого размера — мерим после телепорта.
    await nextTick()
    let x = panel.x
    let y = panel.y
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      // Координат ещё нет (старое или битое состояние): встаём на место
      // карточки в колонке hero — туда, откуда её оторвали
      const rect = root.value?.getBoundingClientRect()
      x = rect && rect.width ? rect.left : EDGE
      y = rect && rect.height ? rect.top : EDGE
    }
    pos.value = clampPosition(x, y)
    ready.value = true
  },
  { immediate: true }
)

function onDetachToggle() {
  if (detached.value) {
    pin()
    return
  }
  // Первое открепление: карточка остаётся ровно там, где стояла в hero, и
  // этот угол сразу становится её сохранённой позицией. Дальше карточка
  // возвращается туда, где её оставили.
  if (!Number.isFinite(panel.x) || !Number.isFinite(panel.y)) {
    const rect = box.value?.getBoundingClientRect()
    if (rect) setPosition(rect.left, rect.top)
  }
  detach()
}

function canStartDrag(event) {
  if (!floating.value || event.button !== 0 || !event.isPrimary) return false
  // Тянем только за шапку карточки, причём не за ссылки и кнопки в ней
  if (!event.target.closest?.('.clips__head')) return false
  return !event.target.closest('a, button')
}

function onPointerDown(event) {
  if (!canStartDrag(event)) return
  const element = box.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  drag = {
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    startX: event.clientX,
    startY: event.clientY,
    moved: false
  }
  // Захват указателя: движение мыши над iframe Twitch иначе уходит в плеер
  element.setPointerCapture?.(event.pointerId)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function onPointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return
  if (!drag.moved) {
    const shift = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    if (shift < DRAG_THRESHOLD) return
    drag.moved = true
    dragging.value = true
    // Пока тянем — не выделяем текст страницы под курсором
    userSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'
  }
  pos.value = clampPosition(event.clientX - drag.offsetX, event.clientY - drag.offsetY)
}

function endDrag(event) {
  if (!drag) return
  if (event && event.pointerId !== drag.pointerId) return
  const moved = drag.moved
  const element = box.value
  if (element?.hasPointerCapture?.(drag.pointerId)) {
    element.releasePointerCapture(drag.pointerId)
  }
  drag = null
  dragging.value = false
  document.body.style.userSelect = userSelect
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  // Позицию запоминаем в конце перетаскивания, а не на каждом кадре
  if (moved) setPosition(pos.value.x, pos.value.y)
}

function onResize() {
  if (!floating.value) return
  pos.value = clampPosition(pos.value.x, pos.value.y)
}

onMounted(() => window.addEventListener('resize', onResize))

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  endDrag()
})
</script>

<template>
  <div
    v-if="hasClips"
    ref="root"
    class="clips-panel"
    :class="{ 'clips-panel--inline': !collapsed && !floating }"
  >
    <!-- Кнопка «Плеер клипов» на месте свёрнутой карточки: на главной её
         рисует CatalogHero в углу hero, на страницах записей — сам виджет -->
    <button
      v-if="showChip && collapsed"
      type="button"
      class="clips-chip"
      aria-label="Развернуть плеер клипов"
      title="Развернуть"
      @click="expand"
    >
      <i class="pi pi-video" aria-hidden="true" />
      <span>Плеер клипов</span>
    </button>

    <!-- В потоке карточка рендерится здесь (Teleport выключен), плавающая — в body -->
    <Teleport to="body" :disabled="!floating">
      <div
        v-if="!collapsed"
        ref="box"
        class="clips-panel__box"
        :class="{
          'clips-panel__box--floating': floating,
          'clips-panel__box--dragging': dragging,
          'clips-panel__box--ready': !floating || ready
        }"
        :style="floating ? { left: `${pos.x}px`, top: `${pos.y}px` } : null"
        @pointerdown="onPointerDown"
      >
        <HeroClips :clips="items" :floating="floating">
          <template v-if="canDetach || canCollapse" #actions>
            <button
              v-if="canDetach"
              type="button"
              class="clips-panel__ctrl"
              :class="{ 'clips-panel__ctrl--active': !detached }"
              :aria-label="detached ? 'Прикрепить плеер клипов обратно' : 'Открепить плеер клипов'"
              :title="detached ? 'Прикрепить обратно' : 'Открепить'"
              @click="onDetachToggle"
            >
              <i class="pi pi-thumbtack" aria-hidden="true" />
            </button>
            <button
              v-if="canCollapse"
              type="button"
              class="clips-panel__ctrl"
              aria-label="Свернуть плеер клипов"
              title="Свернуть"
              @click="collapse"
            >
              <i class="pi pi-window-minimize" aria-hidden="true" />
            </button>
          </template>
        </HeroClips>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.clips-panel {
  width: 100%;
  min-width: 0;
}

.clips-panel__box {
  width: 100%;
  min-width: 0;
}

/*
 * Плавающая карточка: fixed в body, ширина как у колонки hero — плеер не
 * растягивается и не сжимается при откреплении. Тень глубже обычной:
 * карточка лежит поверх страницы.
 */
.clips-panel__box--floating {
  position: fixed;
  z-index: 55;
  width: min(480px, calc(100vw - 16px));
  max-width: none;
}

/* Позиция ещё не посчитана (первый кадр после телепорта) — не показываем */
.clips-panel__box--floating:not(.clips-panel__box--ready) {
  visibility: hidden;
}

.clips-panel__box--floating :deep(.clips) {
  max-width: none;
  box-shadow: var(--app-shadow), 0 22px 55px -22px rgba(0, 0, 0, 0.55);
}

/* Пока тянем: курсор «схватил» везде на карточке, текст не выделяется */
.clips-panel__box--dragging {
  cursor: grabbing;
  user-select: none;
}

.clips-panel__box--dragging :deep(.clips__head),
.clips-panel__box--dragging :deep(.clips__all),
.clips-panel__box--dragging :deep(.clips__nav),
.clips-panel__box--dragging :deep(.clips__dot) {
  cursor: grabbing;
}

/* Кнопки управления в шапке карточки: пин и свернуть */
.clips-panel__ctrl {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--app-text-muted);
  font-size: 0.72rem;
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease, transform 0.15s ease;
}

.clips-panel__ctrl:hover,
.clips-panel__ctrl:focus-visible {
  color: var(--app-text);
  background: color-mix(in srgb, var(--app-text-muted) 16%, transparent);
}

/* Закреплённая карточка: пин подсвечен и «воткнут» поворотом; у откреплённой
   он вертикальный и приглушённый — её можно вернуть этим же пином */
.clips-panel__ctrl--active {
  color: var(--app-accent);
  transform: rotate(45deg);
}

.clips-panel__ctrl--active:hover,
.clips-panel__ctrl--active:focus-visible {
  color: var(--app-accent);
}

/* Кнопка «Плеер клипов» на месте свёрнутой карточки (страницы записей):
   маленькая плашка по ширине подписи вместо большой карточки */
.clips-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: fit-content;
  max-width: 100%;
  padding: 14px 18px;
  border: 1px solid var(--app-border);
  border-radius: calc(var(--app-radius) + 2px);
  background: color-mix(in srgb, var(--app-surface) 82%, transparent);
  backdrop-filter: blur(12px);
  box-shadow: var(--app-shadow);
  color: var(--app-text);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.clips-chip:hover,
.clips-chip:focus-visible {
  border-color: var(--app-accent);
  color: var(--app-accent);
}

.clips-chip i {
  font-size: 1rem;
  line-height: 1;
  color: var(--app-accent);
}

@media (prefers-reduced-motion: reduce) {
  .clips-panel__ctrl,
  .clips-chip {
    transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
  }
}
</style>




