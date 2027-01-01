<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Tag from 'primevue/tag'
import RatingBadge from './RatingBadge.vue'
import StatusBadge from './StatusBadge.vue'
import { imageSrc } from '../utils/imageSrc'
import { initialsFromTitle } from '../utils/format'
import { trackGoal } from '../services/metrika'

const props = defineProps({
  catalog: { type: Object, required: true },
  item: { type: Object, required: true },
  // grid — обложка сверху, list — горизонтальная строка на главной
  layout: {
    type: String,
    default: 'grid',
    validator: (value) => ['grid', 'list'].includes(value)
  },
  // Контекст каталога (поиск и сортировка) — уезжает в ссылку вместе с карточкой,
  // чтобы на странице записи работала лента «Рядом по подборке».
  context: { type: Object, default: () => ({}) }
})

const initials = computed(() => initialsFromTitle(props.item.title))

const completionLabel = computed(() =>
  props.catalog.date.statusLabel(props.item.status, props.item.finishedAt)
)
const addedLabel = computed(() => props.catalog.date.addedLabel(props.item.createdAt))
const durationLabel = computed(() =>
  props.item.duration ? props.catalog.duration.format(props.item.duration) : ''
)
</script>

<template>
  <!-- Клик по карточке — цель Метрики open-item: видно, какие записи
       открывают из каталога чаще всего -->
  <RouterLink
    :to="{ name: catalog.routes.detail, params: { slug: item.slug }, query: context }"
    class="catalog-card surface"
    :class="`catalog-card--${layout}`"
    @click="trackGoal('open-item')"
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

    <!-- Стрелка-подсказка «карточка открывается»: постоянная, а не по наведению
         (на тач-устройствах hover нет). Это декоративная часть ссылки, а не
         кнопка: вкладывать интерактив в <a> нельзя, поэтому span с
         pointer-events: none — клик всё равно уходит на ссылку -->
    <span class="catalog-card__go" aria-hidden="true">
      <i class="pi pi-arrow-right" />
    </span>
  </RouterLink>
</template>


<style scoped>
.catalog-card {
  /* Стрелка перехода позиционируется от карточки, а не от .card-grid */
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* Карточка целиком — одна ссылка: указатель по всей площади, хотя <a> и так
     даёт pointer. Правило оставлено явным, чтобы курсор не потерялся, если
     карточка когда-нибудь перестанет быть ссылкой */
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.catalog-card:hover {
  transform: translateY(-4px);
  border-color: color-mix(in srgb, var(--app-accent) 45%, transparent);
  box-shadow: 0 22px 44px -30px color-mix(in srgb, var(--app-accent) 75%, transparent);
}

/* Заголовок вспыхивает акцентом — вместе со стрелкой читается как «открыть» */
.catalog-card:hover .catalog-card__title,
.catalog-card:hover .catalog-row__title {
  color: var(--app-accent);
}

/* Стрелка «открыть» в правом нижнем углу тела карточки. Видна всегда, на
   наведении только заливается акцентом: без сдвига, иначе она «прыгала» бы
   относительно соседних карточек в списке */
.catalog-card__go {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: var(--app-accent-soft);
  color: var(--app-accent);
  font-size: 0.78rem;
  line-height: 1;
  pointer-events: none;
  transition: background-color 0.18s ease, color 0.18s ease;
}

.catalog-card:hover .catalog-card__go {
  background: var(--app-accent);
  color: #fff;
}

/* Место под стрелку: в сетке сжимаем только нижние строки (метаданные и даты),
   заголовок и вердикт остаются на всю ширину карточки */
.catalog-card--grid .catalog-card__meta,
.catalog-card--grid .catalog-card__dates {
  padding-right: 30px;
}

/* В списке правый край стрелки стоит на одной вертикали с оценкой
   (--row-body-pad-x): расстояние от правого края карточки у них одинаковое,
   поэтому по строкам ничего не «пляшет». Место под стрелку освобождают только
   нижние строки — оценка в шапке остаётся на своём месте */
.catalog-card--list .catalog-card__go {
  right: var(--row-body-pad-x);
  bottom: var(--row-body-pad-bottom);
}

.catalog-card--list .catalog-row__foot,
.catalog-card--list .catalog-row__dates {
  padding-right: 32px;
}

.catalog-card__cover {
  position: relative;
  aspect-ratio: var(--catalog-cover-ratio);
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
  gap: var(--card-body-gap);
  padding: var(--card-body-padding);
  /* Резерв под заголовок в две строки и даты: плитки в ряду не «прыгают».
     То же значение использует скелетон карточки. */
  min-height: var(--card-body-min-height);
}

.catalog-card__title {
  font-size: var(--card-title-size);
  font-weight: 700;
  line-height: var(--card-title-line);
  transition: color 0.18s ease;
  display: -webkit-box;
  -webkit-line-clamp: var(--card-title-lines);
  line-clamp: var(--card-title-lines);
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.catalog-card__verdict {
  font-size: var(--card-verdict-size);
  line-height: var(--card-verdict-line);
  display: -webkit-box;
  -webkit-line-clamp: var(--card-verdict-lines);
  line-clamp: var(--card-verdict-lines);
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.catalog-card__meta {
  font-size: var(--card-meta-size);
  line-height: var(--card-meta-line);
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.catalog-card__dates,
.catalog-row__dates {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  font-size: var(--card-dates-size);
  line-height: var(--card-dates-line);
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
  grid-template-columns: var(--row-cover-width) minmax(0, 1fr);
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
  font-size: 1.1rem;
}

.catalog-row__body {
  display: flex;
  flex-direction: column;
  gap: var(--row-body-gap);
  min-width: 0;
  padding: var(--row-body-padding);
  /* Резерв: заголовок, вывод, бейдж и даты — как в скелетоне строки */
  min-height: var(--row-body-min-height);
}

.catalog-row__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.catalog-row__title {
  min-width: 0;
  font-size: var(--row-title-size);
  font-weight: 700;
  line-height: var(--row-title-line);
  transition: color 0.18s ease;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.catalog-row__rating {
  flex: 0 0 auto;
}

.catalog-row__verdict {
  max-width: 86ch;
  font-size: var(--row-verdict-size);
  line-height: var(--row-verdict-line);
  display: -webkit-box;
  -webkit-line-clamp: var(--row-verdict-lines);
  line-clamp: var(--row-verdict-lines);
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.catalog-row__foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: auto;
  padding-top: var(--row-foot-pad);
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
  font-size: var(--row-meta-size);
  line-height: var(--row-meta-line);
}

.catalog-row__dates {
  gap: 2px 8px;
  font-size: var(--row-dates-size);
  line-height: var(--row-dates-line);
}

@media (max-width: 640px) {
  .catalog-row__fallback {
    font-size: 1rem;
  }

  .catalog-row__head {
    gap: 8px;
  }

  .catalog-row__foot {
    flex-wrap: nowrap;
    gap: 4px 8px;
  }

  .catalog-row__badges {
    flex: 0 0 auto;
  }

  .catalog-row__meta {
    flex: 1 1 auto;
    min-width: 0;
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .catalog-row__dates {
    gap: var(--row-dates-gap) 6px;
  }
}

/* Меньше движения: подсветка остаётся, переходы цвета выключены */
@media (prefers-reduced-motion: reduce) {
  .catalog-card,
  .catalog-card__title,
  .catalog-card__go,
  .catalog-row__title {
    transition: none;
  }
}
</style>
