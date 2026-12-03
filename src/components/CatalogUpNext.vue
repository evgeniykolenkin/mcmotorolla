<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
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

const router = useRouter();
const track = ref(null);
// Сколько копий краёв держать в разметке: ровно столько, чтобы во время
// прокрутки за границу кольца в кадре уже стояли настоящие карточки.
const edgeCount = ref(1);
// Кольцо длиннее окна — только тогда есть что зацикливать.
const looping = ref(false);
// Шаг одной карточки (ширина + gap), сдвиг стрелок по центру обложки.
const cardStep = ref(0);
const navOffset = ref(0);
// Метрики кольца читает нормализация прокрутки, поэтому scroll-обработчик
// остаётся арифметикой: без getBoundingClientRect на каждый кадр.
const ringStart = ref(0);
const ringWidth = ref(0);
const viewport = ref(0);
// Запись, которая была в центре ленты до изменения ширины. Считаем её заранее:
// в момент ресайза layout уже новый, а scrollLeft ещё старый, и по DOM центр
// определяется неверно.
let anchorId = null;
let anchorTimer = 0;

/**
 * Слайды трека: копии последних карточек, само кольцо и копии первых.
 * Без копий у краёв кольца была бы пустота; с ними прокрутка уходит в копии,
 * а позиция в этот момент незаметно переносится на круг. Копии не попадают
 * в клавиатурный обход и не считаются текущей записью.
 */
const slides = computed(() => {
  const ring = entries.value.map((entry) => ({
    key: `ring-${entry.item.id}`,
    item: entry.item,
    isCurrent: entry.isCurrent,
    copy: false,
  }));

  if (!looping.value || !ring.length) return ring;

  // Копии повторяют кольцо один в один, включая текущую запись: она остаётся
  // приглушённой и некликабельной, в какой бы части кольца ни оказалась.
  const copies = (list, prefix) =>
    list.map((entry, index) => ({
      key: `${prefix}-${index}-${entry.item.id}`,
      item: entry.item,
      isCurrent: entry.isCurrent,
      copy: true,
    }));

  const tail = copies(entries.value.slice(-edgeCount.value), "tail");
  const head = copies(entries.value.slice(0, edgeCount.value), "head");

  return [...tail, ...ring, ...head];
});

// Та же механика, что у эмодзи-пикера: лента тянется мышью, а клик после
// перетаскивания не открывает карточку случайно. onScrollAdjust держит базу
// перетаскивания в актуальном состоянии, когда позиция переносится на круг.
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
  onScrollAdjust: normalize,
});

/**
 * Видимая область ушла в копии — переносим её на круг в ту же визуальную
 * точку: карточки в кадре не меняются, поэтому переход незаметен. Возвращает
 * сдвиг, чтобы перетаскивание мышью не сбилось.
 */
function normalize(scroller) {
  if (!(scroller instanceof HTMLElement) || !looping.value) return 0;
  if (!ringWidth.value || !viewport.value) return 0;

  const left = scroller.scrollLeft;
  const start = ringStart.value;
  const width = ringWidth.value;

  if (left + viewport.value <= start) {
    scroller.scrollLeft = left + width;
    return width;
  }

  if (left >= start + width) {
    scroller.scrollLeft = left - width;
    return -width;
  }

  return 0;
}

function onTrackScroll() {
  normalize(track.value);

  // Запоминаем запись в центре, чтобы при ресайзе вернуть её на место.
  // Вычисляем с задержкой: во время прокрутки getBoundingClientRect по всем
  // карточкам на каждый кадр ни к чему.
  clearTimeout(anchorTimer);
  anchorTimer = setTimeout(() => {
    anchorId = centeredRingId();
  }, 120);
}

/**
 * Снимаем мерки кольца по настоящим карточкам: начало, ширина, шаг.
 * Копии в расчёт не идут — иначе кольцо «размножится» само в себя.
 */
function measure() {
  const scroller = track.value;
  if (!(scroller instanceof HTMLElement)) return;

  const cards = [
    ...scroller.querySelectorAll(".up-next__card:not([data-copy])"),
  ];
  if (!cards.length) return;

  const first = cards[0];
  const last = cards[cards.length - 1];
  const cardWidth = first.offsetWidth || 1;
  const nextLeft =
    cards.length > 1 ? cards[1].offsetLeft : first.offsetLeft + cardWidth;
  const step = Math.max(cardWidth, nextLeft - first.offsetLeft);
  const gap = Math.max(0, step - cardWidth);

  viewport.value = scroller.clientWidth;
  cardStep.value = step;
  // Стрелки стоят по центру обложки: 4px отступа трека и половина обложки 3:4.
  navOffset.value = 4 + (cardWidth * 4) / 3 / 2;
  ringStart.value = first.offsetLeft;
  ringWidth.value = last.offsetLeft + last.offsetWidth + gap - first.offsetLeft;
  looping.value = ringWidth.value > viewport.value + 1;

  if (looping.value) {
    const visible = Math.ceil(viewport.value / step) + 1;
    edgeCount.value = Math.min(entries.value.length, visible);
  }
}

/**
 * Текущая карточка — по центру видимой области. Прокрутка свободная, без
 * привязки к карточкам: снап дёргал бы ленту после отпускания мыши и колеса.
 */
function centerCard(card) {
  const scroller = track.value;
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
  anchorId = card.dataset.ringId ?? anchorId;
}

function centerCurrent() {
  centerCard(
    track.value?.querySelector(".up-next__card--current:not([data-copy])"),
  );
}

/** Запись, которая сейчас ближе всего к центру ленты (по ней держим место). */
function centeredRingId() {
  const scroller = track.value;
  if (!(scroller instanceof HTMLElement)) return null;

  const rect = scroller.getBoundingClientRect();
  const center = rect.left + rect.width / 2;
  let best = null;

  for (const card of scroller.querySelectorAll(".up-next__card")) {
    const cardRect = card.getBoundingClientRect();
    const delta = Math.abs((cardRect.left + cardRect.right) / 2 - center);
    if (!best || delta < best.delta) {
      best = { id: card.dataset.ringId, delta };
    }
  }

  return best?.id ?? null;
}

/**
 * При смене ширины (поворот телефона, появление скроллбара) возвращаем ту же
 * запись в центр — иначе лента «уезжает» на произвольное место кольца.
 */
function centerById(id) {
  const scroller = track.value;
  if (!(scroller instanceof HTMLElement) || !id) return false;

  const card = [
    ...scroller.querySelectorAll(".up-next__card:not([data-copy])"),
  ].find((element) => element.dataset.ringId === id);

  if (!card) return false;
  centerCard(card);
  return true;
}

function prefersReducedMotion() {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false
  );
}

/**
 * Стрелки листают на одну карточку. У самой границы кольца позицию сначала
 * переносим на круг: иначе нормализация оборвала бы плавную прокрутку.
 */
function nudge(direction) {
  const scroller = track.value;
  if (!(scroller instanceof HTMLElement) || !cardStep.value) return;

  const step = cardStep.value;

  if (looping.value) {
    const left = scroller.scrollLeft;
    if (
      direction > 0 &&
      left + step + viewport.value > ringStart.value + ringWidth.value
    ) {
      scroller.scrollLeft = left - ringWidth.value;
    } else if (direction < 0 && left - step < 0) {
      scroller.scrollLeft = left + ringWidth.value;
    }
  }

  scroller.scrollBy({
    left: direction * step,
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
}

async function sync({ center = false } = {}) {
  await nextTick();

  // Якорь запоминается при прокрутке и центрировании: в момент ресайза DOM
  // уже с новыми размерами, а scrollLeft — ещё со старыми, и «центр» по нему
  // определить нельзя.
  const anchor = center ? null : anchorId;
  // Пока кольцо помещалось целиком, «места» у ленты не было — центрируем
  // текущую, как при открытии, а не соседа, случайно оказавшегося в центре.
  const wasLooping = looping.value;
  const previousCopies = edgeCount.value;
  measure();

  // Копии пересобрались — начало кольца сдвинулось, мерки нужны заново.
  if (edgeCount.value !== previousCopies) {
    await nextTick();
    measure();
  }

  if (center || !wasLooping) centerCurrent();
  else if (!centerById(anchor)) centerCurrent();

  await refreshScrollable();
}

let resizeObserver = null;

onMounted(async () => {
  await sync({ center: true });

  if (typeof ResizeObserver === "undefined" || !track.value) return;

  resizeObserver = new ResizeObserver(() => sync());
  resizeObserver.observe(track.value);
  // Ширина карточек зависит от ширины ленты, а она — от колонки страницы.
  if (rail.value) resizeObserver.observe(rail.value);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  clearTimeout(anchorTimer);
});

// Кольцо пересобирается при смене записи или загрузке каталога — текущую
// снова ставим в центр, как и при открытии страницы.
watch(
  entries,
  () => sync({ center: true }),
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

/**
 * Ссылкой остаётся только настоящая карточка кольца. Копии краёв — обычные
 * блоки: скринридеры их не читают, фокус в них не попадает (Chrome ругался
 * на aria-hidden у ссылки, внутри которой оставался фокус), а клик по копии
 * обрабатывается программно — на ту же страницу она не уводит.
 */
function cardAttrs(entry) {
  if (entry.copy) return { "aria-hidden": "true" };
  if (entry.isCurrent) return { "aria-current": "page" };
  return { to: cardLink(entry.item) };
}

function onCardClick(entry) {
  if (!entry.copy || entry.isCurrent) return;
  router.push(cardLink(entry.item));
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
      <button
        v-if="looping"
        type="button"
        class="up-next__nav up-next__nav--prev"
        :style="{ top: navOffset + 'px' }"
        :aria-label="catalog.labels.upNext.prev"
        @click="nudge(-1)"
      >
        <i class="pi pi-chevron-left" aria-hidden="true" />
      </button>

      <div
        ref="track"
        class="up-next__track"
        tabindex="0"
        role="region"
        :aria-label="catalog.labels.upNext.aria"
        @scroll.passive="onTrackScroll"
      >
        <component
          :is="entry.copy || entry.isCurrent ? 'div' : RouterLink"
          v-for="entry in slides"
          :key="entry.key"
          class="up-next__card"
          :class="{ 'up-next__card--current': entry.isCurrent }"
          :data-copy="entry.copy ? '' : null"
          :data-ring-id="entry.item.id"
          v-bind="cardAttrs(entry)"
          @click="onCardClick(entry)"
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

      <button
        v-if="looping"
        type="button"
        class="up-next__nav up-next__nav--next"
        :style="{ top: navOffset + 'px' }"
        :aria-label="catalog.labels.upNext.next"
        @click="nudge(1)"
      >
        <i class="pi pi-chevron-right" aria-hidden="true" />
      </button>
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
  position: relative;
  min-width: 0;
}

/* Кнопки листают по одной карточке: стоят по краям поверх ленты, по центру
   обложки (top приходит из мерок, чтобы не зависеть от высоты подписей). */
.up-next__nav {
  position: absolute;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--app-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--app-surface) 78%, transparent);
  backdrop-filter: blur(8px);
  color: var(--app-text);
  cursor: pointer;
  transform: translateY(-50%);
  opacity: 0.82;
  transition:
    opacity 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.up-next__nav:hover,
.up-next__nav:focus-visible {
  opacity: 1;
  border-color: color-mix(in srgb, var(--app-accent) 55%, transparent);
  color: var(--app-accent);
}

.up-next__nav:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--app-accent) 70%, transparent);
  outline-offset: 2px;
}

.up-next__nav i {
  font-size: 0.78rem;
  line-height: 1;
}

.up-next__nav--prev {
  left: 0;
}

.up-next__nav--next {
  right: 0;
}

/* На тач-экранах нет hover — кнопки не должны «мигать» прозрачностью */
@media (hover: none) {
  .up-next__nav {
    opacity: 1;
  }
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
  /* offsetParent карточек — сам трек: мерки кольца не зависят от прокрутки */
  position: relative;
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

/* Копия края тоже не ссылка, но клик по ней открывает свою запись */
.up-next__card[data-copy]:not(.up-next__card--current) {
  cursor: pointer;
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
