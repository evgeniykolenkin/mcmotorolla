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
import { useCommentsProbe } from "../composables/useCommentsProbe";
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
 *
 * Новые комментарии панель не вынюхивает сама: таймер (раз в две минуты, один
 * крошечный запрос — время самой свежей строки, а не весь фид) живёт в общем
 * пробнике `useCommentsProbe`. По его сигналу обновляются и список здесь, и
 * счётчик в шапке — одним тиком, поэтому плашка «появились новые» и бейдж
 * колокольчика не расходятся по времени. Второй сигнал — пересчёт фида
 * колокольчика (`revision`): его ручное обновление (наведение или клик по
 * колокольчику) идёт мимо пробника и мгновенно двигает бейджи, так что без этой
 * подписки таблица отставала бы до ближайшего тика. Если пользователь смотрит
 * первую страницу без поиска и фильтра, список тихо перезапрашивается (без маски
 * загрузки и без сброса прокрутки). В остальных случаях — на странице дальше
 * первой, в поиске или в фильтре — тихо подменять строки нельзя: это сдвинет
 * то, что человек читает. Тогда появляется плашка «новые комментарии», а кнопка
 * «Обновить» становится основной (primary) с точкой.
 */
const router = useRouter();
const confirm = useConfirm();
const toast = useToast();
const {
  items: feedItems,
  revision: feedRevision,
  markSeen,
  refresh: refreshNotifications,
  isNew,
} = useCommentNotifications();
const {
  latestAt,
  start: startProbe,
  stop: stopProbe,
} = useCommentsProbe();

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
// Тихое обновление: список уже на экране, маску загрузки не показываем.
const refreshing = ref(false);
const error = ref("");
// Самое свежее, что панель уже показала. Всё, что новее, — повод обновиться.
const latestKnownAt = ref("");
const pendingNew = ref(false);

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
// Сброс фильтров из плашки «новые комментарии» уже сам перезагружает страницу:
// флаг гасит лишний запрос через debounce.
let skipFilterReload = false;
// Пока панель уточняет верхнюю границу через `latestCreatedAt` (страница дальше
// первой, поиск, фильтр), сравнивать фид колокольчика не с чем: `latestKnownAt`
// ещё старый. Без этого флага сигнал `revision` ложно зажигал бы подсветку сразу
// после ручного обновления — ровно в тот момент, когда пользователь её погасил.
let syncingLatest = false;

const totalAll = computed(() => counts.value.games + counts.value.movies);
const searchApplied = computed(
  () => targetType.value !== "all" || search.value.trim().length > 0,
);
// Тихо подменять строки можно только там, где пользователь ничего не читает
// построчно: первая страница, без поиска и без фильтра.
const canAutoRefresh = computed(
  () => first.value === 0 && !searchApplied.value,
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

onMounted(() => {
  loadAll();
  // Таймер общий с колокольчиком: панель лишь подписывается на его сигнал.
  startProbe();
});

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
  stopProbe();
});

/**
 * Что делать, когда в базе появилось что-то новее показанного. Тихо подменяем
 * строки только там, где это не сдвинет читаемое; иначе — плашка и подсветка.
 */
function onNewSignal() {
  if (canAutoRefresh.value) silentRefresh();
  else pendingNew.value = true;
}

// Сигнал пробника: в базе появилось что-то новее показанного. Колокольчик в этот
// же момент перезапрашивает свой фид, поэтому бейдж и таблица меняются вместе.
watch(latestAt, () => {
  if (!latestAt.value) return;
  if (
    latestKnownAt.value &&
    parseTime(latestAt.value) <= parseTime(latestKnownAt.value)
  ) {
    return;
  }

  onNewSignal();
});

// Второй сигнал — пересчёт фида колокольчика. Ручное обновление (наведение или
// клик по колокольчику) бейджи двигает сразу, а `latestAt` при этом не меняется:
// без этой подписки таблица догоняла бы только на ближайшем тике. Слушаем
// счётчик, а не `unread`: при замене одного непрочитанного другим длина та же.
watch(feedRevision, () => {
  // Явная загрузка или уже идущее тихое обновление сами покажут свежие данные.
  if (loading.value || refreshing.value || syncingLatest) return;

  // Колокольчик перезапрашивает фид и без новых строк. Обновляем таблицу, только
  // если верхушка фида новее того, что она уже показала.
  const newest = feedItems.value[0]?.createdAt ?? "";
  if (parseTime(newest) <= parseTime(latestKnownAt.value)) return;

  onNewSignal();
});

// Фильтр и поиск меняют первую страницу. Небольшая задержка на ввод, чтобы не
// дёргать базу на каждую букву; переключение типа идёт через неё же — так
// одновременное изменение обоих полей даёт один запрос, а не два.
watch([targetType, search], () => {
  if (skipFilterReload) {
    skipFilterReload = false;
    return;
  }

  if (searchTimer) clearTimeout(searchTimer);

  searchTimer = setTimeout(() => {
    searchTimer = null;
    first.value = 0;
    loadPage();
  }, SEARCH_DEBOUNCE_MS);
});

async function loadPage({ silent = false } = {}) {
  if (!commentsRepository) return false;
  // Тихое обновление не должно ни наслаиваться на другое, ни спорить с явной
  // загрузкой: иначе поздний ответ перезапишет более свежий.
  if (silent && (loading.value || refreshing.value)) return false;

  if (silent) {
    refreshing.value = true;
  } else {
    loading.value = true;
    error.value = "";
  }

  try {
    const page = await commentsRepository.listFeedPage({
      limit: ROWS,
      offset: first.value,
      targetType: targetType.value,
      search: search.value,
    });

    items.value = page.items;
    total.value = page.total;
    error.value = "";
    pendingNew.value = false;

    // Запоминаем верхнюю границу только у «честной» первой страницы: при
    // поиске, фильтре или offset > 0 её первая строка не самая свежая в базе.
    if (first.value === 0 && !searchApplied.value) {
      rememberLatest(page.items);
    } else {
      // Пользователь только что сам обновил список в другом срезе — значит
      // новые он «увидел» (или сознательно отложил). Иначе подсветка загоралась
      // бы снова через две минуты на ровном месте. Запрос дешёвый (один created_at)
      // и не задерживает отрисовку.
      syncingLatest = true;
      commentsRepository
        .latestCreatedAt()
        .then(rememberLatestAt)
        .catch(() => {})
        .finally(() => {
          syncingLatest = false;
        });
    }

    return true;
  } catch (err) {
    // Неудачное тихое обновление не должно стирать уже показанный список.
    if (!silent) {
      error.value = err?.message ?? "Не удалось загрузить комментарии";
      items.value = [];
      total.value = 0;
    }

    return false;
  } finally {
    if (silent) refreshing.value = false;
    else loading.value = false;
  }
}

function parseTime(value) {
  const time = Date.parse(value ?? "");
  return Number.isFinite(time) ? time : 0;
}

function rememberLatest(rows) {
  rememberLatestAt(rows?.[0]?.createdAt);
}

// Сравниваем моменты времени, а не строки: формат created_at может прийти с
// разной долготой долей секунды или со смещением, и «больше строкой» соврёт.
function rememberLatestAt(value) {
  const newest = String(value ?? "");
  if (newest && parseTime(newest) > parseTime(latestKnownAt.value)) {
    latestKnownAt.value = newest;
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

/**
 * Плашка «появились новые»: показываем их, а не просто перерисовываем текущий
 * контекст. Поиск и фильтр сбрасываются — иначе новый комментарий вполне может
 * не попасть в выборку, и нажатие выглядело бы как «ничего не произошло».
 * Обновить в текущем контексте можно кнопкой «Обновить» (она подсвечена).
 */
function showNew() {
  const hadFilters = searchApplied.value;
  pendingNew.value = false;
  skipFilterReload = hadFilters;
  targetType.value = "all";
  search.value = "";
  first.value = 0;
  loadAll();
  refreshNotifications();
}

/**
 * Тихо перезапросить показанную страницу и счётчики по сигналу пробника.
 * Маски загрузки нет: список уже на экране, а прокрутка сохраняется.
 */
async function silentRefresh() {
  const ok = await loadPage({ silent: true });
  if (ok) loadCounts();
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

      <span class="comments-refresh" :class="{ 'is-stale': pendingNew }">
        <Button
          label="Обновить"
          icon="pi pi-refresh"
          :severity="pendingNew ? 'primary' : 'secondary'"
          :outlined="!pendingNew"
          :loading="loading"
          @click="onRefresh"
        />
        <span
          v-if="pendingNew"
          class="comments-refresh__dot"
          aria-hidden="true"
        />
      </span>
    </div>

    <Button
      v-if="pendingNew"
      class="comments-new"
      label="Появились новые комментарии — показать"
      icon="pi pi-arrow-up"
      severity="secondary"
      outlined
      size="small"
      @click="showNew"
    />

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
              <span v-if="data.parentId" class="cell-comment__meta">
                <Tag value="ответ" severity="secondary" />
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

/* Сигнал «в базе появилось новое, но тихо подменять список нельзя»:
   подсвечиваем «Обновить» и добавляем точку, чтобы кнопку не пришлось искать. */
.comments-refresh {
  position: relative;
  display: inline-flex;
}

.comments-refresh__dot {
  position: absolute;
  top: -3px;
  right: -3px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--app-accent);
  box-shadow: 0 0 0 2px var(--app-surface);
  pointer-events: none;
}

/* Кнопка стала основной (primary) — акцентная рамка больше не нужна, остаётся
   мягкий пульс, чтобы глаз зацепился за неё в панели инструментов. */
.comments-refresh.is-stale :deep(.p-button) {
  animation: comments-refresh-pulse 2.4s ease-in-out infinite;
}

.comments-new.comments-new {
  align-self: flex-start;
  max-width: 100%;
  border-color: var(--app-accent);
  background: var(--app-accent-soft);
  color: var(--app-accent);
  /* Подпись длинная: на узком экране переносим её, а не обрезаем. */
  white-space: normal;
  text-align: left;
}

.comments-new.comments-new:enabled:hover {
  border-color: var(--app-accent);
  background: var(--app-accent-soft);
  color: var(--app-accent);
  box-shadow: 0 0 0 2px var(--app-accent-soft);
}

@keyframes comments-refresh-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 var(--app-accent-soft);
  }

  50% {
    box-shadow: 0 0 0 4px var(--app-accent-soft);
  }
}

@media (prefers-reduced-motion: reduce) {
  .comments-refresh.is-stale :deep(.p-button) {
    animation: none;
  }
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
