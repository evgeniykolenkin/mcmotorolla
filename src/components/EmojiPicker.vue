<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import InputText from 'primevue/inputtext'
import Popover from 'primevue/popover'
import { ALL_EMOJIS, EMOJI_GROUPS } from '../config/emojis'
import { useAdminTableScroll } from '../composables/useAdminTableScroll'
import { bindPopoverAnchoring } from '../utils/popover'

/**
 * Пикер эмодзи для формы комментария.
 *
 * Набор лежит в config/emojis.js (без внешних пакетов), поэтому панель весит
 * единицы килобайт. Открывается по клику на триггер: родитель вызывает
 * toggle(event), выбор эмодзи уходит событием select — вставку в текст и
 * возврат фокуса делает форма.
 *
 * Эмодзи лежат горизонтальной лентой в два ряда фиксированной высоты: высота
 * попапа не зависит от категории и от результатов поиска, а листается лента
 * по горизонтали (drag-to-scroll как в таблицах админки + колесо мыши).
 * Скроллбар ленты скрыт: о продолжении говорит обрезанная колонка и курсор.
 */
const emit = defineEmits(['select'])

const popover = ref(null)
const searchRef = ref(null)
const search = ref('')
const activeGroup = ref(EMOJI_GROUPS[0].key)

const query = computed(() => search.value.trim().toLowerCase())
const isSearching = computed(() => query.value.length > 0)

const {
  tableWrap: listRef,
  tableScrollable: gridScrollable,
  tableDragging: gridDragging,
  refreshScrollable,
  onTablePointerDown,
  onTablePointerMove,
  onTablePointerUp,
  onTablePointerCancel,
  onTableClickCapture,
  onTableDragStart
} = useAdminTableScroll({ containerSelector: '.emoji-pop__grid' })

// Держим попап у кнопки и в пределах экрана: PrimeVue сам этого не делает.
// preferBelow: влезает по высоте вниз — стоим снизу (страницу не подкручиваем).
let unbindAnchoring = () => {}
onMounted(() => {
  unbindAnchoring = bindPopoverAnchoring(popover.value, { preferBelow: true })
})
onBeforeUnmount(() => unbindAnchoring())

const items = computed(() => {
  if (isSearching.value) {
    return ALL_EMOJIS.filter(
      (item) =>
        item.char === query.value ||
        item.keywords.includes(query.value) ||
        item.label.toLowerCase().includes(query.value)
    )
  }

  const group = EMOJI_GROUPS.find((entry) => entry.key === activeGroup.value)
  return group?.items ?? []
})

// Ширина ленты меняется при смене категории и на результатах поиска —
// пересчитываем «есть ли горизонтальный скролл» после отрисовки. Заодно
// возвращаем ленту в начало: иначе новая категория открывается с середины.
watch(
  items,
  () => {
    const grid = listRef.value?.querySelector('.emoji-pop__grid')
    if (grid instanceof HTMLElement) grid.scrollLeft = 0
    refreshScrollable()
  },
  { flush: 'post' }
)

/**
 * Колесо над лентой листает её по горизонтали. preventDefault нужен, чтобы
 * прокрутка не уходила на страницу: PrimeVue закрывает попап на скролле окна.
 */
function onGridWheel(event) {
  const grid = event.currentTarget
  if (!(grid instanceof HTMLElement)) return

  const max = grid.scrollWidth - grid.clientWidth
  if (max <= 0) return

  const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX
  if (!delta) return

  grid.scrollLeft = Math.min(max, Math.max(0, grid.scrollLeft + delta))
  event.preventDefault()
}

function toggle(event) {
  search.value = ''
  activeGroup.value = EMOJI_GROUPS[0].key
  popover.value?.toggle(event)
  // Поиск сразу в фокусе: с клавиатуры можно начать печатать без клика.
  // preventScroll обязателен: без него браузер прокручивает страницу к полю
  // внутри попапа, и попап отрывается от кнопки (главный баг «улетает вниз»).
  nextTick(() => searchRef.value?.$el?.focus({ preventScroll: true }))
}

function selectGroup(key) {
  activeGroup.value = key
}

function pick(item) {
  emit('select', item.char)
  popover.value?.hide()
}

defineExpose({ toggle })
</script>

<template>
  <Popover ref="popover">
    <div class="emoji-pop" role="dialog" aria-label="Выбор эмодзи">
      <InputText
        ref="searchRef"
        v-model="search"
        size="small"
        placeholder="Поиск: смех, огонь, кот…"
        aria-label="Поиск эмодзи"
        class="emoji-pop__search"
      />

      <div v-if="!isSearching" class="emoji-pop__tabs" role="tablist" aria-label="Категории">
        <button
          v-for="group in EMOJI_GROUPS"
          :key="group.key"
          type="button"
          role="tab"
          class="emoji-pop__tab"
          :class="{ 'is-active': group.key === activeGroup }"
          :aria-selected="group.key === activeGroup"
          @click="selectGroup(group.key)"
        >
          {{ group.label }}
        </button>
      </div>

      <div
        ref="listRef"
        class="emoji-pop__list"
        :class="{ 'is-scrollable': gridScrollable, 'is-dragging': gridDragging }"
        @pointerdown="onTablePointerDown"
        @pointermove="onTablePointerMove"
        @pointerup="onTablePointerUp"
        @pointercancel="onTablePointerCancel"
        @dragstart="onTableDragStart"
        @click.capture="onTableClickCapture"
      >
        <div class="emoji-pop__grid" role="listbox" aria-label="Эмодзи" @wheel="onGridWheel">
          <button
            v-for="item in items"
            :key="item.char"
            type="button"
            role="option"
            class="emoji-pop__item"
            :aria-label="item.label"
            :title="item.label"
            @click="pick(item)"
          >
            {{ item.char }}
          </button>
        </div>

        <p v-if="!items.length" class="emoji-pop__empty muted">Ничего не нашлось</p>
      </div>
    </div>
  </Popover>
</template>

<style scoped>
.emoji-pop {
  display: flex;
  flex-direction: column;
  gap: 8px;
  /* 430px = 11 колонок по 36px + зазоры; 12-я колонка обрезана намеренно —
     это подсказка, что ленту можно листать. 44px = паддинг попапа (26px)
     и поля по 9px, чтобы на узком экране панель влезала без горизонтального
     скролла у самого попапа. */
  width: min(430px, calc(100vw - 44px));
}

.emoji-pop__search {
  width: 100%;
}

.emoji-pop__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-bottom: 2px;
}

.emoji-pop__tab {
  padding: 4px 9px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--app-text-muted);
  font-size: 0.74rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.emoji-pop__tab:hover {
  background: var(--app-surface-2);
  color: var(--app-text);
}

.emoji-pop__tab.is-active {
  background: var(--app-accent-soft);
  color: var(--app-accent);
}

.emoji-pop__list {
  position: relative;
  /* 2 ряда × 36px + зазор 2px = 74px контента; +4px воздуха снизу. Высота
     фиксирована: попап не прыгает при смене категории и на результатах поиска.
     Скроллбар у ленты скрыт (см. .emoji-pop__grid), поэтому клиентская высота
     совпадает с 78px и второй ряд не подрезается. */
  height: 78px;
}

.emoji-pop__grid {
  position: absolute;
  inset: 0;
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(2, 36px);
  grid-auto-columns: 36px;
  gap: 2px;
  overflow-x: auto;
  overflow-y: hidden;
  /* Скролл ленты не «протекает» на страницу: иначе PrimeVue закрыл бы попап. */
  overscroll-behavior: contain;
  /* Скроллбар скрыт: платформенный занимал 15px из 78 и срезал второй ряд
     (::-webkit-scrollbar «height: 4px» не срабатывал, т.к. заданный
     scrollbar-width/scrollbar-color переключает Chrome на системные
     скроллбары). О том, что лента листается, говорят обрезанная 12-я колонка
     и cursor: grab. */
  scrollbar-width: none;
}

.emoji-pop__grid::-webkit-scrollbar {
  display: none;
}

.emoji-pop__list.is-scrollable .emoji-pop__grid {
  cursor: grab;
}

.emoji-pop__list.is-dragging .emoji-pop__grid,
.emoji-pop__list.is-dragging .emoji-pop__item {
  cursor: grabbing !important;
  user-select: none;
}

.emoji-pop__item {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  font-family: var(--app-emoji-font);
  font-size: 1.3rem;
  line-height: 1;
  cursor: pointer;
}

.emoji-pop__item:hover {
  background: var(--app-surface-2);
}

.emoji-pop__item:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: -2px;
}

.emoji-pop__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 6px 0;
  font-size: 0.82rem;
  text-align: center;
}
</style>
