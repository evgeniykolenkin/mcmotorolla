<script setup>
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import { useToast } from 'primevue/usetoast'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Message from 'primevue/message'
import CatalogDetail from '../components/CatalogDetail.vue'
import CatalogUpNext from '../components/CatalogUpNext.vue'
import CommentsSection from '../components/CommentsSection.vue'
import EmptyState from '../components/EmptyState.vue'
import { getCatalog } from '../config/catalogs'
import { useCatalog } from '../composables/useCatalog'
import { useAuth } from '../composables/useAuth'
import { applyCatalogContext, catalogContextQuery } from '../utils/catalogContext'
import { commentsAvailable } from '../services/commentsRepository'

// Форма нужна только владельцу и только по кнопке — грузим отдельным чанком,
// чтобы не тянуть её в основной бандл из-за статического импорта страницы.
const CatalogFormDialog = defineAsyncComponent(() => import('../components/CatalogFormDialog.vue'))

const props = defineProps({
  catalogKey: { type: String, default: 'games' }
})

const route = useRoute()
const router = useRouter()
const confirm = useConfirm()
const toast = useToast()

const catalog = getCatalog(props.catalogKey)
const {
  findBySlug,
  loaded,
  error,
  ensureLoaded,
  refresh,
  remove,
  publish,
  unpublish,
  publishingId,
  search,
  sortBy
} = useCatalog(catalog)
const { isOwner } = useAuth()

// Контекст из ссылки («/games/elden-ring?sort=rating») должен примениться до
// расчёта ленты «Рядом по подборке»: соседей выбираем в том же порядке.
applyCatalogContext(route.query, catalog)

watch(
  () => route.query,
  () => applyCatalogContext(route.query, catalog)
)

const slug = computed(() => String(route.params.slug ?? ''))
const item = computed(() => findBySlug(slug.value))
const formVisible = ref(false)
const editing = ref(null)

onMounted(ensureLoaded)

watch(
  [item, error, loaded],
  ([value, loadError, isLoaded]) => {
    if (value) document.title = `${value.title} · mcmotorolla`
    else if (!isLoaded && !loadError) document.title = `Загрузка · mcmotorolla`
    else if (loadError) document.title = `${catalog.labels.listTitle} не загрузились · mcmotorolla`
    else document.title = `${catalog.labels.notFoundTitle} · mcmotorolla`
  },
  { immediate: true }
)

// Vue Router хранит предыдущий адрес в history.state.back. Кнопке «Назад» он уже
// не нужен (она всегда ведёт в список раздела), а вот возврату после удаления —
// да: из панели админа уходим в панель, из остальных мест — к списку.
function previousPath() {
  return String(router.options.history.state.back ?? '')
}

function backRoute() {
  return previousPath().startsWith('/admin')
    ? { name: 'admin', query: { tab: catalog.admin.tab } }
    : { name: catalog.routes.list }
}

// «Назад» ведёт в список раздела, а не «куда пришёл»: карточку открывают из
// панели админа, по прямой ссылке или из ленты «Рядом по подборке», и возврат
// по истории уводил с сайта или в чужие разделы. Поиск и сортировку передаём
// в адрес — список откроется таким же, каким его видел посетитель.
//
// Если предыдущая страница и есть список этого же раздела, обычный back лучше:
// сохраняется прокрутка и не появляется дубликат записи в истории. В остальных
// случаях replace — карточка не остаётся «предыдущей», иначе браузерная
// «назад» возвращала бы в неё снова.
function goBack() {
  const listRoute = router.resolve({ name: catalog.routes.list })
  const previous = previousPath()
  const cameFromList =
    previous.startsWith('/') &&
    new URL(previous, window.location.origin).pathname === listRoute.path

  if (cameFromList) {
    router.back()
    return
  }

  router.replace({
    name: catalog.routes.list,
    query: catalogContextQuery({ search: search.value, sortBy: sortBy.value })
  })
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

// Публикация и снятие с публикации прямо со страницы: форма не нужна, но оба
// перехода меняют видимость записи для всех, поэтому подтверждаем. Запись
// меняется в общем сторе — бейдж, кнопки и блок комментариев реагируют сами.
function askPublish() {
  const target = item.value
  if (!target) return

  confirm.require({
    header: catalog.form.publishHeader,
    message: catalog.form.publishMessage(target.title),
    icon: 'pi pi-send',
    rejectProps: { label: 'Отмена', severity: 'secondary', outlined: true },
    acceptProps: { label: 'Опубликовать', severity: 'success' },
    accept: async () => {
      try {
        const saved = await publish(target.id)
        toast.add({
          severity: 'success',
          summary: 'Опубликовано',
          detail: saved.title,
          life: 2600
        })
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Не удалось опубликовать',
          detail: String(err?.message ?? err),
          life: 4200
        })
      }
    }
  })
}

function askUnpublish() {
  const target = item.value
  if (!target) return

  confirm.require({
    header: catalog.form.unpublishHeader,
    message: catalog.form.unpublishMessage(target.title),
    icon: 'pi pi-exclamation-triangle',
    rejectProps: { label: 'Отмена', severity: 'secondary', outlined: true },
    acceptProps: { label: 'Снять', severity: 'secondary' },
    accept: async () => {
      try {
        const saved = await unpublish(target.id)
        toast.add({
          severity: 'success',
          summary: 'Снято с публикации',
          detail: saved.title,
          life: 2600
        })
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Не удалось снять с публикации',
          detail: String(err?.message ?? err),
          life: 4200
        })
      }
    }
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
        v-if="!item"
        label="Назад"
        icon="pi pi-arrow-left"
        text
        size="small"
        severity="secondary"
        class="back"
        @click="goBack"
      />

      <div v-if="!loaded && !error" class="detail-skeleton" aria-hidden="true">
        <div class="detail-skeleton__cover">
          <Skeleton width="100%" height="100%" border-radius="18px" />
        </div>

        <div class="detail-skeleton__content">
          <div class="detail-skeleton__top">
            <div class="detail-skeleton__headline">
              <Skeleton width="100%" height="var(--detail-title-lh)" />
              <Skeleton width="64%" height="var(--detail-title-lh)" />
            </div>
            <Skeleton width="40%" height="calc(1rem * 1.55)" />
          </div>

          <Skeleton width="150px" height="50px" border-radius="16px" />
          <Skeleton width="72%" height="26px" />
          <Skeleton height="81px" border-radius="14px" />

          <div class="detail-skeleton__review">
            <Skeleton
              v-for="line in 6"
              :key="line"
              :width="line === 6 ? '62%' : '100%'"
              height="var(--detail-review-lh)"
            />
          </div>

          <!-- Место секции комментариев: она появляется сразу после контента -->
          <div class="detail-skeleton__comments"></div>
        </div>
      </div>

      <template v-else-if="item">
        <CatalogDetail
          :catalog="catalog"
          :item="item"
          :publishing="publishingId === item.id"
          @edit="openEdit"
          @delete="askDelete"
          @publish="askPublish"
          @unpublish="askUnpublish"
        >
          <!-- «Назад» липнет вместе с обложкой — доступна и внизу длинной страницы -->
          <template #aside>
            <Button
              label="Назад"
              icon="pi pi-arrow-left"
              text
              size="small"
              severity="secondary"
              class="back"
              @click="goBack"
            />
          </template>

          <template #after-content>
            <CommentsSection
              v-if="(item.published || isOwner) && commentsAvailable"
              :read-only="!item.published"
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

            <CatalogUpNext :catalog="catalog" :current="item" />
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
  grid-template-columns: var(--detail-cover-width) minmax(0, 1fr);
  gap: 28px;
  align-items: start;
}

/* Обложка 2:3 — та же высота, что у настоящей карточки (300 × 450) */
.detail-skeleton__cover {
  aspect-ratio: var(--detail-cover-ratio);
}

.detail-skeleton__content {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.detail-skeleton__top {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-skeleton__headline {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* Шесть строк резервируют высоту среднего отзыва */
.detail-skeleton__review {
  display: flex;
  flex-direction: column;
  min-height: calc(var(--detail-review-lh) * var(--detail-review-lines));
}

/* Ровно столько занимает секция комментариев без списка */
.detail-skeleton__comments {
  min-height: var(--detail-comments-height);
}

@media (max-width: 820px) {
  .detail-skeleton {
    grid-template-columns: 1fr;
    gap: 20px;
  }

  .detail-skeleton__cover {
    max-width: 240px;
  }
}
</style>
