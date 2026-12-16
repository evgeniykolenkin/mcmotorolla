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

const { search, sortBy } = useCatalog(props.catalog)
const sortOptions = computed(() => catalogSortOptions(props.catalog))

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

    <Select
      v-model="sortBy"
      :options="sortOptions"
      option-label="label"
      option-value="value"
      aria-label="Сортировка"
      class="toolbar__select"
    />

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
  gap: 12px;
  padding: 12px;
  flex-wrap: wrap;
}

.toolbar__search {
  position: relative;
  flex: 1 1 260px;
  max-width: 460px;
  display: flex;
  align-items: center;
  min-width: 0;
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

/* Ширина не зависит от выбранной подписи: иначе длинное значение
   («По статусу прохождения») растягивает селект и ломает строку тулбара.
   Контент шире базиса обрезается многоточием в .p-select-label. */
.toolbar__select {
  flex: 0 1 264px;
  min-width: 0;
  margin-inline-start: auto;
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

/* Пока панель ещё не перестроилась в столбик, поиск и сортировка сжимаются
   сильнее: поиск, селект и кнопки остаются в одной строке уже с ~640px,
   вместо того чтобы кнопки падали на пустую вторую строку. Порог 760px, а не
   740: с резервом под скроллбар (`scrollbar-gutter`) десктопные базисы
   перестают помещаться в строку уже с ~751px */
@media (max-width: 760px) {
  .toolbar__search {
    flex: 1 1 180px;
  }

  .toolbar__select {
    flex: 0 1 220px;
  }
}

@media (max-width: 640px) {
  .toolbar__search {
    flex-basis: 100%;
    max-width: none;
  }

  .toolbar__select {
    /* basis 0, а не auto: ширина строки не зависит от длины подписи,
       поэтому селект и переключатель вида всегда остаются в одной строке */
    flex: 1 1 0;
    min-width: 0;
    margin-inline-start: 0;
  }

  .toolbar__actions {
    margin-inline-start: auto;
  }
}
</style>
