<script setup>
import { nextTick, onMounted, watch } from "vue";
import { RouterLink } from "vue-router";
import RatingBadge from "./RatingBadge.vue";
import StatusBadge from "./StatusBadge.vue";
import { useAdminTableScroll } from "../composables/useAdminTableScroll";
import { useUpNext } from "../composables/useUpNext";
import { imageSrc } from "../utils/imageSrc";
import { initialsFromTitle } from "../utils/format";

const props = defineProps({
  catalog: { type: Object, required: true },
  current: { type: Object, required: true },
});

const { entries, subtitle, linkContext, allLink } = useUpNext(
  props.catalog,
  () => props.current,
);

// Та же механика, что у эмодзи-пикера: лента тянется мышью, а клик после
// перетаскивания не открывает карточку случайно.
const {
  tableWrap: rail,
  tableDragging: dragging,
  tableScrollable: scrollable,
  refreshScrollable,
  onTablePointerDown,
  onTablePointerMove,
  onTablePointerUp,
  onTablePointerCancel,
  onTableClickCapture,
  onTableDragStart,
} = useAdminTableScroll({
  containerSelector: ".up-next__track",
  observeSelector: ".up-next__card",
});

/**
 * Текущая карточка должна быть в середине видимой области: на узком экране
 * лента прокручивается так, чтобы соседи были видны с обеих сторон.
 * Ручную прокрутку не сбиваем — центрируем при открытии и смене окна.
 */
function centerCurrent() {
  const scroller = rail.value?.querySelector(".up-next__track");
  const card = scroller?.querySelector(".up-next__card--current");
  if (!(scroller instanceof HTMLElement) || !(card instanceof HTMLElement))
    return;

  const max = scroller.scrollWidth - scroller.clientWidth;
  if (max <= 0) {
    scroller.scrollLeft = 0;
    return;
  }

  const offset =
    card.getBoundingClientRect().left -
    scroller.getBoundingClientRect().left +
    scroller.scrollLeft;
  const target = offset - (scroller.clientWidth - card.offsetWidth) / 2;
  scroller.scrollLeft = Math.max(0, Math.min(target, max));
}

onMounted(() => nextTick(centerCurrent));

watch(
  entries,
  async () => {
    await refreshScrollable();
    centerCurrent();
  },
  { flush: "post" },
);

// Подпись под названием — тот же краткий вывод, что и на карточке каталога:
// одна живая фраза полезнее строки «категория · год».
function verdictLine(item) {
  return item.verdict || item.genre || "";
}

function cardLink(item) {
  return {
    name: props.catalog.routes.detail,
    params: { slug: item.slug },
    query: linkContext.value,
  };
}
</script>

<template>
  <section
    v-if="entries.length"
    class="up-next"
    aria-labelledby="up-next-title"
  >
    <header class="up-next__head">
      <div class="up-next__heading">
        <h2 id="up-next-title" class="section-title">
          {{ catalog.labels.upNext.title }}
        </h2>
        <p class="up-next__sub muted">{{ subtitle }}</p>
      </div>

      <RouterLink :to="allLink" class="up-next__all">
        {{ catalog.labels.upNext.all }}
        <i class="pi pi-arrow-right" aria-hidden="true" />
      </RouterLink>
    </header>

    <div
      ref="rail"
      class="up-next__rail"
      :class="{ 'is-dragging': dragging, 'is-scrollable': scrollable }"
      @pointerdown="onTablePointerDown"
      @pointermove="onTablePointerMove"
      @pointerup="onTablePointerUp"
      @pointercancel="onTablePointerCancel"
      @dragstart="onTableDragStart"
      @click.capture="onTableClickCapture"
    >
      <div
        class="up-next__track"
        tabindex="0"
        role="region"
        :aria-label="catalog.labels.upNext.aria"
      >
        <component
          :is="entry.isCurrent ? 'div' : RouterLink"
          v-for="entry in entries"
          :key="entry.item.id"
          class="up-next__card"
          :class="{ 'up-next__card--current': entry.isCurrent }"
          v-bind="
            entry.isCurrent
              ? { 'aria-current': 'page' }
              : { to: cardLink(entry.item) }
          "
        >
          <span class="up-next__cover">
            <img
              v-if="entry.item.coverUrl"
              :src="imageSrc(entry.item.coverUrl)"
              :alt="entry.item.title"
              loading="lazy"
              class="up-next__image"
            />
            <span v-else class="cover-fallback up-next__fallback">
              {{ initialsFromTitle(entry.item.title) }}
            </span>

            <RatingBadge
              :rating="entry.item.rating"
              size="sm"
              class="up-next__rating"
            />
            <StatusBadge
              class="up-next__status"
              :status="entry.item.status"
              :labels="catalog.statusLabels"
              :short-labels="catalog.statusShortLabels"
            />
          </span>

          <span class="up-next__body">
            <span class="up-next__title">{{ entry.item.title }}</span>
            <span
              class="up-next__verdict muted"
              :title="verdictLine(entry.item) || null"
            >
              {{ verdictLine(entry.item) }}
            </span>
          </span>
        </component>
      </div>
    </div>
  </section>
</template>

<style scoped>
.up-next {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.up-next__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
}

.up-next__heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.up-next__sub {
  font-size: 0.8rem;
  line-height: 1.4;
}

.up-next__all {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  color: var(--app-text-muted);
  font-size: 0.82rem;
  font-weight: 600;
  text-decoration: none;
  transition: color 0.15s ease;
}

.up-next__all i {
  font-size: 0.72rem;
  line-height: 1;
}

.up-next__all:hover {
  color: var(--app-accent);
}

.up-next__rail {
  min-width: 0;
}

/* Курсор-«рука» только когда лента действительно листается */
.up-next__rail.is-scrollable {
  cursor: grab;
}

.up-next__rail.is-dragging {
  cursor: grabbing;
}

.up-next__track {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  /* Тень при наведении не должна упираться в границу прокрутки */
  padding: 4px 2px 8px;
  border-radius: 14px;
}

/* Пока тянем ленту, карточки не «подпрыгивают» под курсором */
.up-next__rail.is-dragging .up-next__cover {
  transition: none;
  transform: none;
  border-color: var(--app-border);
  box-shadow: none;
}

.up-next__track::-webkit-scrollbar {
  display: none;
}

.up-next__track:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--app-accent) 70%, transparent);
  outline-offset: 2px;
}

.up-next__card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 0 0 clamp(124px, 23%, 150px);
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.up-next__cover {
  position: relative;
  display: block;
  aspect-ratio: var(--catalog-cover-ratio);
  overflow: hidden;
  border: 1px solid var(--app-border);
  border-radius: 12px;
  background: var(--app-surface-2);
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.up-next__card:not(.up-next__card--current):hover .up-next__cover,
.up-next__card:not(.up-next__card--current):focus-visible .up-next__cover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--app-accent) 45%, transparent);
  box-shadow: 0 18px 34px -26px
    color-mix(in srgb, var(--app-accent) 80%, transparent);
}

.up-next__card:focus-visible {
  outline: none;
}

/* Текущая запись — не ссылка: приглушена и не поднимается при наведении */
.up-next__card--current {
  cursor: default;
  opacity: 0.4;
}

.up-next__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.up-next__fallback {
  width: 100%;
  height: 100%;
  font-size: 1.35rem;
}

.up-next__rating {
  position: absolute;
  left: 6px;
  bottom: 6px;
  background-color: rgba(10, 8, 20, 0.55);
  backdrop-filter: blur(6px);
}

.up-next__status {
  position: absolute;
  top: 6px;
  right: 6px;
  max-width: calc(100% - 12px);
  font-size: 0.62rem;
  padding: 3px 7px;
}

.up-next__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.up-next__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  /* Резерв под две строки: подписи соседних карточек не съезжают */
  min-height: 2.6em;
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.3;
}

.up-next__verdict {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  /* Резерв под две строки: даже карточка без вывода держит ту же высоту */
  min-height: 2.7em;
  font-size: 0.76rem;
  line-height: 1.35;
}

@media (max-width: 640px) {
  .up-next__card {
    flex-basis: clamp(116px, 42vw, 156px);
  }

  .up-next__status {
    font-size: 0.58rem;
    padding: 2px 6px;
  }
}
</style>
