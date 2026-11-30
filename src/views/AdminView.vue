<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'primevue/usetoast'
import Button from 'primevue/button'
import Message from 'primevue/message'
import LoginPanel from '../components/LoginPanel.vue'
import AdminCatalogTabs from '../components/AdminCatalogTabs.vue'
import AdminCatalogPanel from '../components/AdminCatalogPanel.vue'
import ScrollTopButton from '../components/ScrollTopButton.vue'
import ThemeMenu from '../components/ThemeMenu.vue'
import { useAuth } from '../composables/useAuth'
import { useMoviesAvailability } from '../composables/useMoviesAvailability'
import { getCatalog } from '../config/catalogs'
import { isLocalBackend } from '../config/site'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const { isOwner, signOut } = useAuth()
const { available: moviesAvailable } = useMoviesAvailability()

const panel = ref(null)

const activeTab = computed(() =>
  route.query.tab === 'movies' && moviesAvailable.value ? 'movies' : 'games'
)
const activeCatalog = computed(() => getCatalog(activeTab.value))
const disabledTabs = computed(() => (moviesAvailable.value ? [] : ['movies']))

// ?tab=games|movies — единственный источник активной вкладки. Неизвестное
// значение и недоступные фильмы приводим к «Игры», чтобы ссылка была честной.
watch(
  [() => route.query.tab, moviesAvailable],
  ([tab, moviesReady]) => {
    const valid = tab === 'games' || (tab === 'movies' && moviesReady)
    if (valid) return

    router.replace({
      name: 'admin',
      query: { ...route.query, tab: 'games' }
    })
  },
  { immediate: true }
)

function selectTab(tab) {
  if (tab === activeTab.value) return
  if (tab === 'movies' && !moviesAvailable.value) return

  const query = { ...route.query, tab }
  delete query.create
  router.replace({ name: 'admin', query })
}

function openCreate() {
  panel.value?.openCreate()
}

function onLogin() {
  toast.add({
    severity: 'success',
    summary: 'Вход выполнен',
    detail: 'Теперь можно добавлять и редактировать записи',
    life: 2600
  })
}

async function doSignOut() {
  await signOut()
  toast.add({ severity: 'secondary', summary: 'Вы вышли', life: 2000 })
}
</script>

<template>
  <div class="page">
    <div class="container stack">
      <header class="admin-head">
        <div>
          <p class="admin-head__eyebrow">{{ activeCatalog.admin.eyebrow }}</p>
          <h1 class="admin-head__title">{{ activeCatalog.admin.title }}</h1>
          <p class="muted admin-head__subtitle">{{ activeCatalog.admin.subtitle }}</p>
        </div>

        <div v-if="isOwner" class="admin-head__actions">
          <ThemeMenu />
          <Button
            :label="activeCatalog.admin.addLabel"
            icon="pi pi-plus"
            @click="openCreate"
          />
          <Button
            label="Выйти"
            icon="pi pi-sign-out"
            outlined
            severity="danger"
            @click="doSignOut"
          />
        </div>
      </header>

      <LoginPanel v-if="!isOwner" @success="onLogin" />

      <template v-else>
        <Message v-if="isLocalBackend" severity="secondary" :closable="false">
          Локальный режим: записи хранятся только в этом браузере (localStorage)
          и не видны посетителям. Задайте VITE_SUPABASE_URL и
          VITE_SUPABASE_ANON_KEY, чтобы включить Supabase.
        </Message>
        <Message v-else severity="success" :closable="false">
          Записи хранятся в Supabase и сразу видны всем посетителям. Черновики
          видите только вы.
        </Message>

        <AdminCatalogTabs
          :active="activeTab"
          :disabled-keys="disabledTabs"
          @select="selectTab"
        />

        <AdminCatalogPanel
          :key="activeTab"
          ref="panel"
          :catalog-key="activeTab"
        />
      </template>
    </div>

    <ScrollTopButton />
  </div>
</template>

<style scoped>
.admin-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 18px;
  flex-wrap: wrap;
}

.admin-head__eyebrow {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--app-accent);
  margin-bottom: 6px;
}

.admin-head__title {
  font-size: clamp(1.6rem, 3vw, 2.2rem);
}

.admin-head__subtitle {
  font-size: 0.9rem;
  max-width: 52ch;
  margin-top: 6px;
}

.admin-head__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 720px) {
  .admin-head {
    align-items: flex-start;
  }
}
</style>
