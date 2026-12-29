<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Popover from 'primevue/popover'
import { AVATAR_NONE, COMMENT_AVATARS, avatarSrc, isKnownAvatar } from '../config/avatars'
import { bindPopoverAnchoring } from '../utils/popover'
import { trackGoal } from '../services/metrika'

/**
 * Выбор аватарки для гостевого комментария.
 *
 * Набор предустановлен (config/avatars.js), картинки — статика
 * public/avatars/*.webp. Значение — id аватарки, AVATAR_NONE (пункт «Без
 * аватарки»: инициалы/иконка, как до появления пикера) или '' (гость ещё не
 * выбирал).
 * В последнем случае в кружке показывается fallbackId — дефолтная аватарка
 * гостя по guestId, чтобы не было пустого места, похожего на «нужно загрузить
 * свою картинку».
 *
 * Попап позиционирует utils/popover.js: влезает снизу — стоит снизу, нет —
 * переворачивается наверх, страница не прокручивается.
 */
const props = defineProps({
  modelValue: { type: String, default: '' },
  fallbackId: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])

const popover = ref(null)
// Что показываем в кружке: выбор гостя, а до выбора — дефолт по guestId.
// AVATAR_NONE картинки не имеет: тогда снова иконка/инициалы.
const shownId = computed(() => props.modelValue || props.fallbackId)
const currentSrc = computed(() => avatarSrc(shownId.value))

let unbindAnchoring = () => {}
onMounted(() => {
  unbindAnchoring = bindPopoverAnchoring(popover.value, { preferBelow: true })
})
onBeforeUnmount(() => unbindAnchoring())

function toggle(event) {
  // Клик по аватарке в форме комментария — цель Метрики comment-avatar
  trackGoal('comment-avatar')
  popover.value?.toggle(event)
}

function pick(avatar) {
  emit('update:modelValue', isKnownAvatar(avatar.id) ? avatar.id : '')
  popover.value?.hide()
}

function clear() {
  // Осознанный выбор иконки/инициалов: в БД он уйдёт пустой строкой.
  emit('update:modelValue', AVATAR_NONE)
  popover.value?.hide()
}

defineExpose({ toggle })
</script>

<template>
  <Popover ref="popover">
    <div class="avatar-pop" role="dialog" aria-label="Выбор аватарки">
      <div class="avatar-pop__grid" role="radiogroup" aria-label="Аватарки">
        <button
          v-for="avatar in COMMENT_AVATARS"
          :key="avatar.id"
          type="button"
          role="radio"
          class="avatar-pop__item"
          :class="{ 'is-active': avatar.id === shownId }"
          :aria-checked="avatar.id === shownId"
          :aria-label="avatar.label"
          :title="avatar.label"
          @click="pick(avatar)"
        >
          <img
            :src="avatar.src"
            alt=""
            width="44"
            height="44"
            loading="lazy"
            decoding="async"
          />
        </button>
      </div>

      <button
        type="button"
        class="avatar-pop__clear"
        :class="{ 'is-active': modelValue === AVATAR_NONE }"
        :aria-pressed="modelValue === AVATAR_NONE"
        @click="clear"
      >
        <i class="pi pi-user" aria-hidden="true" />
        <span>Без аватарки</span>
      </button>
    </div>
  </Popover>

  <button
    type="button"
    class="avatar-trigger"
    :class="{ 'avatar-trigger--empty': !currentSrc }"
    aria-label="Выбрать аватарку"
    aria-haspopup="dialog"
    v-tooltip.top="'Нажми, чтобы сменить'"
    @click="toggle"
  >
    <img v-if="currentSrc" :src="currentSrc" alt="" width="38" height="38" />
    <i v-else class="pi pi-user" aria-hidden="true" />
    <span class="avatar-trigger__badge" aria-hidden="true">
      <i class="pi pi-pencil" />
    </span>
  </button>
</template>

<style scoped>
.avatar-trigger {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid var(--app-border);
  border-radius: 50%;
  background: var(--app-surface-2);
  color: var(--app-text-muted);
  cursor: pointer;
  overflow: visible;
}

.avatar-trigger:hover {
  border-color: var(--app-accent);
}

.avatar-trigger:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 2px;
}

.avatar-trigger--empty {
  border-style: dashed;
}

.avatar-trigger img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  display: block;
}

.avatar-trigger > i {
  font-size: 0.95rem;
}

/* Маленький «карандаш» — подсказка, что аватарку можно сменить */
.avatar-trigger__badge {
  position: absolute;
  right: -3px;
  bottom: -3px;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border: 2px solid var(--app-bg-soft);
  border-radius: 50%;
  background: var(--app-accent);
  color: #fff;
}

.avatar-trigger__badge i {
  font-size: 0.5rem;
}

.avatar-pop {
  display: flex;
  flex-direction: column;
  gap: 10px;
  /* Те же 430px, что у пикера эмодзи: панели рядом выглядят одинаково.
     На узком экране — по ширине вьюпорта без горизонтального скролла. */
  width: min(430px, calc(100vw - 44px));
}

.avatar-pop__grid {
  display: grid;
  /* 8 колонок = ровно 2 ряда по 16 аватарок; на телефоне 6 → 6/6/4,
     на очень узком 4 → 4×4. */
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 6px;
}

.avatar-pop__item {
  display: grid;
  place-items: center;
  padding: 0;
  aspect-ratio: 1;
  border: 2px solid transparent;
  border-radius: 50%;
  background: var(--app-surface-2);
  cursor: pointer;
  overflow: hidden;
}

.avatar-pop__item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.avatar-pop__item:hover {
  border-color: var(--app-border);
}

.avatar-pop__item.is-active {
  border-color: var(--app-accent);
  box-shadow: 0 0 0 2px var(--app-accent-soft);
}

.avatar-pop__item:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 2px;
}

.avatar-pop__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--app-border);
  border-radius: 999px;
  background: transparent;
  color: var(--app-text-muted);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.avatar-pop__clear:hover {
  border-color: var(--app-accent);
  color: var(--app-text);
}

.avatar-pop__clear.is-active {
  border-color: var(--app-accent);
  color: var(--app-text);
  box-shadow: 0 0 0 2px var(--app-accent-soft);
}

.avatar-pop__clear i {
  font-size: 0.8rem;
}

@media (max-width: 520px) {
  .avatar-pop__grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}

@media (max-width: 360px) {
  .avatar-pop__grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
