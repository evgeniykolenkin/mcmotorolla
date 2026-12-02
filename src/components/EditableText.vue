<script setup>
import { computed, ref } from 'vue'
import EditTextPopover from './EditTextPopover.vue'
import { useAuth } from '../composables/useAuth'
import { useSiteContent } from '../composables/useSiteContent'
import { getByPath } from '../config/content'

/**
 * Текст + карандашик (виден только владельцу).
 * Карандашик открывает попап с полем и кнопкой «Сохранить».
 */
const props = defineProps({
  modelKey: { type: String, required: true },
  label: { type: String, default: 'Текст' },
  tag: { type: String, default: 'span' },
  multiline: { type: Boolean, default: false },
  maxlength: { type: Number, default: 160 },
  placeholder: { type: String, default: '' }
})

const { isOwner } = useAuth()
const { content } = useSiteContent()

const editor = ref(null)
const value = computed(() => getByPath(content.value, props.modelKey) ?? '')

// Блочные теги нельзя превращать в inline-flex: заголовок и абзацы перестают
// разбиваться на строки и «склеиваются» с соседними блоками (так поплыл hero).
const BLOCK_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'blockquote', 'li'])
const isBlock = computed(() => BLOCK_TAGS.has(props.tag))

function open(event) {
  editor.value?.open(event)
}
</script>

<template>
  <component :is="tag" class="editable-text" :class="{ 'editable-text--block': isBlock }">
    <span class="editable-text__value">{{ value }}</span>
    <button
      v-if="isOwner"
      v-tooltip.top="'Изменить'"
      type="button"
      class="editable-text__pencil"
      :aria-label="`Изменить: ${label}`"
      @click.stop.prevent="open"
    >
      <i class="pi pi-pencil" aria-hidden="true" />
    </button>
    <EditTextPopover
      ref="editor"
      :model-key="modelKey"
      :label="label"
      :multiline="multiline"
      :maxlength="maxlength"
      :placeholder="placeholder"
    />
  </component>
</template>

<style scoped>
/* Карандаш и текст — одна flex-строка: иконка не «прыгает» по baseline */
.editable-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  line-height: inherit;
}

/* Блочные теги остаются блоками: flex только внутри, поток страницы не ломается */
.editable-text--block {
  display: flex;
  width: fit-content;
}

.editable-text__value {
  min-width: 0;
}

/* Нативная кнопка, а не p-button: тема Aura задаёт .p-button-sm
   .p-button-icon-only width: 2rem, из-за чего карандаш становится овалом 26×32. */
.editable-text__pencil {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--app-text-muted);
  line-height: 1;
  opacity: 0.5;
  cursor: pointer;
  transition: opacity 0.15s ease, background-color 0.15s ease;
}

.editable-text__pencil i {
  font-size: 1rem;
  line-height: 1;
}

.editable-text__pencil:hover {
  background: var(--app-surface-2);
  color: var(--app-text);
}

.editable-text:hover .editable-text__pencil,
.editable-text__pencil:focus-visible {
  opacity: 1;
}

@media (max-width: 560px) {
  .editable-text__pencil {
    opacity: 0.8;
    width: 24px;
    height: 24px;
  }
}
</style>
