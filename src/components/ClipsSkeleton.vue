<script setup>
import Skeleton from 'primevue/skeleton'

/**
 * Скелетон карточки Twitch-клипов (ClipsPlayer) для скелетона страницы.
 *
 * Повторяет метрики ClipsPlayer.vue: padding 10px, gap 10px, шапка в одну
 * строку текста (0.78rem × 1.55), плеер 300px, футер 32px (стрелки, пять
 * точек пагинации, заглушка названия клипа и ссылка). Поэтому при замене
 * скелетона на виджет высота hero и всей страницы не меняется.
 */
</script>

<template>
  <div class="clips-skeleton" aria-hidden="true">
    <div class="clips-skeleton__head">
      <Skeleton width="166px" height="100%" />
      <Skeleton width="79px" height="100%" />
    </div>

    <div class="clips-skeleton__player">
      <Skeleton width="100%" height="100%" border-radius="0" />
    </div>

    <div class="clips-skeleton__foot">
      <Skeleton width="32px" height="32px" shape="circle" />
      <div class="clips-skeleton__dots">
        <Skeleton v-for="dot in 5" :key="dot" width="8px" height="8px" shape="circle" />
      </div>
      <Skeleton width="32px" height="32px" shape="circle" />
      <Skeleton class="clips-skeleton__title" width="96px" height="10px" />
      <Skeleton class="clips-skeleton__link" width="32px" height="32px" shape="circle" />
    </div>
  </div>
</template>

<style scoped>
.clips-skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-width: 560px;
  padding: 10px;
  border: 1px solid var(--app-border);
  border-radius: calc(var(--app-radius) + 2px);
  /* Та же плотность, что у .clips в ClipsPlayer.vue (там фон 92 % без
     backdrop-filter): при замене скелетона на карточку фон не «плотнеет» */
  background: color-mix(in srgb, var(--app-surface) 92%, transparent);
}

/* Строка шапки: как .clips__all (0.78rem × 1.55) */
.clips-skeleton__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 2px;
  height: calc(0.78rem * 1.55);
}

.clips-skeleton__player {
  height: 300px;
  border-radius: calc(var(--app-radius) - 2px);
  overflow: hidden;
}

.clips-skeleton__foot {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
}

/* Окно пагинации — пять точек, как максимум окна в ClipsPlayer */
.clips-skeleton__dots {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* Заглушка названия клипа в подвале: сдвигает себя и ссылку вправо */
.clips-skeleton__title {
  margin-left: auto;
}

.clips-skeleton__link {
  flex: 0 0 auto;
}

@media (max-width: 640px) {
  .clips-skeleton {
    max-width: none;
  }
}
</style>
