<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import Message from 'primevue/message'
import Skeleton from 'primevue/skeleton'
import SelectButton from 'primevue/selectbutton'
import CatalogHero from '../components/CatalogHero.vue'
import CatalogStats from '../components/CatalogStats.vue'
import CatalogToolbar from '../components/CatalogToolbar.vue'
import CatalogCard from '../components/CatalogCard.vue'
import EmptyState from '../components/EmptyState.vue'
import ScrollTopButton from '../components/ScrollTopButton.vue'
import { getCatalog } from '../config/catalogs'
import { useCatalog } from '../composables/useCatalog'
import { useAuth } from '../composables/useAuth'

const props = defineProps({
  catalogKey: { type: String, default: 'games' }
})

const router = useRouter()
const catalog = getCatalog(props.catalogKey)
const {
  filteredItems,
  stats,
  search,
  loading,
  loaded,
  error,
  ensureLoaded,
  refresh,
  resetFilters
} = useCatalog(catalog)

const { isOwner } = useAuth()

const VIEW_STORAGE_KEY = `mcmotorolla.${catalog.key}-view.v1`
const viewOptions = [
  { value: 'grid', label: 'Сетка', icon: 'pi pi-th-large' },
  { value: 'list', label: 'Список', icon: 'pi pi-list' }
]

/** Режим списка запоминаем в браузере: после перезагрузки он остаётся прежним. */
function readViewMode() {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

const viewMode = ref(readViewMode())

watch(viewMode, (value) => {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, value)
  } catch {
    /* приватный режим — просто не запоминаем */
  }
})

const resultsTitle = computed(() => {
  if (loading.value && !loaded.value) return `Загружаем ${catalog.labels.plural}…`

  const total = catalog.labels.total(stats.value.count)
  return search.value.trim()
    ? catalog.labels.found(total, filteredItems.value.length)
    : total
})

const resultsClass = computed(() => (viewMode.value === 'list' ? 'catalog-list' : 'card-grid'))
const showViewToggle = computed(() => loaded.value && stats.value.count > 0)

onMounted(ensureLoaded)

function openCreate() {
  router.push({ name: 'admin', query: { tab: catalog.admin.tab, create: '1' } })
}
</script>

<template>
  <div class="page">
    <div class="container stack">
      <CatalogHero :catalog="catalog" />

      <CatalogStats :catalog="catalog" />

      <CatalogToolbar :catalog="catalog">
        <template #actions>
          <span id="catalog-view-label" class="visually-hidden">{{ catalog.labels.viewAria }}</span>
          <SelectButton
            v-if="showViewToggle"
            v-model="viewMode"
            :options="viewOptions"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            aria-labelledby="catalog-view-label"
            class="view-toggle"
          >
            <template #option="{ option }">
              <span class="view-toggle__option" :title="option.label">
                <i :class="option.icon" aria-hidden="true" />
                <span class="visually-hidden">{{ option.label }}</span>
              </span>
            </template>
          </SelectButton>
        </template>
      </CatalogToolbar>

      <Message v-if="error" severity="error" :closable="false">
        {{ error }}
        <Button label="Повторить" size="small" text @click="refresh" />
      </Message>

      <div class="results-head">
        <h2 class="section-title">{{ resultsTitle }}</h2>
      </div>

      <div v-if="loading && !loaded" :class="resultsClass">
        <template v-if="viewMode === 'grid'">
          <div v-for="index in 6" :key="index" class="skeleton-card surface">
            <Skeleton height="180px" border-radius="0" />
            <div class="skeleton-card__body">
              <Skeleton height="14px" width="80%" />
              <Skeleton height="12px" width="55%" />
            </div>
          </div>
        </template>
        <template v-else>
          <div v-for="index in 6" :key="index" class="skeleton-row surface">
            <div class="skeleton-row__cover">
              <Skeleton border-radius="0" />
            </div>
            <div class="skeleton-row__body">
              <Skeleton height="14px" width="46%" />
              <Skeleton height="12px" width="82%" />
              <Skeleton height="11px" width="34%" />
            </div>
          </div>
        </template>
      </div>

      <div v-else-if="filteredItems.length" :class="resultsClass">
        <CatalogCard
          v-for="item in filteredItems"
          :key="item.id"
          :catalog="catalog"
          :item="item"
          :layout="viewMode"
        />
      </div>

      <EmptyState
        v-else-if="stats.count || loading"
        icon="pi pi-search"
        :title="catalog.labels.noResultsTitle"
        :text="catalog.labels.noResultsText"
      >
        <Button label="Сбросить" icon="pi pi-filter-slash" outlined @click="resetFilters" />
      </EmptyState>

      <EmptyState
        v-else-if="!error"
        :icon="catalog.hero.icon"
        :title="catalog.labels.emptyTitle"
        :text="isOwner ? catalog.labels.emptyOwnerText : catalog.labels.emptyText"
      >
        <Button
          v-if="isOwner"
          :label="catalog.admin.addLabel"
          icon="pi pi-plus"
          @click="openCreate"
        />
      </EmptyState>
    </div>

    <ScrollTopButton />
  </div>
</template>

<style scoped>
.results-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.results-head .section-title {
  min-width: 0;
}

.view-toggle {
  flex: 0 0 auto;
  padding: 2px;
  border: 1px solid var(--app-border);
  border-radius: 11px;
  background: var(--app-surface-2);
}

.view-toggle :deep(.p-togglebutton),
.view-toggle :deep(.p-togglebutton:first-child),
.view-toggle :deep(.p-togglebutton:last-child) {
  width: 32px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--app-text-muted);
  box-shadow: none;
}

.view-toggle :deep(.p-togglebutton-content) {
  padding: 0;
  gap: 0;
}

.view-toggle :deep(.p-togglebutton:not(:disabled):not(.p-togglebutton-checked):hover) {
  background: var(--app-accent-soft);
  color: var(--app-text);
}

.view-toggle :deep(.p-togglebutton.p-togglebutton-checked) {
  background: var(--app-accent);
  border-color: var(--app-accent);
  color: #fff;
}

.view-toggle :deep(.p-togglebutton-checked .p-togglebutton-content) {
  background: transparent;
  box-shadow: none;
}

.view-toggle :deep(.p-togglebutton .pi) {
  font-size: 0.95rem;
}

.view-toggle__option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.catalog-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.skeleton-card {
  overflow: hidden;
}

.skeleton-card__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
}

.skeleton-row {
  display: grid;
  grid-template-columns: 75px minmax(0, 1fr);
  min-height: 100px;
  overflow: hidden;
}

.skeleton-row__cover {
  min-width: 0;
  background: var(--app-surface-2);
}

.skeleton-row__cover :deep(.p-skeleton) {
  width: 100%;
  height: 100%;
  min-height: 100px;
  border-radius: 0;
}

.skeleton-row__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  padding: 10px 16px;
}


@media (max-width: 640px) {
  .view-toggle :deep(.p-togglebutton),
  .view-toggle :deep(.p-togglebutton:first-child),
  .view-toggle :deep(.p-togglebutton:last-child) {
    width: 30px;
  }

  .skeleton-row {
    grid-template-columns: 72px minmax(0, 1fr);
    min-height: 96px;
  }

  .skeleton-row__cover :deep(.p-skeleton) {
    min-height: 96px;
  }

  .skeleton-row__body {
    gap: 5px;
    padding: 8px 12px;
  }
}
</style>

