<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { useConfirm } from "primevue/useconfirm";
import { useToast } from "primevue/usetoast";
import Button from "primevue/button";
import DataTable from "primevue/datatable";
import Column from "primevue/column";
import Tag from "primevue/tag";
import Message from "primevue/message";
import CatalogFormDialog from "./CatalogFormDialog.vue";
import RatingBadge from "./RatingBadge.vue";
import StatusBadge from "./StatusBadge.vue";
import EmptyState from "./EmptyState.vue";
import { getCatalog } from "../config/catalogs";
import { useCatalog } from "../composables/useCatalog";
import { useAuth } from "../composables/useAuth";

const props = defineProps({
  catalogKey: { type: String, required: true },
});

const route = useRoute();
const router = useRouter();
const confirm = useConfirm();
const toast = useToast();

const catalog = getCatalog(props.catalogKey);
const { allItems, loading, error, stats, ensureLoaded, refresh, remove } =
  useCatalog(catalog);
const { isOwner } = useAuth();

const formVisible = ref(false);
const editing = ref(null);

const tableWrap = ref(null);
const tableScrollable = ref(false);
const tableDragging = ref(false);

const DRAG_THRESHOLD_PX = 5;

let tableResizeObserver = null;
let dragPointerId = null;
let dragContainer = null;
let dragStartX = 0;
let dragStartY = 0;
let dragStartScrollLeft = 0;
let dragMoved = false;
let suppressClick = false;

const draftCount = computed(
  () => allItems.value.filter((item) => !item.published).length,
);

const confirmAction = {
  rejectProps: { label: "Отмена", severity: "secondary", outlined: true },
};

onMounted(ensureLoaded);

watch(
  () => [isOwner.value, route.query.create],
  ([owner, create]) => {
    if (owner && create === "1") {
      openCreate();
      const query = { ...route.query };
      delete query.create;
      query.tab = catalog.admin.tab;
      router.replace({ name: "admin", query });
    }
  },
  { immediate: true },
);

watch(
  tableWrap,
  async (wrapper) => {
    tableResizeObserver?.disconnect();
    tableResizeObserver = null;
    tableScrollable.value = false;

    if (!wrapper) return;

    await nextTick();
    if (tableWrap.value !== wrapper) return;

    const container = wrapper.querySelector(".p-datatable-table-container");
    if (!(container instanceof HTMLElement)) return;

    const updateScrollable = () => {
      tableScrollable.value = container.scrollWidth > container.clientWidth + 1;
    };

    updateScrollable();

    if (typeof ResizeObserver === "undefined") return;

    tableResizeObserver = new ResizeObserver(updateScrollable);
    tableResizeObserver.observe(container);

    const table = container.querySelector(".p-datatable-table");
    if (table) tableResizeObserver.observe(table);
  },
  { flush: "post" },
);

onBeforeUnmount(() => {
  tableResizeObserver?.disconnect();
  tableResizeObserver = null;
});

function openCreate() {
  editing.value = null;
  formVisible.value = true;
}

function openEdit(item) {
  editing.value = item;
  formVisible.value = true;
}

function onRowClick({ data }) {
  if (!data?.slug) return;
  router.push({ name: catalog.routes.detail, params: { slug: data.slug } });
}

function onSaved(saved, wasEdit) {
  toast.add({
    severity: "success",
    summary: wasEdit ? catalog.form.savedEdit : catalog.form.savedCreate,
    detail: saved.title,
    life: 2600,
  });
}

function askDelete(item) {
  confirm.require({
    ...confirmAction,
    header: catalog.form.deleteHeader,
    message: catalog.form.deleteMessage(item.title),
    icon: "pi pi-exclamation-triangle",
    acceptProps: { label: "Удалить", severity: "danger" },
    accept: async () => {
      await remove(item.id);
      toast.add({
        severity: "success",
        summary: catalog.form.deleted,
        detail: item.title,
        life: 2600,
      });
    },
  });
}

function findTableScrollContainer(target) {
  if (!(target instanceof Element)) return null;

  const table = target.closest(".p-datatable-table");
  const container = table?.closest(".p-datatable-table-container");

  return container instanceof HTMLElement ? container : null;
}

function resetTableDrag() {
  if (
    dragPointerId !== null &&
    tableWrap.value?.hasPointerCapture?.(dragPointerId)
  ) {
    tableWrap.value.releasePointerCapture(dragPointerId);
  }

  dragPointerId = null;
  dragContainer = null;
  dragMoved = false;
  tableDragging.value = false;
}

function onTablePointerDown(event) {
  if (event.pointerType !== "mouse" || event.button !== 0) return;

  suppressClick = false;

  const container = findTableScrollContainer(event.target);
  if (!container) return;
  if (container.scrollWidth <= container.clientWidth + 1) return;

  dragPointerId = event.pointerId;
  dragContainer = container;
  dragStartX = event.clientX;
  dragStartY = event.clientY;
  dragStartScrollLeft = container.scrollLeft;
  dragMoved = false;
}

function onTablePointerMove(event) {
  if (dragPointerId !== event.pointerId || !dragContainer) return;

  if ((event.buttons & 1) === 0) {
    resetTableDrag();
    return;
  }

  const dx = event.clientX - dragStartX;
  const dy = event.clientY - dragStartY;

  if (!dragMoved) {
    if (Math.abs(dx) < DRAG_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) {
      return;
    }

    dragMoved = true;
    tableDragging.value = true;
    window.getSelection()?.removeAllRanges();
    tableWrap.value?.setPointerCapture?.(dragPointerId);
  }

  event.preventDefault();

  const maxScrollLeft = dragContainer.scrollWidth - dragContainer.clientWidth;
  dragContainer.scrollLeft = Math.min(
    maxScrollLeft,
    Math.max(0, dragStartScrollLeft - dx),
  );
}

function onTablePointerUp(event) {
  if (dragPointerId !== event.pointerId) return;
  if (dragMoved) suppressClick = true;
  resetTableDrag();
}

function onTablePointerCancel(event) {
  if (dragPointerId !== event.pointerId) return;
  resetTableDrag();
}

function onTableClickCapture(event) {
  if (!suppressClick) return;

  suppressClick = false;
  event.preventDefault();
  event.stopPropagation();
}

function onTableDragStart(event) {
  if (dragPointerId !== null) event.preventDefault();
}

defineExpose({ openCreate });
</script>

<template>
  <div :id="`admin-panel-${catalog.key}`" role="tabpanel" class="admin-panel">
    <Message v-if="error" severity="error" :closable="false">
      {{ error }}
      <Button label="Повторить" size="small" text @click="refresh" />
    </Message>

    <div class="mini-stats">
      <div class="mini-stat surface">
        <span class="mini-stat__value">{{ allItems.length }}</span>
        <span class="mini-stat__label muted">всего записей</span>
      </div>
      <div class="mini-stat surface">
        <span class="mini-stat__value">{{ stats.count }}</span>
        <span class="mini-stat__label muted">опубликовано</span>
      </div>
      <div class="mini-stat surface">
        <span class="mini-stat__value">{{ draftCount }}</span>
        <span class="mini-stat__label muted"
          >черновики (их видишь только ты)</span
        >
      </div>
    </div>

    <div
      v-if="allItems.length"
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
        :value="allItems"
        data-key="id"
        :loading="loading"
        scrollable
        row-hover
        class="admin-table surface"
        @row-click="onRowClick"
      >
        <Column :header="catalog.labels.item" style="min-width: 220px">
          <template #body="{ data }">
            <div class="cell-item">
              <RouterLink
                :to="{
                  name: catalog.routes.detail,
                  params: { slug: data.slug },
                }"
                class="cell-item__title"
              >
                {{ data.title }}
              </RouterLink>
              <span class="cell-item__meta muted">
                {{ data.category }}
                <template v-if="data.genre"> · {{ data.genre }}</template>
              </span>
            </div>
          </template>
        </Column>

        <Column header="Оценка" style="width: 104px">
          <template #body="{ data }">
            <RatingBadge :rating="data.rating" size="sm" />
          </template>
        </Column>

        <Column :header="catalog.date.columnLabel" style="width: 176px">
          <template #body="{ data }">
            <div class="cell-date">
              <span :class="{ muted: !data.finishedAt }">
                {{
                  data.finishedAt
                    ? catalog.date.format(data.finishedAt)
                    : catalog.date.unknown
                }}
              </span>
              <span v-if="data.duration" class="muted">
                {{ catalog.duration.format(data.duration) }}
              </span>
            </div>
          </template>
        </Column>

        <Column header="Статус" style="width: 144px">
          <template #body="{ data }">
            <StatusBadge
              :status="data.status"
              :labels="catalog.statusLabels"
              :short-labels="catalog.statusShortLabels"
              variant="inline"
            />
          </template>
        </Column>

        <Column header="Публикация" style="width: 140px">
          <template #body="{ data }">
            <Tag
              v-if="data.published"
              value="Опубликовано"
              severity="success"
            />
            <Tag v-else value="Черновик" severity="warn" />
          </template>
        </Column>

        <Column header="" style="width: 108px">
          <template #body="{ data }">
            <div class="cell-actions">
              <Button
                v-tooltip.top="'Редактировать'"
                icon="pi pi-pencil"
                text
                rounded
                size="small"
                severity="secondary"
                aria-label="Редактировать"
                @pointerdown.stop
                @click.stop="openEdit(data)"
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
      :icon="catalog.hero.icon"
      :title="catalog.admin.emptyTitle"
      :text="catalog.admin.emptyText"
    >
      <Button
        :label="catalog.admin.addLabel"
        icon="pi pi-plus"
        @click="openCreate"
      />
    </EmptyState>

    <CatalogFormDialog
      v-if="isOwner"
      v-model="formVisible"
      :catalog="catalog"
      :item="editing"
      @saved="onSaved"
    />
  </div>
</template>

<style scoped src="../styles/admin-catalog.css"></style>
