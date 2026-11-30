<script setup>
import { onMounted } from 'vue'
import Skeleton from 'primevue/skeleton'
import CatalogView from './CatalogView.vue'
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

  <div v-else class="page">
    <div class="container stack">
      <template v-if="checked">
        <EmptyState
          icon="pi pi-video"
          title="Фильмы скоро"
          text="Раздел включится, когда в базе появится таблица movies. Для этого нужно применить supabase/0006_movies.sql."
        />
      </template>
      <Skeleton v-else height="220px" border-radius="18px" />
    </div>
  </div>
</template>
