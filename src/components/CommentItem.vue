<script setup>
import { computed } from 'vue'
import Button from 'primevue/button'
import CommentReactions from './CommentReactions.vue'
import MarkdownText from './MarkdownText.vue'
import { avatarSrc } from '../config/avatars'
import { formatDateTime, formatRelativeTime } from '../utils/format'

const props = defineProps({
  comment: { type: Object, required: true },
  isReply: { type: Boolean, default: false },
  isOwner: { type: Boolean, default: false },
  // Черновик смотрит только владелец: текст и автор видны, действия — нет.
  readOnly: { type: Boolean, default: false },
  deleting: { type: Boolean, default: false },
  highlighted: { type: Boolean, default: false },
  reactions: { type: Array, default: () => [] },
  reactionsEnabled: { type: Boolean, default: false },
  reactionPending: { type: Function, default: null },
  reactionBusy: { type: Boolean, default: false }
})
const emit = defineEmits(['reply', 'delete', 'react'])

const displayName = computed(() => String(props.comment.authorName ?? '').trim() || 'Аноним')
const isAnonymous = computed(() => /^Аноним(?: #|$)/i.test(displayName.value))
// Бейдж «автор» приходит из БД (comments.is_owner): его ставит триггер по
// сессии владельца, поэтому одинаковый ник гостя его не получит.
const isAuthor = computed(() => props.comment.isOwner === true)
const initials = computed(() => {
  const words = displayName.value.split(/\s+/).filter(Boolean)
  return (
    words
      .slice(0, 2)
      .map((word) => Array.from(word)[0] ?? '')
      .join('')
      .toUpperCase() || '?'
  )
})
const timeLabel = computed(() => formatRelativeTime(props.comment.createdAt))
const exactTime = computed(() => formatDateTime(props.comment.createdAt))
// Аватарка — только из предустановленного набора: неизвестный id (старые
// комментарии, подмена) даёт пустую строку и прежние инициалы/иконку гостя.
const avatarImage = computed(() => avatarSrc(props.comment.avatarId))

function reply() {
  if (props.readOnly || props.deleting) return
  emit('reply', props.comment)
}

function remove() {
  if (props.readOnly || props.deleting) return
  emit('delete', props.comment)
}
</script>

<template>
  <div
    :id="`comment-${comment.id}`"
    class="comment"
    :class="{ 'comment--reply': isReply, 'comment--highlight': highlighted }"
  >
    <div
      class="comment__avatar"
      :class="{ 'comment__avatar--anon': isAnonymous && !avatarImage }"
      aria-hidden="true"
    >
      <img
        v-if="avatarImage"
        :src="avatarImage"
        alt=""
        width="38"
        height="38"
        loading="lazy"
        decoding="async"
        class="comment__avatar-img"
      />
      <template v-else>
        <i v-if="isAnonymous" class="pi pi-user" />
        <span v-else>{{ initials }}</span>
      </template>
    </div>

    <div class="comment__main">
      <div class="comment__head">
        <span class="comment__author">{{ displayName }}</span>
        <span v-if="isAuthor" class="comment__tag comment__tag--owner" title="Комментарий владельца сайта">
          автор
        </span>
        <span v-else-if="isAnonymous" class="comment__tag muted">гость</span>
        <span class="comment__dot muted" aria-hidden="true">·</span>
        <time class="comment__time muted" :datetime="comment.createdAt" :title="exactTime">
          {{ timeLabel }}
        </time>

        <div v-if="!readOnly" class="comment__actions">
          <Button
            label="Ответить"
            icon="pi pi-reply"
            text
            size="small"
            severity="secondary"
            :disabled="deleting"
            @click="reply"
          />
          <Button
            v-if="isOwner"
            v-tooltip.top="'Удалить комментарий'"
            icon="pi pi-trash"
            text
            rounded
            size="small"
            severity="danger"
            aria-label="Удалить комментарий"
            :loading="deleting"
            :disabled="deleting"
            @click="remove"
          />
        </div>
      </div>

      <MarkdownText class="comment__body" :text="comment.body" />

      <CommentReactions
        v-if="reactionsEnabled && !readOnly"
        :reactions="reactions"
        :pending-for="reactionPending"
        :disabled="deleting"
        :busy="reactionBusy"
        @toggle="emit('react', $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.comment {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
  border-radius: 12px;
  /* Переход по уведомлению не должен прятать комментарий под липкой шапкой */
  scroll-margin-top: calc(var(--app-header-height) + 16px);
}

/* Мигание после перехода из колокольчика: подсветка гаснет сама */
.comment--highlight {
  animation: comment-flash 2.6s ease-out;
}

@keyframes comment-flash {
  0%,
  55% {
    background: var(--app-accent-soft);
    outline: 2px solid var(--app-accent);
    outline-offset: 6px;
  }

  100% {
    background: transparent;
    outline: 2px solid transparent;
    outline-offset: 6px;
  }
}

.comment__avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--app-accent-soft);
  color: var(--app-accent);
  font-size: 0.8rem;
  font-weight: 800;
  line-height: 1;
  text-transform: uppercase;
  /* Картинка аватарки — квадрат: скругляем её сами, без «уголков» */
  overflow: hidden;
}

.comment__avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.comment__avatar--anon {
  background: var(--app-surface-2);
  color: var(--app-text-muted);
}

.comment__avatar i {
  font-size: 0.9rem;
}

.comment__main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.comment__head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.comment__author {
  font-size: 0.9rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.comment__tag {
  padding: 0 6px;
  border: 1px solid var(--app-border);
  border-radius: 999px;
  font-size: 0.66rem;
  line-height: 1.6;
}

/* Бейдж владельца: заметнее гостевого, но без крика */
.comment__tag--owner {
  border-color: var(--app-accent);
  background: var(--app-accent-soft);
  color: var(--app-accent);
  font-weight: 700;
  letter-spacing: 0.02em;
}

.comment__dot,
.comment__time {
  font-size: 0.78rem;
}

.comment__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.comment__actions :deep(.p-button) {
  padding: 4px 8px;
}

.comment__body {
  font-size: 0.94rem;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

/* Содержимое приходит из v-html и не получает scope-id, поэтому отступы
   абзацев переопределяем через :deep. Комментарий ограничен 500 символами,
   и общие 12px между абзацами раздували бы ветку. */
.comment__body :deep(p) {
  margin: 0 0 8px;
}

.comment__body :deep(p:last-child) {
  margin-bottom: 0;
}

.comment--reply {
  gap: 10px;
}

.comment--reply .comment__avatar {
  width: 32px;
  height: 32px;
  font-size: 0.72rem;
}

@media (prefers-reduced-motion: reduce) {
  .comment--highlight {
    animation: none;
    background: var(--app-accent-soft);
    outline: 2px solid var(--app-accent);
    outline-offset: 6px;
  }
}

@media (max-width: 640px) {
  .comment {
    gap: 10px;
  }

  .comment__avatar {
    width: 34px;
    height: 34px;
  }

  .comment__actions {
    width: 100%;
    margin-left: 0;
  }

  .comment__actions :deep(.p-button) {
    padding-left: 0;
  }
}
</style>
