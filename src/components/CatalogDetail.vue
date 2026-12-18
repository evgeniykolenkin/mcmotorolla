<script setup>
import { computed } from 'vue'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import RatingBadge from './RatingBadge.vue'
import MarkdownText from './MarkdownText.vue'
import { useAuth } from '../composables/useAuth'
import { ratingTone } from '../utils/format'
import { imageSrc } from '../utils/imageSrc'

const props = defineProps({
  catalog: { type: Object, required: true },
  item: { type: Object, required: true },
  // Публикация идёт через родителя — здесь только состояние кнопки.
  publishing: { type: Boolean, default: false }
})
const emit = defineEmits(['edit', 'delete', 'publish', 'unpublish', 'clips'])

const { isOwner } = useAuth()

const tone = computed(() => ratingTone(props.item.rating))
const statusLabel = computed(
  () =>
    props.catalog.statusLabels[props.item.status] ??
    props.catalog.statusLabels.completed
)
const completionLabel = computed(() =>
  props.catalog.date.statusLabel(props.item.status, props.item.finishedAt)
)
const addedLabel = computed(() => props.catalog.date.addedLabel(props.item.createdAt))
const durationLabel = computed(() =>
  props.item.duration ? props.catalog.duration.format(props.item.duration) : ''
)
const external = computed(() => props.catalog.externalLink(props.item))
const initials = computed(() =>
  props.item.title
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
)
</script>

<template>
  <article class="detail">
    <div class="detail__aside">
      <slot name="aside" />

      <div class="detail__cover surface">
        <img
          v-if="item.coverUrl"
          :src="imageSrc(item.coverUrl)"
          :alt="item.title"
          class="detail__image"
        />
        <div v-else class="cover-fallback detail__fallback">
          <span>{{ initials }}</span>
        </div>
      </div>
    </div>

    <div class="detail__content">
      <div class="detail__top">
        <div>
          <div class="detail__headline">
            <h1 class="detail__title">{{ item.title }}</h1>
            <a
              v-if="external"
              class="detail__external"
              :href="external.url"
              target="_blank"
              rel="noopener noreferrer"
              :title="external.title"
            >
              <i class="pi pi-external-link" />
              <span>{{ external.label }}</span>
            </a>
          </div>
          <p v-if="item.genre || item.releaseYear" class="muted">
            <template v-if="item.genre">{{ item.genre }}</template>
            <template v-if="item.genre && item.releaseYear"> · </template>
            <template v-if="item.releaseYear">{{ item.releaseYear }}</template>
          </p>
        </div>

        <div v-if="isOwner" class="detail__actions">
          <Button
            v-if="!item.published"
            label="Опубликовать"
            icon="pi pi-send"
            size="small"
            outlined
            severity="success"
            :loading="publishing"
            :disabled="publishing"
            @click="emit('publish', item)"
          />
          <Button
            v-else
            label="Снять с публикации"
            icon="pi pi-eye-slash"
            size="small"
            outlined
            severity="secondary"
            :loading="publishing"
            :disabled="publishing"
            @click="emit('unpublish', item)"
          />
          <Button
            label="Клипы"
            icon="pi pi-video"
            size="small"
            outlined
            @click="emit('clips', item)"
          />
          <Button
            label="Редактировать"
            icon="pi pi-pencil"
            size="small"
            outlined
            @click="emit('edit', item)"
          />
          <Button
            label="Удалить"
            icon="pi pi-trash"
            size="small"
            outlined
            severity="danger"
            @click="emit('delete', item)"
          />
        </div>
      </div>

      <div class="detail__rating">
        <RatingBadge :rating="item.rating" size="lg" />
        <span class="detail__tone" :class="`tone-${tone.tone}`">{{ tone.label }}</span>
        <!-- Слот строки рейтинга (кнопка плеера клипов): пока помещается —
             стоит рядом с оценкой, а развёрнутый или не влезший блок
             переносится на следующую строку — до метаданных -->
        <slot name="after-rating" />
      </div>

      <div class="detail__meta">
        <Tag v-if="item.category" :value="item.category" severity="secondary" />
        <Tag :value="statusLabel" severity="contrast" />
        <span v-if="completionLabel" class="detail__meta-item muted">
          <i class="pi pi-calendar" /> {{ completionLabel }}
        </span>
        <span v-if="durationLabel" class="detail__meta-item muted">
          <i class="pi pi-clock" /> {{ durationLabel }}
        </span>
        <span
          v-if="addedLabel"
          class="detail__meta-item muted"
          title="Дата добавления карточки на сайт"
        >
          <i class="pi pi-calendar-plus" /> {{ addedLabel }}
        </span>
        <Tag v-if="!item.published" value="Черновик" severity="warn" />
      </div>

      <blockquote v-if="item.verdict" class="detail__verdict">
        {{ item.verdict }}
      </blockquote>

      <MarkdownText v-if="item.review" class="detail__review" :text="item.review || ''" />
      <p v-else class="muted">{{ catalog.labels.emptyReview }}</p>

      <!-- Комментарии живут в этой же колонке: обложка остаётся sticky на всю высоту статьи. -->
      <slot name="after-content" />
    </div>
  </article>
</template>

<style scoped>
.detail {
  display: grid;
  grid-template-columns: var(--detail-cover-width) minmax(0, 1fr);
  gap: 28px;
  align-items: start;
}

/* Кнопка «Назад» и обложка липнут вместе: листаешь комментарии внизу —
   вернуться к списку можно, не прокручивая страницу наверх. */
.detail__aside {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
  position: sticky;
  top: 92px;
  align-self: start;
}

.detail__cover {
  overflow: hidden;
  aspect-ratio: var(--detail-cover-ratio);
  width: 100%;
}

.detail__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.detail__fallback {
  width: 100%;
  height: 100%;
  font-size: 2.6rem;
}

.detail__content {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.detail__top {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.detail__headline {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}

.detail__title {
  font-size: var(--detail-title-size);
  line-height: var(--detail-title-line);
}

.detail__external {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--app-border);
  color: var(--app-text-muted);
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.4;
  text-decoration: none;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.detail__external i {
  font-size: 0.72rem;
  line-height: 1;
}

.detail__external:hover {
  color: var(--app-accent);
  border-color: var(--app-accent);
}

.detail__external span {
  line-height: 1;
}

.detail__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  align-items: center;
  /* Три кнопки в одном ряду шире мобильного экрана: контейнер должен уметь
     сжаться и перенести часть кнопок на вторую строку. */
  flex: 0 1 auto;
  max-width: 100%;
}

.detail__rating {
  display: flex;
  align-items: center;
  gap: 14px;
  /* Развёрнутый блок из слота (карточка плеера клипов) шире остатка строки —
     переносится под оценку, но остаётся выше метаданных */
  flex-wrap: wrap;
}

.detail__tone {
  font-weight: 700;
  font-size: 1rem;
}

.detail__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 0.85rem;
}

.detail__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.detail__meta-item i {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.detail__verdict {
  margin: 0;
  padding: 16px 20px;
  border-left: 3px solid var(--app-accent);
  border-radius: 0 14px 14px 0;
  background: var(--app-accent-soft);
  font-size: 1.02rem;
  font-weight: 600;
  line-height: 1.5;
}

.detail__review {
  font-size: 1rem;
  max-width: 72ch;
}

@media (max-width: 820px) {
  .detail {
    grid-template-columns: 1fr;
    gap: 20px;
  }

  .detail__aside {
    position: static;
  }

  .detail__cover {
    position: static;
    max-width: 240px;
  }
}
</style>
