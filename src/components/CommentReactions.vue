<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Popover from 'primevue/popover'
import { REACTION_OPTIONS } from '../config/emojis'
import { bindPopoverAnchoring } from '../utils/popover'

/**
 * Чипы реакций под комментарием + компактный выбор из двенадцати эмодзи.
 * Реакции приходят уже агрегированными (count, reacted) — компонент только
 * показывает их и отправляет toggle наверх. У гостя она одна: пока своя
 * реакция есть, «+» скрыт, а клик по чужому чипу заменяет выбор.
 */
const props = defineProps({
  reactions: { type: Array, default: () => [] },
  pendingFor: { type: Function, default: null },
  disabled: { type: Boolean, default: false },
  busy: { type: Boolean, default: false }
})
const emit = defineEmits(['toggle'])

const picker = ref(null)

const visible = computed(() => props.reactions.filter((item) => item.count > 0))
const myReaction = computed(() => visible.value.find((item) => item.reacted)?.emoji ?? null)
const canAdd = computed(() => !myReaction.value && visible.value.length < REACTION_OPTIONS.length)

// Держим попап у кнопки и в пределах экрана: PrimeVue сам этого не делает.
let unbindAnchoring = () => {}
onMounted(() => {
  unbindAnchoring = bindPopoverAnchoring(picker.value)
})
onBeforeUnmount(() => unbindAnchoring())

function labelFor(char) {
  return REACTION_OPTIONS.find((option) => option.char === char)?.label ?? char
}

function titleFor(reaction) {
  const label = labelFor(reaction.emoji)
  if (reaction.reacted) return `${label}: снять реакцию`
  if (myReaction.value) return `${label}: заменить вашу реакцию`
  return label
}

function isPending(char) {
  return props.pendingFor ? props.pendingFor(char) : false
}

function toggle(char) {
  emit('toggle', char)
}

function openPicker(event) {
  picker.value?.toggle(event)
}

function pick(char) {
  picker.value?.hide()
  toggle(char)
}
</script>

<template>
  <div class="comment-reactions">
    <button
      v-for="reaction in visible"
      :key="reaction.emoji"
      type="button"
      class="comment-reactions__chip"
      :class="{ 'is-active': reaction.reacted }"
      :aria-pressed="reaction.reacted"
      :aria-label="`${labelFor(reaction.emoji)}: ${reaction.count}`"
      :title="titleFor(reaction)"
      :disabled="disabled || busy || isPending(reaction.emoji)"
      @click="toggle(reaction.emoji)"
    >
      <span class="comment-reactions__emoji" aria-hidden="true">{{ reaction.emoji }}</span>
      <span class="comment-reactions__count">{{ reaction.count }}</span>
    </button>

    <button
      v-if="canAdd"
      v-tooltip.top="'Добавить реакцию'"
      type="button"
      class="comment-reactions__add"
      aria-label="Добавить реакцию"
      aria-haspopup="dialog"
      :disabled="disabled || busy"
      @click="openPicker"
    >
      <i class="pi pi-face-smile" aria-hidden="true" />
    </button>

    <Popover ref="picker">
      <div class="comment-reactions__picker" role="dialog" aria-label="Выбор реакции">
        <button
          v-for="option in REACTION_OPTIONS"
          :key="option.char"
          type="button"
          class="comment-reactions__option"
          :class="{ 'is-active': visible.some((item) => item.emoji === option.char && item.reacted) }"
          :aria-label="option.label"
          :title="option.label"
          :disabled="disabled || busy || isPending(option.char)"
          @click="pick(option.char)"
        >
          <span aria-hidden="true">{{ option.char }}</span>
        </button>
      </div>
    </Popover>
  </div>
</template>

<style scoped>
.comment-reactions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
}

.comment-reactions__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--app-border);
  border-radius: 999px;
  background: transparent;
  color: var(--app-text-muted);
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.comment-reactions__chip:hover {
  border-color: var(--app-accent);
  color: var(--app-text);
}

.comment-reactions__chip.is-active {
  border-color: var(--app-accent);
  background: var(--app-accent-soft);
  color: var(--app-accent);
}

.comment-reactions__chip:disabled {
  cursor: default;
  opacity: 0.6;
}

.comment-reactions__emoji,
.comment-reactions__option span {
  font-family: var(--app-emoji-font);
  font-size: 0.95rem;
  line-height: 1;
}

.comment-reactions__count {
  font-weight: 700;
}

/* Нативная кнопка, а не p-button: тема Aura задаёт .p-button-sm
   .p-button-icon-only width: 2rem, из-за чего иконка становится овалом 26×32. */
.comment-reactions__add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--app-border);
  border-radius: 999px;
  background: transparent;
  color: var(--app-text-muted);
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.comment-reactions__add:hover:not(:disabled) {
  border-color: var(--app-accent);
  color: var(--app-text);
}

.comment-reactions__add:disabled {
  cursor: default;
  opacity: 0.6;
}

.comment-reactions__add i {
  /* Смайл подробнее плюсика — 0.7rem в кружке 26px читается плохо. */
  font-size: 0.8rem;
  line-height: 1;
}

.comment-reactions__picker {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  width: min(176px, calc(100vw - 40px));
}

.comment-reactions__option {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
}

.comment-reactions__option:hover {
  background: var(--app-surface-2);
}

.comment-reactions__option.is-active {
  background: var(--app-accent-soft);
}

.comment-reactions__option:disabled {
  cursor: default;
  opacity: 0.5;
}

.comment-reactions__option:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: -2px;
}
</style>
