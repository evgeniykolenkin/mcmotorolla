<script setup>
import { onMounted } from 'vue'
import CatalogView from './CatalogView.vue'
import CatalogPageSkeleton from '../components/CatalogPageSkeleton.vue'
import EmptyState from '../components/EmptyState.vue'
import {
  ensureMoviesAvailability,
  useMoviesAvailability
} from '../composables/useMoviesAvailability'

const { available, checked } = useMoviesAvailability()

onMounted(ensureMoviesAvailability)
</script>

<template>
  <CatalogView v-if="available" catalog-key="movies" />

  <!-- Пока идёт проверка, рисуем скелетон всей страницы: hero и сетка
       занимают свои места, поэтому после ответа контент не «прыгает». -->
  <CatalogPageSkeleton v-else-if="!checked" catalog-key="movies" />

  <div v-else class="page">
    <div class="container stack">
      <EmptyState
        icon="pi pi-video"
        title="Раздел фильмов недоступен"
        text="Проверьте, что в базе данных применена миграция supabase/0006_movies.sql."
      />
    </div>
  </div>
</template>

