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

.toolbar__select {
  flex: 0 0 auto;
  min-width: 210px;
  margin-inline-start: auto;
}

.toolbar__actions {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
}

.toolbar :deep(.p-select) {
  height: var(--control-h);
  display: inline-flex;
  align-items: center;
}

.toolbar :deep(.p-select-label) {
  display: flex;
  align-items: center;
  line-height: 1;
  padding-block: 0;
}

@media (max-width: 640px) {
  .toolbar__search {
    flex-basis: 100%;
    max-width: none;
  }

  .toolbar__select {
    flex: 1 1 auto;
    min-width: 0;
    margin-inline-start: 0;
  }

  .toolbar__actions {
    margin-inline-start: auto;
  }
}
</style>
