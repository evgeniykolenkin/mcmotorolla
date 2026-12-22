<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { site } from '../config/site'
import { clipEmbedUrl, clipPageUrl } from '../utils/twitch'

/**
 * Виджет Twitch-клипов для hero.
 *
 * Показывает один клип в официальном iframe-плеере Twitch: звук, пауза,
 * качество и полный экран — родные кнопки плеера. Свои — только листание
 * (‹ ›) и точки, плюс ссылки «Все клипы» / «Открыть на Twitch».
 * Открепление от hero, перетаскивание по окну и сворачивание — в
 * HeroClipsPanel.vue: сюда приходят только кнопки слотом и флаг floating.
 *
 * Автоплей выключен: клип запускается кнопкой Play в плеере Twitch.
 *
 * Список клипов приходит из настроек (hero.clips), пустой список — компонент
 * не рендерится, и hero выглядит как раньше.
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
  // slug-и клипов в нужном порядке
  clips: { type: Array, default: () => [] },
  // Карточка откреплена от hero и плавает по окну (см. HeroClipsPanel.vue):
  // шапка становится ручкой перетаскивания
  floating: { type: Boolean, default: false }
})

// Если Twitch не ответил (баннерорез, сеть), через это время убираем заглушку,
// чтобы она не висела вечно — в футере есть прямая ссылка «Открыть на Twitch».
const LOAD_FALLBACK_MS = 12000

const index = ref(0)
const frameLoaded = ref(false)
let fallbackTimer = null

const items = computed(() => (Array.isArray(props.clips) ? props.clips.filter(Boolean) : []))
const count = computed(() => items.value.length)
const currentSlug = computed(() => items.value[index.value] ?? '')
const currentUrl = computed(() => clipPageUrl(currentSlug.value))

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
  if (!value) index.value = 0
  else if (index.value >= value) index.value = 0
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

// Открепление карточки (HeroClipsPanel) переносит её в <body> через Teleport:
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

function goTo(next) {
  if (count.value < 2) return
  index.value = (next + count.value) % count.value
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
        <!-- Кнопки открепления и сворачивания приходят из HeroClipsPanel -->
        <slot name="actions" />
        <a
          class="clips__all"
          :href="site.twitchClipsUrl"
          target="_blank"
          rel="noopener"
          title="Все клипы канала на Twitch"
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
        @click="prev"
      >
        <i class="pi pi-chevron-left" aria-hidden="true" />
      </button>

      <div v-if="count > 1" class="clips__dots" role="tablist" aria-label="Выбор клипа">
        <button
          v-for="(slug, i) in items"
          :key="slug"
          type="button"
          class="clips__dot"
          :class="{ 'clips__dot--active': i === index }"
          role="tab"
          :aria-selected="i === index"
          :aria-label="`Клип ${i + 1}`"
          @click="goTo(i)"
        />
      </div>

      <button
        v-if="count > 1"
        type="button"
        class="clips__nav"
        aria-label="Следующий клип"
        @click="next"
      >
        <i class="pi pi-chevron-right" aria-hidden="true" />
      </button>

      <!-- Ссылка на Twitch всегда одна и прижата к правому краю: с подписью,
           а не одной иконкой — по тултипу не все понимают, что это «открыть
           текущий клип» -->
      <a
        class="clips__nav clips__nav--link"
        :href="currentUrl"
        target="_blank"
        rel="noopener"
        aria-label="Открыть этот клип на Twitch"
        title="Открыть этот клип на Twitch"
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
  background: color-mix(in srgb, var(--app-surface) 82%, transparent);
  backdrop-filter: blur(12px);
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

/* Откреплённая карточка: шапка — ручка перетаскивания (слушатели — в HeroClipsPanel) */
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

.clips__nav:hover,
.clips__nav:focus-visible {
  border-color: var(--app-accent);
  color: var(--app-accent);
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

.clips__dots {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.clips__dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--app-text-muted) 45%, transparent);
  cursor: pointer;
  transition: background 0.15s ease, transform 0.15s ease;
}

.clips__dot:hover,
.clips__dot:focus-visible {
  background: color-mix(in srgb, var(--app-accent) 70%, transparent);
}

.clips__dot--active {
  background: var(--app-accent);
  transform: scale(1.25);
}

@media (max-width: 640px) {
  .clips {
    max-width: none;
  }
}
</style>
