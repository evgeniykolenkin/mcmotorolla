<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import { useToast } from 'primevue/usetoast'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Message from 'primevue/message'
import CatalogDetail from '../components/CatalogDetail.vue'
import CatalogFormDialog from '../components/CatalogFormDialog.vue'
import CommentsSection from '../components/CommentsSection.vue'
import EmptyState from '../components/EmptyState.vue'
import { getCatalog } from '../config/catalogs'
import { useCatalog } from '../composables/useCatalog'
import { useAuth } from '../composables/useAuth'
import { commentsAvailable } from '../services/commentsRepository'

const props = defineProps({
  catalogKey: { type: String, default: 'games' }
})

const route = useRoute()
const router = useRouter()
const confirm = useConfirm()
const toast = useToast()

const catalog = getCatalog(props.catalogKey)
const { findBySlug, loading, loaded, error, ensureLoaded, refresh, remove } = useCatalog(catalog)
const { isOwner } = useAuth()

const slug = computed(() => String(route.params.slug ?? ''))
const item = computed(() => findBySlug(slug.value))
const formVisible = ref(false)
const editing = ref(null)

onMounted(ensureLoaded)

watch(
  [item, error, loading, loaded],
  ([value, loadError, isLoading, isLoaded]) => {
    if (value) document.title = `${value.title} · mcmotorolla`
    else if (isLoading && !isLoaded) document.title = `Загрузка · mcmotorolla`
    else if (loadError) document.title = `${catalog.labels.listTitle} не загрузились · mcmotorolla`
    else document.title = `${catalog.labels.notFoundTitle} · mcmotorolla`
  },
  { immediate: true }
)

// Vue Router хранит предыдущий адрес в history.state.back, поэтому страница
// помнит, откуда пришли: из панели админа вернёмся в панель, с каталога — к списку.
function previousPath() {
  return String(router.options.history.state.back ?? '')
}

function backRoute() {
  return previousPath().startsWith('/admin')
    ? { name: 'admin', query: { tab: catalog.admin.tab } }
    : { name: catalog.routes.list }
}

function goBack() {
  if (previousPath().startsWith('/')) {
    router.back()
    return
  }
  router.push({ name: catalog.routes.list })
}

function openEdit() {
  editing.value = item.value
  formVisible.value = true
}

function onSaved(saved) {
  toast.add({
    severity: 'success',
    summary: 'Сохранено',
    detail: saved.title,
    life: 2600
  })
}

function askDelete() {
  if (!item.value) return
  const target = item.value

  confirm.require({
    header: catalog.form.deleteHeader,
    message: catalog.form.deleteMessage(target.title),
    icon: 'pi pi-exclamation-triangle',
    rejectProps: { label: 'Отмена', severity: 'secondary', outlined: true },
    acceptProps: { label: 'Удалить', severity: 'danger' },
    accept: async () => {
      await remove(target.id)
      toast.add({
        severity: 'success',
        summary: catalog.form.deleted,
        detail: target.title,
        life: 2600
      })
      router.replace(backRoute())
    }
  })
}
</script>

<template>
  <div class="page">
    <div class="container stack">
      <Button
        label="Назад"
        icon="pi pi-arrow-left"
        text
        size="small"
        severity="secondary"
        class="back"
        @click="goBack"
      />

      <div v-if="loading && !loaded" class="detail-skeleton">
        <Skeleton height="420px" border-radius="18px" />
        <div class="detail-skeleton__content">
          <Skeleton height="34px" width="60%" />
          <Skeleton height="18px" width="40%" />
          <Skeleton height="120px" />
          <Skeleton height="160px" />
        </div>
      </div>

      <template v-else-if="item">
        <CatalogDetail :catalog="catalog" :item="item" @edit="openEdit" @delete="askDelete">
          <template #after-content>
            <CommentsSection
              v-if="item.published && commentsAvailable"
              :target-type="catalog.commentsTarget"
              :target-id="item.id"
              :target-title="item.title"
            />

            <Message
              v-if="item.published && !commentsAvailable && isOwner"
              severity="secondary"
              :closable="false"
            >
              Комментарии включатся, когда в окружении заданы VITE_SUPABASE_URL и
              VITE_SUPABASE_ANON_KEY. В локальном режиме их нет.
            </Message>
          </template>
        </CatalogDetail>
      </template>

      <EmptyState
        v-else-if="error"
        icon="pi pi-exclamation-triangle"
        title="Не удалось загрузить каталог"
        :text="error"
      >
        <Button label="Повторить" icon="pi pi-refresh" outlined @click="refresh" />
      </EmptyState>

      <EmptyState
        v-else
        icon="pi pi-question-circle"
        :title="catalog.labels.notFoundTitle"
        :text="catalog.labels.notFoundText"
      >
        <Button
          :label="`Ко всем: ${catalog.labels.plural}`"
          icon="pi pi-arrow-left"
          outlined
          @click="router.push({ name: catalog.routes.list })"
        />
      </EmptyState>
    </div>

    <CatalogFormDialog
      v-if="isOwner"
      v-model="formVisible"
      :catalog="catalog"
      :item="editing"
      @saved="onSaved"
    />
  </div>
</template>

<style scoped>
.back {
  align-self: flex-start;
}

.detail-skeleton {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 28px;
}

.detail-skeleton__content {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

@media (max-width: 820px) {
  .detail-skeleton {
    grid-template-columns: 1fr;
  }
}
</style>
