<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import Message from 'primevue/message'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import CatalogHero from '../components/CatalogHero.vue'
import CatalogStats from '../components/CatalogStats.vue'
import CatalogToolbar from '../components/CatalogToolbar.vue'
import CatalogCard from '../components/CatalogCard.vue'
import CatalogCardSkeleton from '../components/CatalogCardSkeleton.vue'
import EmptyState from '../components/EmptyState.vue'
import ScrollTopButton from '../components/ScrollTopButton.vue'
import { getCatalog } from '../config/catalogs'
import { naturalSortDir, useCatalog } from '../composables/useCatalog'
import { useAuth } from '../composables/useAuth'
import { applyCatalogContext, catalogContextQuery } from '../utils/catalogContext'
import {
  catalogViewClass,
  catalogViewStorageKey,
  readCatalogViewMode
} from '../utils/catalogViewMode'
import { trackGoal } from '../services/metrika'

// Форма создания грузится только владельцу и только в момент открытия:
// посетителям чанк с формой (и парсером ссылок Кинопоиска) не нужен.
const CatalogFormDialog = defineAsyncComponent(() => import('../components/CatalogFormDialog.vue'))

const props = defineProps({
  catalogKey: { type: String, default: 'games' }
})

const route = useRoute()
const router = useRouter()
const catalog = getCatalog(props.catalogKey)
const {
  filteredItems,
  stats,
  search,
  sortBy,
  sortDir,
  loading,
  loaded,
  error,
  ensureLoaded,
  refresh,
  resetFilters
} = useCatalog(catalog)

const { isOwner } = useAuth()
const toast = useToast()

const formVisible = ref(false)

const VIEW_STORAGE_KEY = catalogViewStorageKey(catalog.key)
const viewOptions = [
  { value: 'grid', label: 'Сетка', icon: 'pi pi-th-large' },
  { value: 'list', label: 'Список', icon: 'pi pi-list' }
]

/**
 * Вид каталога запоминаем в браузере: после перезагрузки он остаётся прежним.
 * По умолчанию — список (подробности в utils/catalogViewMode.js): плитки сетки
 * на экран не помещались, а посетитель не догадывался о переключателе.
 */
const viewMode = ref(readCatalogViewMode(catalog.key))

watch(viewMode, (value, previous) => {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, value)
  } catch {
    /* приватный режим — просто не запоминаем */
  }

  // Переключение «Сетка/Список» — цель Метрики view-toggle (параметр view).
  // Сохранённый режим из localStorage сюда не попадает: watch не immediate
  if (value !== previous) trackGoal('view-toggle', { view: value })
})

const resultsTitle = computed(() => {
  if (!loaded.value && !error.value) return `Загружаем ${catalog.labels.plural}…`

  const total = catalog.labels.total(stats.value.count)
  return search.value.trim()
    ? catalog.labels.found(total, filteredItems.value.length)
    : total
})

const resultsClass = computed(() => catalogViewClass(viewMode.value))
const showViewToggle = computed(() => loaded.value && stats.value.count > 0)

// Контекст каталога живёт в адресе: перезагрузка, ссылка из мессенджера и
// «Назад» из карточки возвращают тот же поиск и порядок, что видел пользователь.
applyCatalogContext(route.query, catalog)

watch(
  () => route.query,
  () => applyCatalogContext(route.query, catalog)
)

// Тем же контекстом делятся ссылки карточек — иначе лента «Рядом по подборке»
// на странице записи не узнает, в каком порядке показывать соседей.
const detailContext = computed(() =>
  catalogContextQuery({
    search: search.value,
    sortBy: sortBy.value,
    sortDir: sortDir.value
  })
)

const CONTEXT_SYNC_DELAY = 250
let contextTimer = null
let scrollFrame = null
/**
 * Позиция страницы до перестроения списка.
 *
 * Отсчёт «не прокручиваем вниз» идёт от неё, а не от window.scrollY в момент
 * прокрутки: при фильтрации, резко сокращающей выдачу, документ на кадр
 * становится короче экрана, и браузер сам прижимает scrollY к нулю. Если
 * сравнивать с уже сброшенным значением, прокрутка к панели не случится.
 */
let scrollStartY = 0

// Панель поиска и сортировки: при смене фильтра страница поднимается к ней, а
// не к hero. Роутер такие replace не прокручивает (meta.keepQueryScroll).
const toolbarRef = ref(null)
const STICKY_GAP = 10 // зазор панели под шапкой: top в .toolbar

/**
 * Позиция элемента в потоке документа.
 *
 * offsetTop здесь не годится: у sticky-элемента Chrome отдаёт позицию уже со
 * сдвигом липкости (при scrollY = 1400 и top: 86 тулбар «лежит» на 1486).
 * Поэтому на один синхронный замер снимаем sticky — раскладка от этого не
 * меняется (sticky занимает то же место в потоке), а rect даёт настоящую
 * позицию. Кадр не перерисовывается: стиль возвращается до возврата из функции.
 */
function naturalTop(element) {
  const inline = element.style.position
  element.style.position = 'static'
  const top = element.getBoundingClientRect().top + window.scrollY
  element.style.position = inline
  return top
}

/** Куда поднять страницу, чтобы панель встала на своё липкое место. */
function resultsAnchor() {
  // CatalogToolbar — компонент, сам <div class="toolbar"> лежит в $el.
  const element = toolbarRef.value?.$el ?? toolbarRef.value
  if (!(element instanceof HTMLElement)) return null

  // top панели задан через calc() — берём вычисленное значение. Если браузер
  // вернул нерезолвленную формулу, считаем от высоты липкой шапки.
  const stickyTop = parseFloat(getComputedStyle(element).top)
  const headerHeight = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--app-header-height')
  )
  const offset = Number.isFinite(stickyTop) ? stickyTop : (headerHeight || 76) + STICKY_GAP

  return Math.max(0, naturalTop(element) - offset)
}

/**
 * Новый порядок списка: поднимаем к панели фильтров, но никогда не вниз.
 *
 * Прокрутка ждёт два кадра: PrimeVue при открытии списка сортировки зовёт
 * scrollIntoView на выбранной опции — если ехать сразу, его выравнивание
 * перебьёт нашу прокрутку и страница останется у оверлея.
 */
function scheduleScrollToResults() {
  if (scrollFrame) cancelAnimationFrame(scrollFrame)

  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = requestAnimationFrame(async () => {
      scrollFrame = null

      // Ждём отрисовку: после фильтра высота страницы могла уменьшиться.
      await nextTick()

      const top = resultsAnchor()
      if (top === null || scrollStartY <= top + 4) return

      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' })
    })
  })
}

/** Контекст пришёл из адреса (F5, «Назад», прямая ссылка) — прокрутку не трогаем. */
function contextMatchesUrl() {
  const next = catalogContextQuery({
    search: search.value,
    sortBy: sortBy.value,
    sortDir: sortDir.value
  })
  const sort = typeof route.query.sort === 'string' ? route.query.sort : ''
  const q = typeof route.query.q === 'string' ? route.query.q : ''
  const dir = typeof route.query.dir === 'string' ? route.query.dir : ''
  return (next.sort ?? '') === sort && (next.q ?? '') === q && (next.dir ?? '') === dir
}

function writeContext() {
  const next = catalogContextQuery({
    search: search.value,
    sortBy: sortBy.value,
    sortDir: sortDir.value
  })
  const current = route.query
  const currentSort = typeof current.sort === 'string' ? current.sort : ''
  const currentQ = typeof current.q === 'string' ? current.q : ''
  const currentDir = typeof current.dir === 'string' ? current.dir : ''

  if (
    currentSort === (next.sort ?? '') &&
    currentQ === (next.q ?? '') &&
    currentDir === (next.dir ?? '')
  ) {
    return
  }

  router
    .replace({
      name: route.name ?? catalog.routes.list,
      params: route.params,
      query: next
    })
    .catch(() => {
      /* навигацию отменил следующий переход — адрес обновит он */
    })
}

// Цели Метрики: search-use — ввод в поиск, filter-use — смена сортировки.
// Поиск набирается посимвольно, поэтому search-use уходит один раз после
// паузы; сортировка меняется одним кликом и считается сразу. Возврат к
// значениям по умолчанию (пустой поиск, сортировка «added» в естественном
// направлении) и контекст из адреса целями не считаются.
const SEARCH_GOAL_DELAY = 700
let searchGoalTimer = null

function scheduleSearchGoal() {
  clearTimeout(searchGoalTimer)
  searchGoalTimer = setTimeout(() => {
    searchGoalTimer = null
    if (search.value.trim().length > 0) trackGoal('search-use')
  }, SEARCH_GOAL_DELAY)
}

// Поиск набирается посимвольно — не дёргаем роутер на каждую букву. Прокрутка
// нужна только от действий пользователя: контекст из адреса уже стоит на месте.
watch([search, sortBy, sortDir], ([nextSearch], [prevSearch]) => {
  if (!contextMatchesUrl()) {
    // Позицию запоминаем только для первого события серии (быстрый набор):
    // следующие символы приходят, когда страница уже перестроилась.
    if (!scrollFrame) scrollStartY = window.scrollY
    scheduleScrollToResults()

    if (nextSearch !== prevSearch) {
      scheduleSearchGoal()
    } else if (sortBy.value !== 'added' || sortDir.value !== naturalSortDir('added')) {
      // Порядок списка изменили и он не по умолчанию — цель filter-use
      trackGoal('filter-use')
    }
  }

  clearTimeout(contextTimer)
  contextTimer = setTimeout(writeContext, CONTEXT_SYNC_DELAY)
})

onBeforeUnmount(() => {
  clearTimeout(contextTimer)
  clearTimeout(searchGoalTimer)
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
})

onMounted(() => {
  ensureLoaded()
  writeContext()
})

// Создание открывается здесь же, без перехода в админку: форма пишет в общий
// стор каталога, поэтому список, счётчики и заглушка обновляются сразу.
function openCreate() {
  formVisible.value = true
}

function onSaved(saved) {
  toast.add({
    severity: 'success',
    summary: catalog.form.savedCreate,
    detail: saved.title,
    life: 2600
  })
}
</script>

<template>
  <div class="page">
    <div class="container stack">
      <CatalogHero :catalog="catalog" />

      <CatalogStats :catalog="catalog" />

      <CatalogToolbar ref="toolbarRef" :catalog="catalog">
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
          <span v-if="isOwner" class="create-control">
            <button
              type="button"
              class="create-control__button"
              :aria-label="catalog.admin.addLabel"
              @click="openCreate"
            >
              <i class="pi pi-plus" aria-hidden="true" />
            </button>
          </span>
        </template>
      </CatalogToolbar>

      <Message v-if="error" severity="error" :closable="false">
        {{ error }}
        <Button label="Повторить" size="small" text @click="refresh" />
      </Message>

      <div class="results-head">
        <h2 class="section-title">{{ resultsTitle }}</h2>
      </div>

      <div v-if="!loaded && !error" :class="resultsClass">
        <CatalogCardSkeleton
          v-for="index in 6"
          :key="index"
          :layout="viewMode"
        />
      </div>

      <div v-else-if="filteredItems.length" :class="resultsClass">
        <CatalogCard
          v-for="item in filteredItems"
          :key="item.id"
          :catalog="catalog"
          :item="item"
          :layout="viewMode"
          :context="detailContext"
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

    <CatalogFormDialog
      v-if="isOwner"
      v-model="formVisible"
      :catalog="catalog"
      :item="null"
      @saved="onSaved"
    />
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

/* gap 2px — сегменты не слипаются: активный чуть отделён от соседнего */
.view-toggle {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--app-border);
  border-radius: 11px;
  background: var(--app-surface-2);
  line-height: 1;
}

.view-toggle :deep(.p-togglebutton),
.view-toggle :deep(.p-togglebutton:first-child),
.view-toggle :deep(.p-togglebutton:last-child) {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--app-text-muted);
  box-shadow: none;
  line-height: 1;
}

.view-toggle :deep(.p-togglebutton-content) {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0;
  gap: 0;
  line-height: 1;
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
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.95rem;
  line-height: 1;
}

.view-toggle__option {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  line-height: 1;
}

/* «+» — такой же блок, как переключатель вида: внешняя рамка 1px с padding 2px
   и внутренней кнопкой 32×30 (2 + 32 + 2 = 36px по высоте). Внутренний сегмент
   без своей рамки и фона, поэтому иконка не выглядит тяжелее соседних */
.create-control {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  padding: 2px;
  border: 1px solid var(--app-border);
  border-radius: 11px;
  background: var(--app-surface-2);
  line-height: 1;
}

.create-control__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--app-text-muted);
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.create-control__button:hover {
  background: var(--app-accent-soft);
  color: var(--app-text);
}

.create-control__button:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 2px;
}

.create-control__button .pi {
  font-size: 0.95rem;
  line-height: 1;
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

/* `.catalog-list` переехал в base.css: тем же классом рисует карточки скелетон
   страницы (CatalogPageSkeleton), а scoped-стили другому компоненту не видны */

@media (max-width: 640px) {
  .view-toggle :deep(.p-togglebutton),
  .view-toggle :deep(.p-togglebutton:first-child),
  .view-toggle :deep(.p-togglebutton:last-child),
  .create-control__button {
    width: 30px;
  }
}
</style>

