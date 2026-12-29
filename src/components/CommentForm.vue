<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import Textarea from 'primevue/textarea'
import AvatarPicker from './AvatarPicker.vue'
import EmojiPicker from './EmojiPicker.vue'
import { AVATAR_NONE } from '../config/avatars'
import { COMMENT_BODY_MAX } from '../config/comments'
import { useAuth } from '../composables/useAuth'
import { useGuestIdentity } from '../composables/useGuestIdentity'
import { countTextLength } from '../utils/text'
import { trackGoal } from '../services/metrika'

const props = defineProps({
  submitting: { type: Boolean, default: false },
  error: { type: String, default: '' },
  replyToName: { type: String, default: '' },
  submitLabel: { type: String, default: 'Отправить' }
})
const emit = defineEmits(['submit', 'cancel', 'typing'])

const { authorName, avatarId, defaultAvatarId } = useGuestIdentity()
const { isOwner } = useAuth()
const body = ref('')
const localError = ref('')
const bodyRef = ref(null)
const emojiPicker = ref(null)

const isReply = computed(() => Boolean(props.replyToName))
// Бейдж «автор» ставит сервер по сессии владельца; предупреждаем заранее,
// чтобы ник не выглядел единственным способом «подписаться».
const identityHint = computed(() =>
  isOwner.value
    ? 'Вы вошли как владелец — у комментария появится бейдж «автор»'
    : 'Ник необязателен — можно анонимно'
)
// Длина в символах Unicode: так же считает char_length() в Postgres.
const bodyLength = computed(() => countTextLength(body.value))
const isOverLimit = computed(() => bodyLength.value > COMMENT_BODY_MAX)
const canSubmit = computed(
  () => body.value.trim().length > 0 && !isOverLimit.value && !props.submitting
)

watch(body, () => {
  if (localError.value) localError.value = ''
  if (props.error) emit('typing')
})

function textareaElement() {
  return bodyRef.value?.$el ?? null
}

function openEmoji(event) {
  // Кнопка эмодзи в форме комментария — цель Метрики comment-emoji
  trackGoal('comment-emoji')
  // Сторону и клампы попап считает сам (utils/popover.js), поэтому страницу
  // не подкручиваем: любой scrollIntoView здесь уводил вьюпорт к концу
  // документа, пока кнопка находится у нижнего края.
  emojiPicker.value?.toggle(event)
}

/**
 * Вставляет эмодзи в позицию курсора (или вместо выделения).
 * Лимит проверяем в code points, как на сервере; если не влезает — ничего не
 * вставляем и не разрезаем эмодзи пополам.
 */
function insertEmoji(char) {
  const element = textareaElement()
  const value = body.value
  const start = typeof element?.selectionStart === 'number' ? element.selectionStart : value.length
  const end = typeof element?.selectionEnd === 'number' ? element.selectionEnd : start
  const next = value.slice(0, start) + char + value.slice(end)

  if (countTextLength(next) > COMMENT_BODY_MAX) {
    localError.value = `Комментарий не длиннее ${COMMENT_BODY_MAX} символов`
    return
  }

  body.value = next
  localError.value = ''

  nextTick(() => {
    if (!element) return
    // preventScroll: не дёргаем страницу после закрытия попапа эмодзи.
    element.focus({ preventScroll: true })
    const position = start + char.length
    element.setSelectionRange(position, position)
  })
}

/**
 * Что уходит в БД: id из набора или '' (иконка/инициалы). Пока гость ничего
 * не выбирал, отправляем дефолтную картинку по guestId — тогда лента пёстрая
 * без лишнего шага, а «пустого» вида «нужно загрузить своё» нет.
 */
function avatarIdToSend() {
  const chosen = avatarId.value
  if (chosen === AVATAR_NONE) return ''
  return chosen || defaultAvatarId.value
}

/** Источник аватарки для параметра цели comment-send («Параметры целей»). */
function avatarSource() {
  const chosen = avatarId.value
  if (chosen === AVATAR_NONE) return 'none'
  if (chosen) return 'picked'
  return 'default'
}

function submit() {
  localError.value = ''

  if (!body.value.trim()) {
    localError.value = 'Введите комментарий'
    return
  }
  if (isOverLimit.value) {
    localError.value = `Комментарий не длиннее ${COMMENT_BODY_MAX} символов`
    return
  }

  emit('submit', {
    authorName: String(authorName.value ?? '').trim(),
    avatarId: avatarIdToSend(),
    avatarSource: avatarSource(),
    body: body.value.trim()
  })
}

function resetBody() {
  body.value = ''
  localError.value = ''
}

defineExpose({ resetBody })
</script>

<template>
  <form class="comment-form" @submit.prevent="submit">
    <div v-if="isReply" class="comment-form__reply">
      <span>
        Ответ для <strong class="comment-form__reply-name">{{ replyToName }}</strong>
      </span>
      <Button
        type="button"
        label="Отмена"
        icon="pi pi-times"
        text
        size="small"
        severity="secondary"
        @click="emit('cancel')"
      />
    </div>

    <div class="comment-form__who">
      <AvatarPicker v-model="avatarId" :fallback-id="defaultAvatarId" />
      <InputText
        v-model="authorName"
        placeholder="Аноним"
        aria-label="Ваш ник (необязательно)"
        autocomplete="nickname"
        class="comment-form__name"
        fluid
      />
      <span class="comment-form__hint muted">{{ identityHint }}</span>
      <span class="comment-form__hint muted">
        Аватарка из списка, загружать ничего не нужно
      </span>
    </div>

    <Textarea
      ref="bodyRef"
      v-model="body"
      rows="3"
      placeholder="Поделитесь впечатлением…"
      aria-label="Текст комментария"
      class="comment-form__body"
      fluid
    />

    <p class="comment-form__md-hint muted">
      Поддерживается markdown: <code>**жирный**</code>, <code>*курсив*</code>,
      <code>~~зачёркнутый~~</code>, <code>++подчёркнутый++</code>,
      <code>||спойлер||</code>, <code>[ссылка](https://…)</code>.
    </p>

    <div class="comment-form__footer">
      <Button
        type="button"
        icon="pi pi-face-smile"
        text
        rounded
        size="small"
        severity="secondary"
        class="comment-form__emoji"
        aria-label="Вставить эмодзи"
        aria-haspopup="dialog"
        v-tooltip.top="'Эмодзи'"
        @click="openEmoji"
      />
      <span class="comment-form__counter" :class="{ 'is-over': isOverLimit }">
        {{ bodyLength }} / {{ COMMENT_BODY_MAX }}
      </span>
      <Button
        type="submit"
        :label="submitLabel"
        icon="pi pi-send"
        size="small"
        :loading="submitting"
        :disabled="!canSubmit"
      />
    </div>

    <Message v-if="localError || error" severity="error" :closable="false" size="small">
      {{ localError || error }}
    </Message>

    <EmojiPicker ref="emojiPicker" @select="insertEmoji" />
  </form>
</template>

<style scoped>
.comment-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--app-border);
  border-radius: 14px;
  background: var(--app-bg-soft);
}

.comment-form__reply {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 0.82rem;
  color: var(--app-text-muted);
}

.comment-form__reply-name {
  color: var(--app-text);
  overflow-wrap: anywhere;
}

.comment-form__who {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.comment-form__name {
  width: min(230px, 100%);
}

.comment-form__hint {
  font-size: 0.76rem;
}

.comment-form__body {
  width: 100%;
  min-height: 82px;
  resize: vertical;
}

.comment-form__md-hint {
  margin-top: -2px;
  font-size: 0.76rem;
  line-height: 1.55;
}

.comment-form__md-hint code {
  padding: 0 4px;
  border-radius: 5px;
  background: var(--app-surface-2);
  color: var(--app-text);
  font-family: 'JetBrains Mono', 'Consolas', monospace;
  font-size: 0.92em;
  overflow-wrap: anywhere;
}

.comment-form__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.comment-form__counter {
  margin-right: auto;
  font-size: 0.76rem;
  color: var(--app-text-muted);
  font-variant-numeric: tabular-nums;
}

/* Кнопка эмодзи не должна растягиваться вместе с «Отправить» на телефоне */
.comment-form__emoji {
  flex: 0 0 auto;
}

.comment-form__counter.is-over {
  color: var(--tone-bad);
  font-weight: 700;
}

@media (max-width: 640px) {
  .comment-form {
    padding: 12px;
  }

  /* Аватарка и ник остаются в одной строке, подсказка уходит под них */
  .comment-form__name {
    flex: 1 1 140px;
    width: auto;
    min-width: 0;
  }

  .comment-form__hint {
    flex: 1 1 100%;
  }

  .comment-form__footer {
    flex-wrap: wrap;
  }

  .comment-form__footer :deep(.p-button:not(.comment-form__emoji)) {
    flex: 1;
  }
}
</style>
