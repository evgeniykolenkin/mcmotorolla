<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { site } from '../config/site'
import { clipEmbedUrl, clipPageUrl } from '../utils/twitch'
import { trackGoal } from '../services/metrika'

/**
 * Карточка-плеер Twitch-клипов: один клип в iframe-плеере и листание списка.
 *
 * Показывает один клип в официальном iframe-плеере Twitch: звук, пауза,
 * качество и полный экран — родные кнопки плеера. Свои — только листание
 * (‹ ›), точки (окно не больше пяти) и подпись с названием текущего клипа
 * посередине подвала, плюс ссылки «Все клипы» / «Открыть на Twitch».
 * Ставится и в hero (CatalogHero), и на страницах игр/фильмов
 * (CatalogDetailView) — потому имя без привязки к hero. Открепление,
 * перетаскивание по окну и сворачивание — в ClipsPanel.vue: сюда приходят
 * только кнопки слотом и флаг floating.
 *
 * Автоплей выключен: клип запускается кнопкой Play в плеере Twitch.
 *
 * Список клипов приходит из настроек (hero.clips или itemClips.<id>): пары
 * { slug, title }, где slug — ссылка на клип для embed, а title — название,
 * которое владелец пишет в диалоге «Дать название» (пустое — подписи в подвале
 * нет). Пустой список — компонент не рендерится, на его месте ничего нет.
 *
 * Пока плеер не готов, вместо него показывается тёмная заглушка со спиннером:
 * документ Twitch до загрузки своих стилей отдаёт белый фон, и без заглушки
 * на месте виджета на секунду появляется белый прямоугольник.
 *
 * Листание клипов пересоздаёт iframe (key), а не меняет его src: навигация
 * внутри живого iframe попадает в общую историю браузера, и тогда кнопка
 * «Назад» (router.back() → history.go(-1)) сначала отматывала бы клипы
 * внутри плеера вместо возврата на предыдущую страницу.
 */
const props = defineProps({
  // Клипы для плеера в нужном порядке: пары { slug, title } (см. clipsForPlayer)
  clips: { type: Array, default: () => [] },
  // Карточка откреплена от hero и плавает по окну (см. ClipsPanel.vue):
  // шапка становится ручкой перетаскивания
  floating: { type: Boolean, default: false }
})

// Если Twitch не ответил (баннерорез, сеть), через это время убираем заглушку,
// чтобы она не висела вечно — в футере есть прямая ссылка «Открыть на Twitch».
const LOAD_FALLBACK_MS = 12000

// Геометрия пагинации: точки — 8px, зазор 6px. Видимое окно — до пяти точек
// (текущая посередине, пока окно не упёрлось в край списка), по одной точке
// с каждой стороны держим за кадром: они нужны, чтобы при листании крайние
// точки плавно уезжали и въезжали, а не исчезали рывком.
const DOT_SIZE = 8
const DOT_GAP = 6
const DOT_STEP = DOT_SIZE + DOT_GAP
const DOT_WINDOW = 5
// Поле затухания по краям окна (px) — ровно зазор .clips__controls: окно
// забирает его отрицательными полями, поэтому расстояние до стрелок не
// меняется, а уезжающая точка гаснет в маске, а не обрезается по краю окна.
// Ширину окна считает dotsWidth (слоты плюс два поля): пять точек — 80px,
// три — 52px, как было раньше.
const DOT_FADE = 8

const index = ref(0)
const frameLoaded = ref(false)
let fallbackTimer = null

const items = computed(() =>
  Array.isArray(props.clips) ? props.clips.filter((clip) => clip?.slug) : []
)
const count = computed(() => items.value.length)
const currentSlug = computed(() => items.value[index.value]?.slug ?? '')
// Название текущего клипа из диалога «Дать название»: уже нормализовано
// (одна строка, до 80 символов); пустая строка — подпись не рисуем
const currentTitle = computed(() => items.value[index.value]?.title ?? '')
const currentUrl = computed(() => clipPageUrl(currentSlug.value))

// Сколько точек реально в окне: не больше пяти и не больше числа клипов —
// при коротком списке окно не «шире» его, лишних слотов нет
const dotWindow = computed(() => Math.min(DOT_WINDOW, count.value))

// Начало окна на ленте клипов: текущий клип — в середине окна, но у начала и
// конца списка окно прижато к краю (первый клип — первая точка окна,
// последний — последняя), поэтому дальше списка окно не уезжает
const dotStart = computed(() => {
  const total = count.value
  const size = dotWindow.value
  if (total < 2) return 0
  const half = Math.floor(size / 2)
  return Math.min(Math.max(index.value - half, 0), total - size)
})

// Ширина окна в px: слоты точек плюс поле затухания по краям (см. .clips__dots)
const dotsWidth = computed(() => DOT_FADE * 2 + dotWindow.value * DOT_STEP - DOT_GAP)

/**
 * Точки пагинации: окно до пяти точек вокруг текущего клипа.
 *
 * Каждая точка — { pos, index, slot, visible }: pos — номер клипа (он же key
 * в шаблоне и index для goTo/aria-label), slot — место в окне (0..size-1;
 * -1 и size — уже за границей окна, видны только пока едет прокрутка, в поле
 * затухания), visible — попадает ли точка в окно (у точек за кадром убираем
 * таб-порядок и озвучку).
 *
 * Ключ — номер клипа: когда окно сдвигается на шаг, у оставшихся точек
 * меняется slot, и они плавно едут по left; точка, ушедшая за левый край,
 * продолжает ехать в поле затухания и гаснет, а с правого края въезжает
 * следующая (она уже была в DOM за кадром). У краёв списка окно стоит на
 * месте — листание идёт внутри окна, прокрутки нет.
 */
const visibleDots = computed(() => {
  const total = count.value
  if (total < 2) return []

  const size = dotWindow.value
  const start = dotStart.value
  const dots = []
  for (let pos = start - 1; pos <= start + size; pos += 1) {
    if (pos < 0 || pos >= total) continue
    const slot = pos - start
    dots.push({
      pos,
      index: pos,
      slot,
      visible: slot >= 0 && slot < size
    })
  }

  return dots
})

const embedUrl = computed(() =>
  clipEmbedUrl(currentSlug.value, {
    parent: typeof window !== 'undefined' ? window.location.hostname : ''
  })
)

const frameTitle = computed(() =>
  count.value > 1
    ? `Клип ${index.value + 1} из ${count.value} со стрима ${site.nickname}`
    : `Клип со стрима ${site.nickname}`
)

watch(count, (value) => {
  if (!value) {
    index.value = 0
    return
  }
  // Список стал короче — остаёмся на последнем клипе, а не прыгаем на первый
  if (index.value >= value) index.value = value - 1
})

function clearFallbackTimer() {
  if (fallbackTimer) {
    clearTimeout(fallbackTimer)
    fallbackTimer = null
  }
}

function startFallbackTimer() {
  clearFallbackTimer()
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null
    frameLoaded.value = true
  }, LOAD_FALLBACK_MS)
}

function onFrameLoad() {
  clearFallbackTimer()
  frameLoaded.value = true
}

function onFrameError() {
  clearFallbackTimer()
  frameLoaded.value = true
}

// Смена клипа пересоздаёт iframe (key в шаблоне): снова показываем заглушку,
// пока Twitch не отдаст готовый плеер (иначе при листании ‹ › снова мелькает белое).
watch(
  embedUrl,
  (url) => {
    if (!url) {
      clearFallbackTimer()
      frameLoaded.value = true
      return
    }
    frameLoaded.value = false
    startFallbackTimer()
  },
  { immediate: true }
)

// Открепление карточки (ClipsPanel) переносит её в <body> через Teleport:
// перемещение iframe в DOM перезапускает документ Twitch, поэтому снова
// показываем заглушку, пока плеер не ответит.
watch(
  () => props.floating,
  (value, previous) => {
    if (value === previous || !embedUrl.value) return
    frameLoaded.value = false
    startFallbackTimer()
  }
)

onBeforeUnmount(clearFallbackTimer)

// Переход к клипу по номеру. Пагинация не зациклена: за первым и последним
// клипом ничего нет — вызовы с выходом за список (кнопка на краю, клавиатура)
// ничего не делают, а сами кнопки на краях задизейблены
function goTo(target) {
  const total = count.value
  if (total < 2 || target < 0 || target >= total) return
  if (target === index.value) return

  // Листание клипов (стрелки, точки, клавиатура) — цель Метрики clip-play
  trackGoal('clip-play')
  index.value = target
}

function prev() {
  goTo(index.value - 1)
}

function next() {
  goTo(index.value + 1)
}
</script>

<template>
  <aside
    v-if="count"
    class="clips"
    :class="{ 'clips--floating': floating }"
    aria-label="Клипы со стримов"
    @keydown.left.prevent="prev"
    @keydown.right.prevent="next"
  >
    <header class="clips__head">
      <span class="clips__eyebrow">
        <i class="pi pi-video" aria-hidden="true" />
        Клипы со стримов
      </span>
      <div class="clips__head-actions">
        <!-- Кнопки открепления и сворачивания приходят из ClipsPanel -->
        <slot name="actions" />
        <a
          class="clips__all"
          :href="site.twitchClipsUrl"
          target="_blank"
          rel="noopener"
          title="Все клипы канала на Twitch"
          @click="trackGoal('clip-all')"
        >
          Все клипы
          <i class="pi pi-external-link" aria-hidden="true" />
        </a>
      </div>
    </header>

    <!-- allow полноценно заменяет устаревший allowfullscreen (иначе Chrome ругается на конфликт);
         autoplay не нужен — он выключен в embedUrl.
         key: смена клипа пересоздаёт iframe вместо смены src — навигация внутри
         живого iframe пишет запись в общую историю браузера, и тогда «Назад»
         сначала отматывал бы клипы, а не возвращал на предыдущую страницу -->
    <div
      class="clips__stage"
      :class="{ 'clips__stage--loading': !frameLoaded }"
      :aria-busy="!frameLoaded"
    >
      <iframe
        :key="embedUrl"
        :src="embedUrl"
        class="clips__frame"
        :title="frameTitle"
        allow="fullscreen; picture-in-picture"
        @load="onFrameLoad"
        @error="onFrameError"
      />

      <!-- Twitch до загрузки своих стилей отдаёт белый документ: пока плеер не готов,
           iframe скрыт, а вместо него тёмная заглушка — белой вспышки не видно -->
      <div v-if="!frameLoaded" class="clips__loading" role="status">
        <i class="pi pi-spinner pi-spin" aria-hidden="true" />
        <span>Загрузка клипа</span>
      </div>
    </div>

    <footer class="clips__controls">
      <!-- Стрелки вплотную к точкам: prev — dots — next -->
      <button
        v-if="count > 1"
        type="button"
        class="clips__nav"
        aria-label="Предыдущий клип"
        :disabled="index === 0"
        @click="prev"
      >
        <i class="pi pi-chevron-left" aria-hidden="true" />
      </button>

      <!-- Окно пагинации: до пяти точек, у краёв списка прижато к краю; точки
           за кадром остаются в DOM, чтобы плавно уезжать и въезжать при
           прокрутке. Ширина — по числу видимых точек (dotsWidth) -->
      <div
        v-if="count > 1"
        class="clips__dots"
        :style="{ width: `${dotsWidth}px` }"
        role="tablist"
        aria-label="Выбор клипа"
      >
        <button
          v-for="dot in visibleDots"
          :key="dot.pos"
          type="button"
          class="clips__dot"
          :class="{ 'clips__dot--active': dot.index === index, 'clips__dot--away': !dot.visible }"
          :style="{ left: `${DOT_FADE + dot.slot * DOT_STEP}px` }"
          role="tab"
          :aria-selected="dot.index === index"
          :aria-label="`Клип ${dot.index + 1}`"
          :aria-hidden="dot.visible ? null : 'true'"
          :tabindex="dot.visible ? null : -1"
          @click="goTo(dot.index)"
        />
      </div>

      <button
        v-if="count > 1"
        type="button"
        class="clips__nav"
        aria-label="Следующий клип"
        :disabled="index >= count - 1"
        @click="next"
      >
        <i class="pi pi-chevron-right" aria-hidden="true" />
      </button>

      <!-- Название текущего клипа из диалога «Дать название»: по центру
           свободного места между пагинацией и «Этот клип». Пустое название
           ничего не рисует — подвал выглядит как раньше -->
      <span v-if="currentTitle" class="clips__title" :title="currentTitle">
        {{ currentTitle }}
      </span>

      <!-- Ссылка на Twitch всегда одна и прижата к правому краю: с подписью,
           а не одной иконкой — по тултипу не все понимают, что это «открыть
           текущий клип». Уход на Twitch за клипом — цель Метрики clip-link -->
      <a
        class="clips__nav clips__nav--link"
        :href="currentUrl"
        target="_blank"
        rel="noopener"
        aria-label="Открыть этот клип на Twitch"
        title="Открыть этот клип на Twitch"
        @click="trackGoal('clip-link')"
      >
        <span>Этот клип</span>
        <i class="pi pi-external-link" aria-hidden="true" />
      </a>
    </footer>
  </aside>
</template>

<style scoped>
.clips {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-width: 560px;
  padding: 10px;
  border: 1px solid var(--app-border);
  border-radius: calc(var(--app-radius) + 2px);
  /* Без backdrop-filter: размытие подложки под карточкой, спроецированной на
     iframe с видео и слой снега, стоит ~8 fps в Firefox (замер: 32.7 → 41.1).
     Плотность фона поднята 82 → 92 %, чтобы карточка читалась без размытия */
  background: color-mix(in srgb, var(--app-surface) 92%, transparent);
  box-shadow: var(--app-shadow);
}

.clips__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 2px;
}

.clips__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.76rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--app-text-muted);
}

.clips__eyebrow i {
  color: var(--app-accent);
  font-size: var(--app-btn-icon);
  line-height: 1;
}

.clips__head-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

/* Откреплённая карточка: шапка — ручка перетаскивания (слушатели — в ClipsPanel) */
.clips--floating .clips__head {
  cursor: grab;
  touch-action: none;
}

.clips--floating .clips__all {
  cursor: pointer;
}

.clips__all {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.78rem;
  color: var(--app-text-muted);
  text-decoration: none;
  transition: color 0.15s ease;
}

.clips__all:hover,
.clips__all:focus-visible {
  color: var(--app-text);
}

.clips__all i {
  font-size: 0.72rem;
  line-height: 1;
}

.clips__stage {
  position: relative;
  overflow: hidden;
  border-radius: calc(var(--app-radius) - 2px);
  /* Фон плеера Twitch в тёмной теме: не даёт вспышек до его отрисовки */
  background: #0e0e10;
}

/* Пока плеер не готов, iframe не показываем совсем: одной заглушки мало —
   белый документ Twitch просвечивает по кромке скругления и в углах */
.clips__stage--loading .clips__frame {
  visibility: hidden;
}

.clips__frame {
  display: block;
  width: 100%;
  /* Минимальная высота, которую нормально переваривает плеер Twitch (400×300) */
  height: 300px;
  border: 0;
  /* Скругление и на самом iframe: документ Twitch обрезается по углам */
  border-radius: calc(var(--app-radius) - 2px);
  background: #0e0e10;
}

/* Заглушка на время загрузки плеера Twitch: закрывает белый документ Twitch */
.clips__loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: inherit;
  background: #0e0e10;
  color: color-mix(in srgb, #ffffff 62%, transparent);
  font-size: 0.82rem;
}

.clips__loading i {
  font-size: 1.5rem;
  line-height: 1;
  color: var(--app-accent);
}

.clips__controls {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
}

.clips__nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--app-border);
  background: var(--app-surface-2);
  color: var(--app-text);
  font-size: 0.8rem;
  line-height: 1;
  text-decoration: none;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}

.clips__nav:hover:not(:disabled),
.clips__nav:focus-visible:not(:disabled) {
  border-color: var(--app-accent);
  color: var(--app-accent);
}

/* Край списка: листать дальше некуда — кнопка гаснет и не ловит клики */
.clips__nav:disabled {
  opacity: 0.4;
  cursor: default;
}

/* Ссылка на текущий клип: не круглая иконка, а пилюля с подписью «Этот клип»,
   чтобы назначение кнопки читалось без тултипа */
.clips__nav--link {
  margin-left: auto;
  width: auto;
  gap: 6px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
  color: var(--app-text-muted);
}

.clips__nav--link i {
  font-size: 0.72rem;
  line-height: 1;
}

/* Название текущего клипа: занимает свободное место подвала и центрируется в
   нём; длинное обрезается многоточием, полное — в тултипе */
.clips__title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 0.74rem;
  color: var(--app-text-muted);
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Окно пагинации: до пяти слотов, ряд не переносится. Точки стоят по
   абсолютным слотам (left), поэтому при сдвиге окна у всех одновременно
   меняется left — ряд визуально прокручивается. Ширина приходит из скрипта
   (dotsWidth: слоты плюс поле затухания по 8px с каждой стороны, DOT_FADE):
   пять точек — 80px, три — 52px, две — 38px. Поле берётся из зазора
   .clips__controls отрицательными полями, поэтому расстояние до стрелок не
   меняется. Края гасит маска: без неё overflow резал уезжающие точки ровной
   линией и они на кадр выглядели «половинками» */
.clips__dots {
  position: relative;
  flex: 0 0 auto;
  height: 12px;
  margin: 0 -8px;
  mask-image: linear-gradient(90deg, transparent 0, #000 8px, #000 calc(100% - 8px), transparent 100%);
  mask-repeat: no-repeat;
  /* Префикс — для Safari: без него маска не применится и точки снова начнёт резать */
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 8px, #000 calc(100% - 8px), transparent 100%);
  -webkit-mask-repeat: no-repeat;
}

.clips__dot {
  position: absolute;
  top: 2px;
  width: 8px;
  height: 8px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--app-text-muted) 45%, transparent);
  cursor: pointer;
  /* Крайние точки чуть меньше средней: 6px против 10px у активной (0.75 и 1.25
     от базовых 8px) */
  transform: scale(0.75);
  transition: left 0.22s ease, transform 0.22s ease, background 0.15s ease, opacity 0.22s ease;
}

.clips__dot:hover,
.clips__dot:focus-visible {
  background: color-mix(in srgb, var(--app-accent) 70%, transparent);
}

.clips__dot--active {
  background: var(--app-accent);
  transform: scale(1.25);
}

/* Точка за границей окна: нужна только для плавного въезда/выезда — гаснет
   вместе со сдвигом (поэтому её не видно и в поле затухания), не ловит клики
   и не мешает табу (см. tabindex/aria-hidden в шаблоне) */
.clips__dot--away {
  opacity: 0;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  /* Без прокрутки и масштабирования: точки просто меняют цвет и встают на место */
  .clips__dot {
    transition: background 0.15s ease;
  }
}

@media (max-width: 640px) {
  .clips {
    max-width: none;
  }
}
</style>
