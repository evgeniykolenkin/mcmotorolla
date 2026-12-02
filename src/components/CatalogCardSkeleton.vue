<script setup>
import Skeleton from 'primevue/skeleton'

/**
 * Скелетон карточки каталога и строки списка.
 *
 * Размеры берутся из тех же CSS-переменных (base.css), что и настоящая
 * карточка: обложка 3:4, те же отступы/межстрочные интервалы и резерв
 * высоты. Поэтому при замене скелетона на данные секция не меняет высоту.
 */
defineProps({
  layout: {
    type: String,
    default: 'grid',
    validator: (value) => ['grid', 'list'].includes(value)
  }
})
</script>

<template>
  <div class="card-skeleton surface" :class="`card-skeleton--${layout}`" aria-hidden="true">
    <div v-if="layout === 'grid'" class="card-skeleton__cover">
      <Skeleton width="100%" height="100%" border-radius="0" />
    </div>
    <Skeleton v-else width="100%" height="100%" border-radius="0" />

    <div v-if="layout === 'grid'" class="card-skeleton__body">
      <div class="card-skeleton__group card-skeleton__group--title">
        <Skeleton height="calc(var(--card-title-lh) - 2px)" />
        <Skeleton width="62%" height="calc(var(--card-title-lh) - 2px)" />
      </div>

      <div class="card-skeleton__group card-skeleton__group--verdict">
        <Skeleton height="calc(var(--card-verdict-lh) - 2px)" />
        <Skeleton width="84%" height="calc(var(--card-verdict-lh) - 2px)" />
      </div>

      <Skeleton width="72%" height="var(--card-meta-lh)" />

      <div class="card-skeleton__group card-skeleton__group--dates">
        <Skeleton height="calc(var(--card-dates-lh) - 1px)" />
        <Skeleton width="78%" height="calc(var(--card-dates-lh) - 1px)" />
      </div>
    </div>

    <div v-else class="card-skeleton__body">
      <Skeleton width="46%" height="var(--row-head-height)" />
      <Skeleton height="var(--row-verdict-lh)" />
      <div class="card-skeleton__group card-skeleton__group--foot">
        <Skeleton width="34%" height="var(--row-badge-height)" />
      </div>
      <Skeleton width="72%" height="var(--row-dates-lh)" />
    </div>
  </div>
</template>

<style scoped>
.card-skeleton {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.card-skeleton__cover {
  position: relative;
  aspect-ratio: var(--catalog-cover-ratio);
  background: var(--app-surface-2);
}

.card-skeleton--list {
  display: grid;
  grid-template-columns: var(--row-cover-width) minmax(0, 1fr);
}

.card-skeleton__body {
  display: flex;
  flex-direction: column;
  gap: var(--card-body-gap);
  padding: var(--card-body-padding);
  /* Ровно та же высота, что у загруженной карточки */
  min-height: var(--card-body-min-height);
}

.card-skeleton--list .card-skeleton__body {
  justify-content: center;
  gap: var(--row-body-gap);
  padding: var(--row-body-padding);
  min-height: var(--row-body-min-height);
}

.card-skeleton__group {
  display: flex;
  flex-direction: column;
}

/* Две строки заголовка/вывода: (line-height − 2px) × 2 + 4px = 2 × line-height */
.card-skeleton__group--title,
.card-skeleton__group--verdict {
  gap: 4px;
}

.card-skeleton__group--dates {
  gap: 2px;
}

/* Как padding-top у .catalog-row__foot — бейдж занимает те же 25px */
.card-skeleton__group--foot {
  padding-top: var(--row-foot-pad);
}
</style>
