<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Tag from 'primevue/tag'
import RatingBadge from './RatingBadge.vue'
import StatusBadge from './StatusBadge.vue'
import { imageSrc } from '../utils/imageSrc'

const props = defineProps({
  catalog: { type: Object, required: true },
  item: { type: Object, required: true },
  // grid — обложка сверху, list — горизонтальная строка на главной
  layout: {
    type: String,
    default: 'grid',
    validator: (value) => ['grid', 'list'].includes(value)
  }
})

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

const completionLabel = computed(() =>
  props.catalog.date.statusLabel(props.item.status, props.item.finishedAt)
)
const addedLabel = computed(() => props.catalog.date.addedLabel(props.item.createdAt))
const durationLabel = computed(() =>
  props.item.duration ? props.catalog.duration.format(props.item.duration) : ''
)
</script>

<template>
  <RouterLink
    :to="{ name: catalog.routes.detail, params: { slug: item.slug } }"
    class="catalog-card surface"
    :class="`catalog-card--${layout}`"
  >
    <template v-if="layout === 'grid'">
      <div class="catalog-card__cover">
        <img
          v-if="item.coverUrl"
          :src="imageSrc(item.coverUrl)"
          :alt="item.title"
          loading="lazy"
          class="catalog-card__image"
        />
        <div v-else class="cover-fallback catalog-card__fallback">
          <span>{{ initials }}</span>
        </div>

        <div class="catalog-card__badges">
          <Tag v-if="!item.published" value="Черновик" severity="warn" />
          <StatusBadge
            :status="item.status"
            :labels="catalog.statusLabels"
            :short-labels="catalog.statusShortLabels"
          />
        </div>
        <RatingBadge :rating="item.rating" class="catalog-card__rating" />
      </div>

      <div class="catalog-card__body">
        <h3 class="catalog-card__title">{{ item.title }}</h3>
        <p class="catalog-card__verdict muted">{{ item.verdict || item.genre }}</p>
        <div class="catalog-card__meta muted">
          <span v-if="item.category">{{ item.category }}</span>
          <span v-if="item.releaseYear">· {{ item.releaseYear }}</span>
          <span v-if="durationLabel">· {{ durationLabel }}</span>
        </div>
        <div v-if="completionLabel || addedLabel" class="catalog-card__dates muted">
          <span v-if="completionLabel">
            <i class="pi pi-calendar" /> {{ completionLabel }}
          </span>
          <span v-if="addedLabel" title="Дата добавления карточки на сайт">
            <i class="pi pi-calendar-plus" /> {{ addedLabel }}
          </span>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="catalog-row__cover">
        <img
          v-if="item.coverUrl"
          :src="imageSrc(item.coverUrl)"
          :alt="item.title"
          loading="lazy"
          class="catalog-row__image"
        />
        <div v-else class="cover-fallback catalog-row__fallback">
          <span>{{ initials }}</span>
        </div>
      </div>

      <div class="catalog-row__body">
        <div class="catalog-row__head">
          <h3 class="catalog-row__title">{{ item.title }}</h3>
          <RatingBadge :rating="item.rating" class="catalog-row__rating" />
        </div>

        <p class="catalog-row__verdict muted">{{ item.verdict || item.genre }}</p>

        <div class="catalog-row__foot">
          <div class="catalog-row__badges">
            <Tag v-if="!item.published" value="Черновик" severity="warn" />
            <StatusBadge
              :status="item.status"
              :labels="catalog.statusLabels"
              :short-labels="catalog.statusShortLabels"
              variant="inline"
            />
          </div>
          <div class="catalog-row__meta muted">
            <span v-if="item.category">{{ item.category }}</span>
            <span v-if="item.releaseYear">· {{ item.releaseYear }}</span>
            <span v-if="durationLabel">· {{ durationLabel }}</span>
          </div>
        </div>
        <div v-if="completionLabel || addedLabel" class="catalog-row__dates muted">
          <span v-if="completionLabel">
            <i class="pi pi-calendar" /> {{ completionLabel }}
          </span>
          <span v-if="addedLabel" title="Дата добавления карточки на сайт">
            <i class="pi pi-calendar-plus" /> {{ addedLabel }}
          </span>
        </div>
      </div>
    </template>
  </RouterLink>
</template>


<style scoped>
.catalog-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.catalog-card:hover {
  transform: translateY(-4px);
  border-color: color-mix(in srgb, var(--app-accent) 45%, transparent);
  box-shadow: 0 22px 44px -30px color-mix(in srgb, var(--app-accent) 75%, transparent);
}

.catalog-card__cover {
  position: relative;
  aspect-ratio: 3 / 4;
  background: var(--app-surface-2);
}

.catalog-card__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.catalog-card__fallback {
  width: 100%;
  height: 100%;
  font-size: 2rem;
}

.catalog-card__badges {
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex-wrap: wrap;
  max-width: calc(100% - 20px);
}

.catalog-card__rating {
  position: absolute;
  left: 10px;
  bottom: 10px;
  background-color: rgba(10, 8, 20, 0.55);
  backdrop-filter: blur(6px);
}

.catalog-card__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 15px 16px;
}

.catalog-card__title {
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.25;
}

.catalog-card__verdict {
  font-size: 0.83rem;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.catalog-card__meta {
  font-size: 0.75rem;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.catalog-card__dates,
.catalog-row__dates {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  font-size: 0.72rem;
  line-height: 1.35;
}

.catalog-card__dates {
  flex-direction: column;
}

.catalog-card__dates span,
.catalog-row__dates span {
  display: inline-flex;
  align-items: flex-start;
  gap: 5px;
}

.catalog-card__dates .pi,
.catalog-row__dates .pi {
  flex: 0 0 auto;
  margin-top: 1px;
  font-size: 0.72rem;
  opacity: 0.75;
}

.catalog-card--list {
  display: grid;
  grid-template-columns: 75px minmax(0, 1fr);
  min-height: 100px;
  transition: box-shadow 0.18s ease, border-color 0.18s ease, background-color 0.18s ease;
}

.catalog-card--list:hover {
  transform: none;
  border-color: color-mix(in srgb, var(--app-accent) 40%, transparent);
  background: color-mix(in srgb, var(--app-accent) 3%, var(--app-surface));
  box-shadow: 0 18px 36px -30px color-mix(in srgb, var(--app-accent) 65%, transparent);
}

.catalog-row__cover {
  overflow: hidden;
  min-height: 100px;
  background: var(--app-surface-2);
}

.catalog-row__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.catalog-row__fallback {
  width: 100%;
  height: 100%;
  min-height: 100px;
  font-size: 1.1rem;
}

.catalog-row__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 9px 16px 10px;
}

.catalog-row__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.catalog-row__title {
  min-width: 0;
  font-size: 0.98rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.catalog-row__rating {
  flex: 0 0 auto;
}

.catalog-row__verdict {
  max-width: 86ch;
  font-size: 0.82rem;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.catalog-row__foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: auto;
  padding-top: 2px;
}

.catalog-row__badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.catalog-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 0.72rem;
}

.catalog-row__dates {
  font-size: 0.7rem;
}

@media (max-width: 640px) {
  .catalog-card--list {
    grid-template-columns: 72px minmax(0, 1fr);
    min-height: 96px;
  }

  .catalog-row__cover,
  .catalog-row__fallback {
    min-height: 96px;
  }

  .catalog-row__fallback {
    font-size: 1rem;
  }

  .catalog-row__body {
    gap: 3px;
    padding: 8px 12px 8px 13px;
  }

  .catalog-row__head {
    gap: 8px;
  }

  .catalog-row__title {
    font-size: 0.92rem;
  }

  .catalog-row__verdict {
    font-size: 0.78rem;
  }

  .catalog-row__foot {
    flex-wrap: nowrap;
    gap: 4px 8px;
    padding-top: 1px;
  }

  .catalog-row__badges {
    flex: 0 0 auto;
  }

  .catalog-row__meta {
    flex: 1 1 auto;
    min-width: 0;
    display: block;
    overflow: hidden;
    font-size: 0.68rem;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .catalog-row__dates {
    gap: 2px 6px;
    font-size: 0.68rem;
  }
}
</style>
