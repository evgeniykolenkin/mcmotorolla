<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import EditableText from './EditableText.vue'
import ImageEditDialog from './ImageEditDialog.vue'
import HeroButtonDialog from './HeroButtonDialog.vue'
import HeroClipsPanel from './HeroClipsPanel.vue'
import HeroClipsSkeleton from './HeroClipsSkeleton.vue'
import HeroClipsDialog from './HeroClipsDialog.vue'
import { imageSrc } from '../utils/imageSrc'
import { useAuth } from '../composables/useAuth'
import { useClipsPanel } from '../composables/useClipsPanel'
import { useSiteContent } from '../composables/useSiteContent'
import { trackGoal } from '../services/metrika'
import {
  HERO_BUTTONS_CONTENT_KEY,
  buttonAppearance,
  buildHeroButtonOrderPatch,
  clipsForPlayer,
  normalizeUrl
} from '../config/content'

const props = defineProps({
  catalog: { type: Object, required: true },
  // Внешняя проверка (например, «есть ли таблица movies») — скелетон, пока не готово
  forceSkeleton: { type: Boolean, default: false }
})

const toast = useToast()
const { isOwner } = useAuth()
const { content, ensureLoaded, pending: contentPending, save, saving } = useSiteContent()

const showSkeleton = computed(() => props.forceSkeleton || contentPending.value)

const heroKey = computed(() => props.catalog.heroContentKey || 'hero')
const hero = computed(() => content.value[heroKey.value] ?? {})
// Кнопки общие для всех страниц: читаем их из hero.*, а не из ключа страницы.
const buttonsKey = HERO_BUTTONS_CONTENT_KEY
const buttonContent = computed(() => content.value[buttonsKey] ?? {})
const pageName = computed(() => props.catalog.labels?.catalogTitle ?? props.catalog.key)
const isHome = computed(() => props.catalog.key === 'games')
const heroTitleLabel = computed(() =>
  isHome.value ? 'Заголовок главной' : `Заголовок страницы «${pageName.value}»`
)
const heroSubtitleLabel = computed(() =>
  isHome.value ? 'Подзаголовок главной' : `Подзаголовок страницы «${pageName.value}»`
)
const bgDialogTitle = computed(() =>
  isHome.value ? 'Фон главной секции' : `Фон страницы «${pageName.value}»`
)
const bgButtonLabel = computed(() =>
  isHome.value ? 'Изменить фон секции' : `Изменить фон страницы «${pageName.value}»`
)

const bgVisible = ref(false)
const heroBg = computed(() => hero.value.bgUrl)
const heroBgReady = ref(false)
const heroPosition = computed(() => hero.value.bgPosition)

/**
 * Кнопки hero: две первые (primary/secondary) и добавленные владельцем.
 * Для владельца все кнопки равны: любую можно изменить или удалить.
 */
const heroButtons = computed(() => {
  const data = buttonContent.value
  const list = [
    {
      kind: 'primary',
      index: -1,
      label: data.primaryLabel,
      url: normalizeUrl(data.primaryUrl),
      icon: data.primaryIcon,
      color: data.primaryColor
    },
    {
      kind: 'secondary',
      index: -1,
      label: data.secondaryLabel,
      url: normalizeUrl(data.secondaryUrl),
      icon: data.secondaryIcon,
      color: data.secondaryColor
    }
  ]

  const extra = Array.isArray(data.extraButtons) ? data.extraButtons : []
  extra.forEach((button, index) => {
    list.push({ kind: 'extra', index, ...button })
  })

  return list
    .filter((button) => Boolean(button.url))
    .map((button) => ({
      ...button,
      icon: button.icon || undefined,
      appearance: buttonAppearance(button.color)
    }))
})

const buttonDialog = ref(false)
const editingKind = ref('extra')
const editingIndex = ref(-1)
const editingButton = ref(null)

/**
 * Twitch-клипы для виджета в hero: список общий (hero.clips), как и кнопки.
 * В настройках хранятся пары «ссылка + название» — виджету отдаём пары
 * { slug, title }: по slug собирается embed, а название владелец пишет в
 * диалоге «Дать название», и оно показывается в подвале карточки под плеером
 * (пустое — там ничего нет).
 * Пустой список — виджета нет, hero выглядит как обычно.
 */
const heroClips = computed(() => clipsForPlayer(buttonContent.value.clips))
const hasClips = computed(() => heroClips.value.length > 0)
const clipsDialog = ref(false)
const clipsButtonLabel = computed(() =>
  hasClips.value ? 'Изменить клипы в hero' : 'Добавить клипы в hero'
)

/**
 * Кнопка «Плеер клипов» в правом верхнем углу hero (панель .hero__tools):
 * показывается, только когда закреплённая в hero карточка свёрнута целиком,
 * и одинаково у всех — гость видит там одну эту кнопку, у владельца рядом
 * добавляются «Фон»/«Клипы». У откреплённой карточки кнопки в углу нет:
 * её свёрнутая плашка остаётся на месте карточки поверх страницы (её рисует
 * HeroClipsPanel), а пин возвращает карточку в hero.
 */
const { panel: clipsPanel, expand: expandClips } = useClipsPanel()
const showClipsChip = computed(
  () => isWide.value && hasClips.value && clipsPanel.collapsed && !clipsPanel.detached
)

/** Кнопка «Плеер клипов» в углу hero разворачивает карточку — цель clip-collapse. */
function onExpandClipsClick() {
  expandClips()
  trackGoal('clip-collapse', { action: 'expand' })
}

/**
 * Где живёт карточка клипов. С 1100px (тот же порог, что у двухколоночной
 * раскладки в CSS) — внутри hero справа от текста. Ниже — отдельным блоком
 * сразу после hero, между ним и статистикой: там карточке не тесно и она
 * занимает всю ширину контейнера, а не жмётся в колонку hero.
 */
const clipsBreakpoint = '(min-width: 1100px)'
const isWide = ref(typeof window !== 'undefined' ? window.matchMedia(clipsBreakpoint).matches : true)
let clipsMedia = null

function onClipsBreakpoint(event) {
  isWide.value = event.matches
}

/**
 * Скелетон карточки клипов. Пока контент в пути, неизвестно, настроены ли
 * клипы, поэтому место под карточку резервируем сразу: иначе после загрузки
 * hero с виджетом становится выше и секция прыгает. Когда контент уже есть
 * (force-skeleton на странице фильмов), смотрим на реальный список.
 */
const clipsExpected = computed(() => hasClips.value || contentPending.value)
const showClipsSkeleton = computed(() => showSkeleton.value && clipsExpected.value)
const wideClipsSkeleton = computed(() => showClipsSkeleton.value && isWide.value)
const belowClipsSkeleton = computed(() => showClipsSkeleton.value && !isWide.value)

watch(heroBg, () => {
  heroBgReady.value = false
})

onMounted(() => {
  ensureLoaded()
  clipsMedia = window.matchMedia(clipsBreakpoint)
  isWide.value = clipsMedia.matches
  clipsMedia.addEventListener('change', onClipsBreakpoint)
})

onBeforeUnmount(() => {
  clipsMedia?.removeEventListener('change', onClipsBreakpoint)
})

function openSocial(url) {
  if (!url) return
  window.open(url, '_blank', 'noopener')
}

/** null — добавление новой кнопки, объект — правка существующей. */
function openButtonEditor(button = null) {
  editingKind.value = button?.kind ?? 'extra'
  editingIndex.value = button?.index ?? -1
  editingButton.value = button
    ? { label: button.label, url: button.url, icon: button.icon, color: button.color }
    : null
  buttonDialog.value = true
}

function onButtonSaved(label) {
  toast.add({ severity: 'success', summary: 'Кнопка сохранена', detail: label, life: 2600 })
}

function onButtonRemoved(label) {
  toast.add({ severity: 'info', summary: 'Кнопка удалена', detail: label, life: 2600 })
}

/**
 * Порядок кнопок hero: владелец перетаскивает группу целиком (кнопка +
 * карандаш), после отпускания порядок сразу уходит в настройки.
 * HTML5 drag&drop — мышь/трекпад; на тач-экранах переноса нет.
 */
const dragIndex = ref(-1)
const dropIndex = ref(-1)
const dropAfter = ref(false)

function isDropTarget(index) {
  return dragIndex.value >= 0 && dropIndex.value === index && index !== dragIndex.value
}

function resetButtonDrag() {
  dragIndex.value = -1
  dropIndex.value = -1
  dropAfter.value = false
}

function onButtonDragStart(index, event) {
  if (!isOwner.value || saving.value) return
  dragIndex.value = index
  dropIndex.value = -1
  dropAfter.value = false
  // Firefox без setData перетаскивание не начинает
  event.dataTransfer?.setData('text/plain', heroButtons.value[index]?.label ?? '')
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onButtonDragOver(index, event) {
  if (dragIndex.value < 0) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'

  // Своя же кнопка целью не бывает: бросок на себя порядок не меняет
  if (index === dragIndex.value) {
    dropIndex.value = -1
    dropAfter.value = false
    return
  }

  // Вставка до или после кнопки — смотря по какой половине курсор
  const rect = event.currentTarget.getBoundingClientRect()
  dropIndex.value = index
  dropAfter.value = event.clientX > rect.left + rect.width / 2
}

/** Курсор ушёл с кнопок (например, на «Кнопка» или в пустоту) — гасим полоску */
function onActionsDragOver(event) {
  if (dragIndex.value < 0) return
  const action = event.target instanceof Element ? event.target.closest('.hero__action') : null
  if (action) return
  dropIndex.value = -1
  dropAfter.value = false
}

function onButtonDrop(index, event) {
  if (dragIndex.value < 0) return
  event.preventDefault()
  // Пока идёт сохранение, новый порядок не принимаем: иначе порядки перебьют друг друга
  if (saving.value) {
    resetButtonDrag()
    return
  }
  const from = dragIndex.value
  const after = dropAfter.value
  resetButtonDrag()

  if (index === from) return

  // После изъятия перетаскиваемой кнопки цель справа сдвигается на одну
  let to = after ? index + 1 : index
  if (index > from) to -= 1
  if (to === from) return
  applyButtonOrder(from, to)
}

async function applyButtonOrder(from, to) {
  const patch = buildHeroButtonOrderPatch(buttonContent.value, from, to)
  if (!patch) return

  try {
    await save(patch)
    toast.add({ severity: 'success', summary: 'Порядок кнопок сохранён', life: 2600 })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Не удалось сохранить порядок кнопок',
      detail: err?.message ?? '',
      life: 4200
    })
  }
}

function onClipsSaved(count) {
  if (!count) {
    toast.add({ severity: 'info', summary: 'Клипы убраны из hero', life: 2600 })
    return
  }
  toast.add({
    severity: 'success',
    summary: 'Клипы сохранены',
    detail: `Клипов в hero: ${count}`,
    life: 2600
  })
}

function onClipsCleared() {
  toast.add({ severity: 'info', summary: 'Клипы убраны из hero', life: 2600 })
}
</script>

<template>
  <section
    class="hero"
    :class="{
      'hero--with-clips': (hasClips && isWide) || wideClipsSkeleton,
      'hero--owner': isOwner
    }"
    :aria-busy="showSkeleton"
  >
    <img
      v-if="heroBg"
      class="hero__bg"
      :class="{ 'hero__bg--ready': heroBgReady }"
      :src="imageSrc(heroBg)"
      :style="{ objectPosition: heroPosition }"
      alt=""
      decoding="async"
      @load="heroBgReady = true"
    />
    <div v-if="heroBg" class="hero__veil" aria-hidden="true" />

    <div class="hero__layout">
      <div class="hero__content">
        <div v-if="showSkeleton" class="hero__skeleton" aria-hidden="true">
          <div class="hero__skeleton-title">
            <Skeleton width="min(420px, 100%)" height="calc(var(--hero-title-lh) - 2px)" />
            <Skeleton width="min(280px, 62%)" height="calc(var(--hero-title-lh) - 2px)" />
          </div>
          <div class="hero__skeleton-subtitle">
            <Skeleton width="min(520px, 100%)" height="calc(var(--hero-subtitle-lh) - 2px)" />
            <Skeleton width="min(440px, 84%)" height="calc(var(--hero-subtitle-lh) - 2px)" />
          </div>
          <div class="hero__skeleton-actions">
            <Skeleton width="168px" height="var(--hero-action-height)" border-radius="10px" />
            <Skeleton width="168px" height="var(--hero-action-height)" border-radius="10px" />
          </div>
        </div>

        <template v-else>
          <EditableText
            tag="h1"
            class="hero__title"
            :model-key="`${heroKey}.title`"
            :label="heroTitleLabel"
            :maxlength="80"
          />
          <EditableText
            tag="p"
            class="hero__subtitle"
            :model-key="`${heroKey}.subtitle`"
            :label="heroSubtitleLabel"
            multiline
            :maxlength="280"
          />

          <div
            class="hero__actions"
            :class="{ 'hero__actions--dragging': dragIndex >= 0 }"
            @dragover="onActionsDragOver"
          >
            <span
              v-for="(button, index) in heroButtons"
              :key="`${button.kind}-${button.index}`"
              class="hero__action"
              :class="{
                'hero__action--dragging': dragIndex === index,
                'hero__action--drop-before': isDropTarget(index) && !dropAfter,
                'hero__action--drop-after': isDropTarget(index) && dropAfter
              }"
              :draggable="isOwner"
              @dragstart="onButtonDragStart(index, $event)"
              @dragover="onButtonDragOver(index, $event)"
              @drop="onButtonDrop(index, $event)"
              @dragend="resetButtonDrag"
            >
              <Button
                :label="button.label"
                :icon="button.icon"
                :outlined="button.appearance.outlined"
                :severity="button.appearance.severity"
                @click="openSocial(button.url)"
              />
              <Button
                v-if="isOwner"
                icon="pi pi-pencil"
                text
                rounded
                size="small"
                severity="secondary"
                class="hero__action-edit"
                :aria-label="`Изменить кнопку «${button.label}»`"
                v-tooltip.top="'Подпись, ссылка, иконка, цвет'"
                @click="openButtonEditor(button)"
              />
            </span>

            <Button
              v-if="isOwner"
              label="Кнопка"
              icon="pi pi-plus"
              text
              size="small"
              severity="secondary"
              class="hero__add"
              v-tooltip.top="'Добавить ещё одну кнопку'"
              @click="openButtonEditor()"
            />
          </div>
        </template>
      </div>

      <!-- Клипы Twitch (широкий экран): внутри hero справа от текста;
           здесь же можно открепить карточку и таскать её по окну -->
      <HeroClipsPanel
        v-if="hasClips && !showSkeleton && isWide"
        class="hero__clips"
        :clips="heroClips"
        can-detach
      />

      <!-- Скелетон карточки клипов: с виджетом hero выше, резервируем колонку -->
      <HeroClipsSkeleton v-if="wideClipsSkeleton" class="hero__clips-skeleton" />
    </div>

    <div v-if="isOwner || showClipsChip" class="hero__tools">
      <button
        v-if="showClipsChip"
        type="button"
        class="hero__tool"
        aria-label="Развернуть плеер клипов"
        @click="onExpandClipsClick"
      >
        <i class="pi pi-video" />
        <span>Плеер клипов</span>
      </button>
      <template v-if="isOwner">
        <button
          type="button"
          class="hero__tool"
          :aria-label="bgButtonLabel"
          @click="bgVisible = true"
        >
          <i class="pi pi-image" />
          <span>Фон</span>
        </button>
        <button
          type="button"
          class="hero__tool"
          :aria-label="clipsButtonLabel"
          @click="clipsDialog = true"
        >
          <i class="pi pi-video" />
          <span>Клипы</span>
        </button>
      </template>
    </div>
  </section>

  <!-- Клипы Twitch (узкий экран): между hero и статистикой, во всю ширину контейнера -->
  <HeroClipsPanel
    v-if="hasClips && !showSkeleton && !isWide"
    class="hero__clips hero__clips--below"
    :clips="heroClips"
  />

  <!-- Тот же скелетон на узком экране: карточка встаёт после hero -->
  <HeroClipsSkeleton
    v-if="belowClipsSkeleton"
    class="hero__clips-skeleton hero__clips-skeleton--below"
  />

  <ImageEditDialog
    v-if="isOwner"
    v-model="bgVisible"
    :model-key="`${heroKey}.bgUrl`"
    :position-key="`${heroKey}.bgPosition`"
    :title="bgDialogTitle"
    hint="Одно горизонтальное фото (лучше от 1920×1080). Сжимается в браузере до 1920 px в WebP, сверху фиксированный затемняющий слой — текст остаётся читаемым. Положение меняет, какая часть фото попадёт в кадр."
    folder="hero"
    :max-width="1920"
    :max-height="1920"
    shape="wide"
  />

  <HeroButtonDialog
    v-if="isOwner"
    v-model="buttonDialog"
    :content-key="buttonsKey"
    :kind="editingKind"
    :index="editingIndex"
    :button="editingButton"
    @saved="onButtonSaved"
    @removed="onButtonRemoved"
  />

  <HeroClipsDialog
    v-if="isOwner"
    v-model="clipsDialog"
    @saved="onClipsSaved"
    @cleared="onClipsCleared"
  />
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  padding: var(--hero-pad-y) var(--hero-pad-x);
  border-radius: var(--hero-radius);
  border: 1px solid var(--app-border);
  /* Резерв под заголовок и подзаголовок: скелетон и контент одной высоты */
  min-height: var(--hero-min-height);
  background:
    radial-gradient(circle at 88% 12%, color-mix(in srgb, var(--app-accent) 38%, transparent), transparent 55%),
    radial-gradient(circle at 8% 92%, color-mix(in srgb, var(--app-accent-2) 20%, transparent), transparent 52%),
    var(--app-surface);
  /* Рамка полупрозрачная и рисуется поверх фона элемента: без padding-box
     под ней просвечивают радиальные акценты, и бортик выходит ярче, чем
     у остальных карточек. С padding-box он ложится на фон страницы — как у всех. */
  background-clip: padding-box;
  box-shadow: var(--app-shadow);
}

.hero__layout {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
}

/*
 * С клипами hero делится на текст и карточку плеера: с 1100px — две колонки.
 * Ниже 1100px карточка вообще не внутри hero (см. isWide в скрипте) и встаёт
 * после секции на всю ширину контейнера. Без клипов — одна колонка, как раньше,
 * потому что .hero__layout сам по себе ничего не меняет.
 */
@media (min-width: 1100px) {
  .hero--with-clips .hero__layout {
    grid-template-columns: minmax(0, 1fr) minmax(400px, 480px);
    gap: clamp(20px, 3vw, 36px);
    align-items: center;
  }

  /* Кнопки владельца «Фон»/«Клипы» висят в правом верхнем углу — карточке нужен зазор под ними */
  .hero--owner.hero--with-clips .hero__clips,
  .hero--owner.hero--with-clips .hero__clips-skeleton {
    margin-top: 16px;
  }
}

/* Вне hero карточка занимает всю ширину контейнера: плееру просторнее */
.hero__clips.hero__clips--below,
.hero__clips-skeleton--below {
  max-width: none;
}

/* Обёртка HeroClipsPanel без ограничения ширины, а карточка внутри — тот же
   .clips с max-width 560px, поэтому снимаем его отдельно */
.hero__clips--below :deep(.clips) {
  max-width: none;
}

/* Скелетон карточки клипов появляется так же, как скелетон текста hero */
.hero__clips-skeleton {
  animation: hero-skeleton-in 0.24s ease 0.12s both;
}

.hero__content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 760px;
}

.hero__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.3s ease;
}

.hero__bg--ready {
  opacity: 1;
}

.hero__veil {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: linear-gradient(
    100deg,
    color-mix(in srgb, var(--app-bg) 92%, transparent) 0%,
    color-mix(in srgb, var(--app-bg) 72%, transparent) 55%,
    color-mix(in srgb, var(--app-bg) 44%, transparent) 100%
  );
}

.hero__action {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  line-height: 1;
}

/* Порядок кнопок меняется перетаскиванием, поэтому группа — draggable */
.hero--owner .hero__action {
  cursor: grab;
}

.hero__actions--dragging {
  user-select: none;
}

.hero__action--dragging {
  opacity: 0.45;
  cursor: grabbing;
}

/* Куда встанет кнопка: полоска слева или справа от цели */
.hero__action--drop-before::before,
.hero__action--drop-after::after {
  content: '';
  position: absolute;
  top: 2px;
  bottom: 2px;
  width: 3px;
  border-radius: 999px;
  background: var(--app-accent);
  pointer-events: none;
}

.hero__action--drop-before::before {
  left: -6px;
}

.hero__action--drop-after::after {
  right: -6px;
}

.hero__action-edit {
  opacity: 0.5;
  transition: opacity 0.15s ease;
}

.hero__action:hover .hero__action-edit,
.hero__action-edit:focus-visible {
  opacity: 1;
}

.hero__add.p-button {
  border: 1px dashed color-mix(in srgb, var(--app-accent) 62%, var(--app-border));
  background: var(--app-accent-soft);
  color: var(--app-text);
  font-weight: 600;
}

.hero__add.p-button :deep(.p-button-icon) {
  color: var(--app-accent);
}

.hero__add.p-button:not(:disabled):hover {
  border-style: solid;
  border-color: var(--app-accent);
  background: color-mix(in srgb, var(--app-accent) 22%, transparent);
  color: var(--app-text);
}

.hero__add.p-button:not(:disabled):active {
  border-color: var(--app-accent);
  background: color-mix(in srgb, var(--app-accent) 30%, transparent);
  color: var(--app-text);
}

.hero__tools {
  position: absolute;
  top: 12px;
  /* По тому же отступу, что и контент: правый край кнопок совпадает с правым
     краем карточек/текста, а не выглядывает за них к бортику hero */
  right: var(--hero-pad-x);
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 6px;
}

.hero__tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--app-border);
  background: color-mix(in srgb, var(--app-surface) 78%, transparent);
  backdrop-filter: blur(10px);
  color: var(--app-text-muted);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.hero__tool:hover {
  color: var(--app-text);
  border-color: var(--app-accent);
}

.hero__tool i {
  font-size: var(--app-btn-icon);
  line-height: 1;
}

.hero__title {
  font-size: var(--hero-title-size);
  font-weight: 800;
  line-height: var(--hero-title-line);
  margin-bottom: var(--hero-title-gap);
  max-width: 18ch;
}

.hero__subtitle {
  max-width: 62ch;
  color: var(--app-text-muted);
  font-size: var(--hero-subtitle-size);
  line-height: var(--hero-subtitle-line);
}

.hero__actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: var(--hero-actions-gap);
}

/* Кнопки hero — одного роста со скелетон-плашками */
.hero__actions .p-button {
  min-height: var(--hero-action-height);
}

.hero__skeleton {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  /* Плашки задают ширину в процентах, а проценты считаются от скелетона */
  width: 100%;
  animation: hero-skeleton-in 0.24s ease 0.12s both;
}

.hero__skeleton-title {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: var(--hero-title-gap);
  width: 100%;
  /* Высота под все строки заголовка: две линии + запас до резерва */
  height: calc(var(--hero-title-lh) * var(--hero-title-lines));
}

/* Высота под все строки подзаголовка, даже если рисуем две */
.hero__skeleton-subtitle {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  height: calc(var(--hero-subtitle-lh) * var(--hero-subtitle-lines));
}

.hero__skeleton-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: var(--hero-actions-gap);
}

@keyframes hero-skeleton-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero__skeleton,
  .hero__clips-skeleton {
    animation: none;
  }
}

@media (max-width: 640px) {
  .hero__layout {
    gap: 20px;
  }

  .hero__tool {
    padding: 7px 9px;
  }

  .hero__tool span {
    display: none;
  }
}
</style>

