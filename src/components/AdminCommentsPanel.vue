<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useConfirm } from "primevue/useconfirm";
import { useToast } from "primevue/usetoast";
import Button from "primevue/button";
import DataTable from "primevue/datatable";
import Column from "primevue/column";
import Tag from "primevue/tag";
import Message from "primevue/message";
import InputText from "primevue/inputtext";
import SelectButton from "primevue/selectbutton";
import EmptyState from "./EmptyState.vue";
import { commentsRepository } from "../services/commentsRepository";
import { useAdminTableScroll } from "../composables/useAdminTableScroll";
import { useCommentNotifications } from "../composables/useCommentNotifications";
import { requestCommentFocus } from "../composables/useCommentFocus";
import { formatDateTime, formatRelativeTime } from "../utils/format";

/**
 * Все комментарии сайта — вкладка «Комментарии» панели админа.
 *
 * Список читается страницами по 25: со временем комментариев становится много,
 * а тянуть всё сразу незачем. Сортировка фиксированная — новые сверху, чтобы
 * свежая переписка была на первом экране.
 *
 * Клик по строке открывает материал и подсвечивает комментарий — тем же
 * способом, что и уведомление в шапке. Комментарии к черновикам тоже попадают
 * в список: их видит только владелец (RLS), и именно они чаще всего требуют
 * внимания до публикации.
 */
const router = useRouter();
const confirm = useConfirm();
const toast = useToast();
const { markSeen, refresh: refreshNotifications, isNew } =
  useCommentNotifications();

const TYPE_OPTIONS = [
  { label: "Все", value: "all" },
  { label: "Игры", value: "game" },
  { label: "Фильмы", value: "movie" },
];
const ROWS = 25;
const SEARCH_DEBOUNCE_MS = 300;

const targetType = ref("all");
const search = ref("");
const first = ref(0);
const items = ref([]);
const total = ref(0);
const counts = ref({ games: 0, movies: 0 });
const loading = ref(false);
const error = ref("");

const {
  tableWrap,
  tableScrollable,
  tableDragging,
  onTablePointerDown,
  onTablePointerMove,
  onTablePointerUp,
  onTablePointerCancel,
  onTableClickCapture,
  onTableDragStart,
} = useAdminTableScroll();

let searchTimer = null;

const totalAll = computed(() => counts.value.games + counts.value.movies);
const searchApplied = computed(
  () => targetType.value !== "all" || search.value.trim().length > 0,
);
const emptyTitle = computed(() =>
  searchApplied.value ? "Ничего не нашлось" : "Комментариев пока нет",
);
const emptyText = computed(() =>
  searchApplied.value
    ? "Попробуйте другой запрос или сбросьте фильтр."
    : "Как только гости начнут писать, их сообщения появятся здесь — новые сверху.",
);

const confirmAction = {
  rejectProps: { label: "Отмена", severity: "secondary", outlined: true },
};

onMounted(loadAll);

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
});

// Фильтр и поиск меняют первую страницу. Небольшая задержка на ввод, чтобы не
// дёргать базу на каждую букву; переключение типа идёт через неё же — так
// одновременное изменение обоих полей даёт один запрос, а не два.
watch([targetType, search], () => {
  if (searchTimer) clearTimeout(searchTimer);

  searchTimer = setTimeout(() => {
    searchTimer = null;
    first.value = 0;
    loadPage();
  }, SEARCH_DEBOUNCE_MS);
});

async function loadPage() {
  if (!commentsRepository) return;

  loading.value = true;
  error.value = "";

  try {
    const page = await commentsRepository.listFeedPage({
      limit: ROWS,
      offset: first.value,
      targetType: targetType.value,
      search: search.value,
    });

    items.value = page.items;
    total.value = page.total;
  } catch (err) {
    error.value = err?.message ?? "Не удалось загрузить комментарии";
    items.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

// Счётчики вспомогательные: если они не загрузились, список всё равно покажем.
async function loadCounts() {
  if (!commentsRepository) return;

  try {
    counts.value = await commentsRepository.countFeedByType();
  } catch {
    /* оставляем прежние значения */
  }
}

async function loadAll() {
  await Promise.all([loadPage(), loadCounts()]);
}

function onPage(event) {
  first.value = event.first;
  loadPage();
}

function onRefresh() {
  loadAll();
  refreshNotifications();
}

function resetFilters() {
  targetType.value = "all";
  search.value = "";
  first.value = 0;
}

async function openComment(item) {
  if (!item?.targetSlug) return;

  markSeen(item);
  requestCommentFocus(item.id);

  try {
    await router.push({
      name: item.targetType === "movie" ? "movie" : "game",
      params: { slug: item.targetSlug },
      hash: `#comment-${item.id}`,
    });
  } catch {
    /* переход отменён — ничего страшного */
  }
}

function onRowClick({ data }) {
  openComment(data);
}

// Новые строки подсвечиваются полосой слева: фон под курсором остаётся
// рабочим, а глаз цепляется за акцент там, где ещё не открывали комментарий.
function rowClass(data) {
  return isNew(data) ? "is-new" : "";
}

function askDelete(item) {
  confirm.require({
    ...confirmAction,
    header: "Удалить комментарий?",
    message: `Сообщение ${item.authorName || "анонима"} к «${
      item.targetTitle || "материалу"
    }» исчезнет безвозвратно.`,
    icon: "pi pi-exclamation-triangle",
    acceptProps: { label: "Удалить", severity: "danger" },
    accept: async () => {
      try {
        await commentsRepository.remove(item.id);
        toast.add({
          severity: "success",
          summary: "Комментарий удалён",
          life: 2400,
        });
        await afterDelete();
      } catch (err) {
        toast.add({
          severity: "error",
          summary: err?.message ?? "Не удалось удалить комментарий",
          life: 4000,
        });
      }
    },
  });
}

async function afterDelete() {
  // Удалили последнюю строку страницы — показываем предыдущую.
  if (items.value.length === 1 && first.value > 0) {
    first.value = Math.max(0, first.value - ROWS);
  }

  await loadAll();
  refreshNotifications();
}
</script>

<template>
  <div id="admin-panel-comments" role="tabpanel" class="admin-panel">
    <Message v-if="error" severity="error" :closable="false">
      {{ error }}
      <Button label="Повторить" size="small" text @click="loadAll" />
    </Message>

    <div class="mini-stats">
      <div class="mini-stat surface">
        <span class="mini-stat__value">{{ totalAll }}</span>
        <span class="mini-stat__label muted">всего комментариев</span>
      </div>
      <div class="mini-stat surface">
        <span class="mini-stat__value">{{ counts.games }}</span>
        <span class="mini-stat__label muted">к играм</span>
      </div>
      <div class="mini-stat surface">
        <span class="mini-stat__value">{{ counts.movies }}</span>
        <span class="mini-stat__label muted">к фильмам</span>
      </div>
    </div>

    <div class="comments-toolbar surface">
      <SelectButton
        v-model="targetType"
        :options="TYPE_OPTIONS"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        aria-label="Тип материала"
      />

      <span class="comments-toolbar__search">
        <i class="pi pi-search" aria-hidden="true" />
        <InputText
          v-model="search"
          placeholder="Текст или автор"
          class="comments-toolbar__input"
          aria-label="Поиск по комментариям"
          @keydown.escape="search = ''"
        />
        <button
          v-if="search"
          type="button"
          class="comments-toolbar__clear"
          aria-label="Очистить поиск"
          v-tooltip.top="'Очистить поиск'"
          @click="search = ''"
        >
          <i class="pi pi-times" />
        </button>
      </span>

      <Button
        label="Обновить"
        icon="pi pi-refresh"
        severity="secondary"
        outlined
        :loading="loading"
        @click="onRefresh"
      />
    </div>

    <div
      v-if="items.length"
      ref="tableWrap"
      class="admin-table-scroll"
      :class="{
        'is-scrollable': tableScrollable,
        'is-dragging': tableDragging,
      }"
      @pointerdown="onTablePointerDown"
      @pointermove="onTablePointerMove"
      @pointerup="onTablePointerUp"
      @pointercancel="onTablePointerCancel"
      @dragstart="onTableDragStart"
      @click.capture="onTableClickCapture"
    >
      <DataTable
        :value="items"
        data-key="id"
        :loading="loading"
        :first="first"
        :rows="ROWS"
        :total-records="total"
        lazy
        paginator
        scrollable
        row-hover
        class="admin-table surface"
        :row-class="rowClass"
        @page="onPage"
        @row-click="onRowClick"
      >
        <Column header="Комментарий" style="min-width: 340px">
          <template #body="{ data }">
            <div class="cell-comment">
              <span class="cell-comment__text">{{ data.body }}</span>
              <span
                v-if="isNew(data) || data.parentId"
                class="cell-comment__meta"
              >
                <Tag v-if="isNew(data)" value="новый" severity="success" />
                <Tag v-if="data.parentId" value="ответ" severity="secondary" />
              </span>
            </div>
          </template>
        </Column>

        <Column header="Материал" style="width: 250px">
          <template #body="{ data }">
            <div class="cell-item">
              <button
                v-if="data.targetSlug"
                type="button"
                class="cell-item__title cell-item__link"
                @click.stop="openComment(data)"
              >
                {{ data.targetTitle || "Без названия" }}
              </button>
              <span v-else class="cell-item__title muted">
                {{ data.targetTitle || "Материал удалён" }}
              </span>
              <span class="cell-item__meta muted">
                <Tag
                  :value="data.targetType === 'movie' ? 'Фильм' : 'Игра'"
                  severity="secondary"
                />
                <Tag
                  v-if="data.targetPublished === false"
                  value="Черновик"
                  severity="warn"
                  v-tooltip.top="
                    'Материал не опубликован — виден только владельцу'
                  "
                />
              </span>
            </div>
          </template>
        </Column>

        <Column header="Автор" style="width: 150px">
          <template #body="{ data }">
            <span class="cell-author">{{ data.authorName || "Аноним" }}</span>
          </template>
        </Column>

        <Column header="Дата" style="width: 200px">
          <template #body="{ data }">
            <div class="cell-date">
              <span>{{ formatDateTime(data.createdAt) }}</span>
              <span class="muted">{{
                formatRelativeTime(data.createdAt)
              }}</span>
            </div>
          </template>
        </Column>

        <Column header="" style="width: 96px">
          <template #body="{ data }">
            <div class="cell-actions">
              <Button
                v-tooltip.top="'Перейти'"
                icon="pi pi-external-link"
                text
                rounded
                size="small"
                severity="secondary"
                aria-label="Перейти"
                :disabled="!data.targetSlug"
                @pointerdown.stop
                @click.stop="openComment(data)"
              />
              <Button
                v-tooltip.top="'Удалить'"
                icon="pi pi-trash"
                text
                rounded
                size="small"
                severity="danger"
                aria-label="Удалить"
                @pointerdown.stop
                @click.stop="askDelete(data)"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>

    <EmptyState
      v-else-if="!loading && !error"
      icon="pi pi-comments"
      :title="emptyTitle"
      :text="emptyText"
    >
      <Button
        v-if="searchApplied"
        label="Сбросить фильтр"
        icon="pi pi-filter-slash"
        outlined
        @click="resetFilters"
      />
    </EmptyState>
  </div>
</template>

<style scoped src="../styles/admin-catalog.css"></style>

<style scoped>
.comments-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px;
}

.comments-toolbar__search {
  position: relative;
  flex: 1 1 240px;
  display: flex;
  align-items: center;
  min-width: 0;
}

.comments-toolbar__search > i.pi-search {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--app-text-muted);
  font-size: 0.85rem;
  line-height: 1;
  pointer-events: none;
}

.comments-toolbar__input {
  width: 100%;
  padding-left: 34px;
  padding-right: 34px;
}

.comments-toolbar__clear {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--app-text-muted);
  font-size: 0.78rem;
  cursor: pointer;
}

.comments-toolbar__clear:hover {
  background: var(--app-surface-2);
  color: var(--app-text);
}

.cell-comment {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.cell-comment__text {
  display: -webkit-box;
  overflow: hidden;
  font-size: 0.9rem;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.cell-comment__meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.admin-table :deep(.p-datatable-tbody > tr.is-new > td:first-child) {
  box-shadow: inset 3px 0 0 var(--app-accent);
}

.cell-item__meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cell-item__link {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.cell-item__link:hover {
  color: var(--app-accent);
}

.cell-author {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-table :deep(.p-paginator) {
  border-top: 1px solid var(--app-border);
  background: transparent;
}

@media (max-width: 640px) {
  .comments-toolbar {
    align-items: stretch;
  }

  .comments-toolbar__search {
    order: 2;
    flex-basis: 100%;
  }
}
</style>
