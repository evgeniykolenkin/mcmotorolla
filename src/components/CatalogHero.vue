<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import EditableText from './EditableText.vue'
import ImageEditDialog from './ImageEditDialog.vue'
import HeroButtonDialog from './HeroButtonDialog.vue'
import { imageSrc } from '../utils/imageSrc'
import { useAuth } from '../composables/useAuth'
import { useSiteContent } from '../composables/useSiteContent'
import {
  HERO_BUTTONS_CONTENT_KEY,
  buttonAppearance,
  normalizeUrl
} from '../config/content'

const props = defineProps({
  catalog: { type: Object, required: true }
})

const toast = useToast()
const { isOwner } = useAuth()
const { content, ensureLoaded, pending: contentPending } = useSiteContent()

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

watch(heroBg, () => {
  heroBgReady.value = false
})

onMounted(ensureLoaded)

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
</script>

<template>
  <section
    class="hero"
    :class="{ 'hero--media': Boolean(heroBg) }"
    :aria-busy="contentPending"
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

    <div class="hero__content">
      <div v-if="contentPending" class="hero__skeleton" aria-hidden="true">
        <Skeleton width="min(420px, 92%)" height="38px" border-radius="12px" />
        <Skeleton width="min(280px, 62%)" height="38px" border-radius="12px" />
        <Skeleton width="min(520px, 100%)" height="13px" border-radius="6px" />
        <Skeleton width="min(440px, 84%)" height="13px" border-radius="6px" />
        <div class="hero__skeleton-actions">
          <Skeleton width="168px" height="42px" border-radius="10px" />
          <Skeleton width="168px" height="42px" border-radius="10px" />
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

        <div class="hero__actions">
          <span
            v-for="button in heroButtons"
            :key="`${button.kind}-${button.index}`"
            class="hero__action"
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

    <button
      v-if="isOwner"
      type="button"
      class="hero__bg-edit"
      :aria-label="bgButtonLabel"
      v-tooltip.top="bgButtonLabel"
      @click="bgVisible = true"
    >
      <i class="pi pi-image" />
      <span>Фон</span>
    </button>
  </section>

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
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  padding: 42px 36px;
  border-radius: calc(var(--app-radius) + 6px);
  border: 1px solid var(--app-border);
  background:
    radial-gradient(circle at 88% 12%, color-mix(in srgb, var(--app-accent) 38%, transparent), transparent 55%),
    radial-gradient(circle at 8% 92%, color-mix(in srgb, var(--app-accent-2) 20%, transparent), transparent 52%),
    var(--app-surface);
  box-shadow: var(--app-shadow);
}

.hero__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 760px;
}

.hero--media {
  border-color: color-mix(in srgb, var(--app-border) 55%, transparent);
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
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  line-height: 1;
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

.hero__bg-edit {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--app-border);
  background: color-mix(in srgb, var(--app-surface) 78%, transparent);
  backdrop-filter: blur(10px);
  color: var(--app-text-muted);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.hero__bg-edit:hover {
  color: var(--app-text);
  border-color: var(--app-accent);
}

.hero__bg-edit i {
  font-size: var(--app-btn-icon);
  line-height: 1;
}

.hero__title {
  font-size: clamp(1.9rem, 4.4vw, 3rem);
  font-weight: 800;
  line-height: 1.1;
  margin-bottom: 12px;
  max-width: 18ch;
}

.hero__subtitle {
  max-width: 62ch;
  color: var(--app-text-muted);
  font-size: 0.98rem;
}

.hero__actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 22px;
}

.hero__skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: hero-skeleton-in 0.24s ease 0.12s both;
}

.hero__skeleton-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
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
  .hero__skeleton {
    animation: none;
  }
}

@media (max-width: 640px) {
  .hero {
    padding: 28px 20px;
  }

  .hero__bg-edit {
    padding: 7px 9px;
  }

  .hero__bg-edit span {
    display: none;
  }
}
</style>

