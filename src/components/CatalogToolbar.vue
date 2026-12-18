<script setup>
import { computed, ref } from 'vue'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import { catalogSortOptions } from '../config/catalogs'
import { useCatalog } from '../composables/useCatalog'
import { useTypeToSearch } from '../composables/useTypeToSearch'
import { CATALOG_SEARCH_MAX } from '../utils/catalogContext'

const props = defineProps({
  catalog: { type: Object, required: true }
})

const { search, sortByModel, sortDir, toggleSortDir } = useCatalog(props.catalog)
const sortOptions = computed(() => catalogSortOptions(props.catalog))

// Подпись кнопки описывает действие: в естественном порядке предлагаем
// перевернуть список, в перевёрнутом — вернуть обычный.
const sortDirLabel = computed(() =>
  sortDir.value === 'desc' ? 'Сортировать по возрастанию' : 'Сортировать по убыванию'
)

const searchInput = ref(null)
useTypeToSearch(searchInput, search)

function onSearchEscape(event) {
  if (event.isComposing || !search.value) return
  event.preventDefault()
  search.value = ''
}
</script>

<template>
  <div class="toolbar surface">
    <span class="toolbar__search">
      <i class="pi pi-search" />
      <InputText
        ref="searchInput"
        v-model="search"
        :placeholder="catalog.labels.searchPlaceholder"
        :maxlength="CATALOG_SEARCH_MAX"
        class="toolbar__input"
        :aria-label="catalog.labels.searchAria"
        @keydown.escape="onSearchEscape"
      />
      <button
        v-if="search"
        type="button"
        class="toolbar__clear"
        aria-label="Очистить поиск"
        v-tooltip.top="'Очистить поиск'"
        @click="search = ''"
      >
        <i class="pi pi-times" />
      </button>
    </span>

    <span class="toolbar__sort">
      <Select
        v-model="sortByModel"
        :options="sortOptions"
        option-label="label"
        option-value="value"
        aria-label="Сортировка"
        class="toolbar__select"
      />
      <button
        type="button"
        class="toolbar__dir"
        :aria-label="sortDirLabel"
        @click="toggleSortDir"
      >
        <i class="pi pi-sort-alt" aria-hidden="true" />
      </button>
    </span>

    <div v-if="$slots.actions" class="toolbar__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  position: sticky;
  top: calc(var(--app-header-height) + 10px);
  z-index: 40;
  display: flex;
  align-items: center;
  /* Горизонтальный шаг 8px — как внутри блока кнопок действий: иконка
     направления, переключатель вида и «+» стоят на равном расстоянии друг от
     друга и от селекта. Вертикальный остаётся 12px: на узких экранах строки
     поиска и контролов не слипаются. */
  gap: 12px 8px;
  padding: 12px;
  /* Строка не переносится: с переносом панель скакала между одной и двумя
     строками на промежуточных ширинах (поиск и селект сжимаются, а перенос
     решает сумма базисов, поэтому одна и та же раскладка то влезала, то нет).
     Поиск и селект тянутся и сжимаются до своих минимальных ширин, поэтому на
     ≥641px панель всегда в одну строку. В столбик она складывается один раз —
     на ≤640px. */
  flex-wrap: nowrap;
}

.toolbar__search {
  position: relative;
  flex: 1 1 260px;
  max-width: 460px;
  display: flex;
  align-items: center;
  /* Пол в 140px, а не 0: при сжатии (узкий экран, владелец с кнопкой «+»)
     поиск остаётся полем, а не точкой. Сумма минимумов строки (140 + 140 +
     36 + 118 + 8×3 = 458px) помещается уже с 641px, поэтому переполнения нет. */
  min-width: 140px;
}

.toolbar__search > i.pi-search {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--app-text-muted);
  font-size: 0.85rem;
  line-height: 1;
  pointer-events: none;
}

.toolbar__input {
  width: 100%;
  height: var(--control-h);
  padding-left: 34px;
  padding-right: 34px;
  /* Длинный placeholder тоже заканчивается «…», а не рвётся по букве */
  text-overflow: ellipsis;
}

.toolbar__clear {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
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
  font-size: 0.75rem;
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.toolbar__clear:hover {
  color: var(--app-text);
  background: var(--app-accent-soft);
}

.toolbar__clear i {
  font-size: var(--app-btn-icon);
  line-height: 1;
}

/* Селект сортировки и кнопка направления — один блок: кнопка всегда стоит
   справа от селекта и не отрывается от него при переносе строки.
   Ширина селекта не зависит от выбранной подписи: иначе длинное значение
   («По статусу прохождения») растягивает селект и ломает строку тулбара.
   Контент шире базиса обрезается многоточием в .p-select-label.
   Зазор 8px — тот же шаг, что между кнопками действий: кнопка без рамки,
   поэтому её иконка отступает от края селекта на половину своей площади клика
   и визуальный зазор совпадает с зазором до переключателя вида. */
.toolbar__sort {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
  min-width: 0;
  margin-inline-start: auto;
}

/* width дублирует flex-basis: у обёртки ширина по содержимому, и без явной
   ширины селект схлопывается до подписи, а кнопка уезжает от базиса. */
.toolbar__select {
  flex: 0 1 264px;
  width: 264px;
  min-width: 140px;
}

/* Кнопка направления — просто иконка без рамки и фона, как «×» очистки поиска
   в этой же панели: не спорит по весу с селектом и не добавляет рядом с
   переключателем вида (36px) ещё одну высоту. Площадь клика 36×36, поэтому
   подложка при наведении круглая. Иконка pi-sort-alt нейтральна — что
   произойдёт по клику, подсказывает подпись (aria-label), тултипа нет. */
.toolbar__dir {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--app-text-muted);
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.toolbar__dir:hover {
  background: var(--app-accent-soft);
  color: var(--app-text);
}

.toolbar__dir:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 2px;
}

.toolbar__dir .pi {
  font-size: 0.95rem;
  line-height: 1;
}

.toolbar__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.toolbar :deep(.p-select) {
  height: var(--control-h);
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

/* display: block, а не flex: у flex-контейнера text-overflow не применяется
   к анонимному текстовому элементу, поэтому подпись обрезалась бы по букве.
   По вертикали label центрируется самим .p-select (align-items: center). */
.toolbar :deep(.p-select-label) {
  display: block;
  min-width: 0;
  line-height: 1;
  padding-block: 0;
  text-overflow: ellipsis;
}

/* Единственная перестройка панели: поиск уходит на свою строку во всю ширину,
   под ним — селект с кнопкой направления и кнопки вида. */
@media (max-width: 640px) {
  .toolbar {
    flex-wrap: wrap;
  }

  .toolbar__search {
    flex-basis: 100%;
    max-width: none;
    /* Строка поиска занимает всю ширину, пол в 140px здесь не нужен */
    min-width: 0;
  }

  /* basis 0, а не auto: ширина строки не зависит от длины подписи,
     поэтому селект с кнопкой направления и переключатель вида всегда
     остаются в одной строке */
  .toolbar__sort {
    flex: 1 1 0;
    min-width: 0;
    margin-inline-start: 0;
  }

  .toolbar__select {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
  }

  .toolbar__actions {
    margin-inline-start: auto;
  }
}
</style>
