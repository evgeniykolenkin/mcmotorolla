<script setup>
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "primevue/usetoast";
import Button from "primevue/button";
import Message from "primevue/message";
import LoginPanel from "../components/LoginPanel.vue";
import AdminCatalogTabs from "../components/AdminCatalogTabs.vue";
import AdminCatalogPanel from "../components/AdminCatalogPanel.vue";
import AdminCommentsPanel from "../components/AdminCommentsPanel.vue";
import ScrollTopButton from "../components/ScrollTopButton.vue";
import ThemeMenu from "../components/ThemeMenu.vue";
import { useAuth } from "../composables/useAuth";
import { useCommentNotifications } from "../composables/useCommentNotifications";
import { useMoviesAvailability } from "../composables/useMoviesAvailability";
import { catalogList, getCatalog } from "../config/catalogs";
import { isLocalBackend } from "../config/site";
import { commentsAvailable } from "../services/commentsRepository";

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { isOwner, signOut } = useAuth();
// Тот же счётчик, что у колокольчика в шапке: пока комментарий не открыли,
// он числится новым — и в фиде, и на вкладке, и меткой в таблице.
const { unread: unreadComments } = useCommentNotifications();
const { available: moviesAvailable, checked: moviesChecked } =
  useMoviesAvailability();

const panel = ref(null);

// Вкладка фильмов в админке доступна всегда — даже до применения миграции.
// В этом случае панель покажет ошибку с именем SQL-файла.
const TAB_KEYS = ["games", "movies", "comments"];

const activeTab = computed(() =>
  TAB_KEYS.includes(route.query.tab) ? route.query.tab : "games",
);
const isCommentsTab = computed(() => activeTab.value === "comments");
const activeCatalog = computed(() =>
  isCommentsTab.value ? null : getCatalog(activeTab.value),
);

// Комментарии живут только в Supabase, поэтому в локальном режиме вкладки нет.
const tabs = computed(() => {
  const list = catalogList.map((catalog) => ({
    key: catalog.key,
    label: catalog.admin.tabLabel,
    icon: catalog.hero.icon,
  }));

  if (commentsAvailable) {
    list.push({
      key: "comments",
      label: "Комментарии",
      icon: "pi pi-comments",
      badge: unreadComments.value,
    });
  }

  return list;
});

// ?tab=games|movies|comments — единственный источник активной вкладки.
// Неизвестное значение приводим к «Игры», чтобы ссылка была честной.
watch(
  () => route.query.tab,
  (tab) => {
    if (tab === "games" || tab === "movies") return;
    if (tab === "comments" && commentsAvailable) return;

    router.replace({
      name: "admin",
      query: { ...route.query, tab: "games" },
    });
  },
  { immediate: true },
);

function selectTab(tab) {
  if (tab === activeTab.value) return;

  const query = { ...route.query, tab };
  delete query.create;
  router.replace({ name: "admin", query });
}

function openCreate() {
  panel.value?.openCreate();
}

function onLogin() {
  toast.add({
    severity: "success",
    summary: "Вход выполнен",
    detail: "Теперь можно добавлять и редактировать записи",
    life: 2600,
  });
}

async function doSignOut() {
  await signOut();
  toast.add({ severity: "secondary", summary: "Вы вышли", life: 2000 });
}
</script>

<template>
  <div class="page">
    <div class="container stack">
      <header class="admin-head">
        <div>
          <p class="admin-head__eyebrow">
            {{ isCommentsTab ? "Панель админа" : activeCatalog.admin.eyebrow }}
          </p>
          <h1 class="admin-head__title">
            {{ isCommentsTab ? "Комментарии" : activeCatalog.admin.title }}
          </h1>
        </div>
      </header>

      <LoginPanel v-if="!isOwner" @success="onLogin" />

      <template v-else>
        <Message v-if="isLocalBackend" severity="secondary" :closable="false">
          Локальный режим: записи хранятся только в этом браузере (localStorage)
          и не видны посетителям. Задайте VITE_SUPABASE_URL и
          VITE_SUPABASE_ANON_KEY, чтобы подключить базу данных.
        </Message>

        <div class="admin-toolbar">
          <div class="admin-toolbar__tabs">
            <AdminCatalogTabs
              :active="activeTab"
              :tabs="tabs"
              @select="selectTab"
            />
          </div>

          <div class="admin-head__actions">
            <Button
              v-if="!isCommentsTab"
              :label="activeCatalog.admin.addLabel"
              icon="pi pi-plus"
              @click="openCreate"
            />
            <ThemeMenu />
            <Button
              label="Выйти"
              icon="pi pi-sign-out"
              outlined
              severity="danger"
              @click="doSignOut"
            />
          </div>
        </div>

        <Message
          v-if="activeTab === 'movies' && moviesChecked && !moviesAvailable"
          severity="warn"
          :closable="false"
        >
          Таблица movies ещё не создана — выполните supabase/0006_movies.sql.
          Вкладка открыта для проверки, но сохранить фильм в базе данных пока
          нельзя.
        </Message>

        <AdminCatalogPanel
          v-if="!isCommentsTab"
          :key="activeTab"
          ref="panel"
          :catalog-key="activeTab"
        />
        <AdminCommentsPanel v-else />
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

/* Табы и действия — одна строка: кнопки стоят на линии табов, а не вторым
   рядом в шапке. Заголовок остаётся отдельным блоком над ними. Выравнивание по
   низу нужно из-за border-bottom у табов — кнопки встают ровно на эту линию. */
.admin-toolbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}

/* Табы забирают свободную ширину и прокручиваются внутри себя, а не растягивают
   страницу: иначе рядом с кнопками появлялся бы горизонтальный скролл. */
.admin-toolbar__tabs {
  flex: 1 1 auto;
  min-width: 0;
}

.admin-head__actions {
  display: flex;
  gap: 8px;
  flex: 0 0 auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}

@media (max-width: 720px) {
  .admin-head {
    align-items: flex-start;
  }
}

/* Переход в колонку происходит раньше, чем ломается шапка: уже на планшете
   кнопки вместе с табами не помещаются в одну строку и начали бы поджимать
   вкладки. Кнопки сверху: они остаются на первом экране и не уезжают под
   горизонтально прокручиваемый список вкладок. */
@media (max-width: 860px) {
  .admin-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .admin-head__actions {
    order: -1;
    justify-content: flex-start;
  }
}
</style>
