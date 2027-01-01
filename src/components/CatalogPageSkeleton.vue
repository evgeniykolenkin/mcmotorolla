<script setup>
import Skeleton from 'primevue/skeleton'
import CatalogHero from './CatalogHero.vue'
import CatalogCardSkeleton from './CatalogCardSkeleton.vue'
import { getCatalog } from '../config/catalogs'
import { catalogViewClass, readCatalogViewMode } from '../utils/catalogViewMode'

/**
 * Скелетон всей страницы каталога, пока проверяется доступность раздела
 * (например, есть ли в базе таблица movies). Повторяет разметку
 * CatalogView: hero, плитки статистики, тулбар, заголовок и карточки — тем же
 * видом (сетка или список), что выбран в браузере, иначе после ответа секция
 * меняла бы высоту.
 */
const props = defineProps({
  catalogKey: { type: String, default: 'movies' }
})

const catalog = getCatalog(props.catalogKey)
const viewMode = readCatalogViewMode(props.catalogKey)
const resultsClass = catalogViewClass(viewMode)
</script>

<template>
  <div class="page">
    <div class="container stack">
      <CatalogHero :catalog="catalog" force-skeleton />

      <div class="stats" aria-hidden="true">
        <div v-for="index in 3" :key="index" class="stat surface">
          <Skeleton class="stat__icon" />
          <div class="stat__body">
            <Skeleton class="stat__value" />
            <Skeleton class="stat__label" />
          </div>
        </div>
      </div>

      <div class="toolbar surface" aria-hidden="true">
        <Skeleton class="toolbar__search" height="var(--control-h)" border-radius="12px" />
        <div class="toolbar__sort">
          <Skeleton class="toolbar__select" height="var(--control-h)" border-radius="12px" />
          <span class="toolbar__dir" />
        </div>
      </div>

      <div class="results-head">
        <h2 class="section-title">{{ `Загружаем ${catalog.labels.plural}…` }}</h2>
      </div>

      <div :class="resultsClass" aria-hidden="true">
        <CatalogCardSkeleton v-for="index in 6" :key="index" :layout="viewMode" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Метрики совпадают с CatalogStats.vue */
.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.stat {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
}

.stat__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

/* Как у настоящей иконки и текста статистики */
.stat__icon {
  display: block;
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  border-radius: 13px;
}

.stat__value {
  width: 70%;
  height: calc(1.5rem * 1.1);
}

.stat__label {
  width: 52%;
  height: calc(0.82rem * 1.55);
}

/* Метрики совпадают с CatalogToolbar.vue */
.toolbar {
  display: flex;
  align-items: center;
  /* Как в CatalogToolbar.vue: на ≥641px строка одна, панель не скачет между
     одной и двумя строками; в столбик складывается один раз — на ≤640px */
  flex-wrap: nowrap;
  gap: 12px 8px;
  padding: 12px;
}

.toolbar__search {
  flex: 1 1 260px;
  max-width: 460px;
  min-width: 140px;
}

.toolbar__sort {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
  min-width: 0;
  margin-inline-start: auto;
}

/* width дублирует flex-basis: у обёртки ширина по содержимому */
.toolbar__select {
  flex: 0 1 264px;
  width: 264px;
  min-width: 140px;
}

/* Кнопка направления — иконка без рамки и фона, поэтому заглушке нечего
   рисовать: она только держит её место (36×36, как площадь клика), чтобы
   при загрузке селект не прыгал на её ширину */
.toolbar__dir {
  display: block;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
}

.results-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

@media (max-width: 820px) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  /* Как у CatalogStats.vue: последняя нечётная плитка занимает всю строку */
  .stats > .stat:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}

@media (max-width: 640px) {
  .stats {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .stat {
    padding: 12px 14px;
  }

  .stat__icon {
    width: 36px;
    height: 36px;
  }

  .stat__value {
    height: calc(1.25rem * 1.1);
  }

  .toolbar {
    flex-wrap: wrap;
  }

  .toolbar__search {
    flex-basis: 100%;
    max-width: none;
    min-width: 0;
  }

  .toolbar__sort {
    flex: 1 1 0;
    min-width: 0;
    margin-inline-start: 0;
  }

  .toolbar__select {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
  }
}
</style>
