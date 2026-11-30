import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useAuth } from '../composables/useAuth'

const routes = [
  {
    path: '/',
    // Игры остаются домашней страницей, но у раздела теперь явный адрес.
    redirect: (to) => ({ name: 'games', query: to.query, hash: to.hash })
  },
  {
    path: '/games',
    name: 'games',
    component: HomeView,
    meta: { title: 'Игры' }
  },
  {
    path: '/games/:slug',
    name: 'game',
    component: () => import('../views/GameView.vue'),
    meta: { title: 'Игра' }
  },
  {
    path: '/movies',
    name: 'movies',
    component: () => import('../views/MoviesView.vue'),
    meta: { title: 'Фильмы', requiresOwner: true }
  },
  {
    path: '/movies/:slug',
    name: 'movie',
    component: () => import('../views/MovieView.vue'),
    meta: { title: 'Фильм', requiresOwner: true }
  },
  // Старые адреса не ломаем: внешние ссылки и закладки редиректят на новые.
  {
    path: '/game/:slug',
    redirect: (to) => ({
      name: 'game',
      params: { slug: to.params.slug },
      query: to.query,
      hash: to.hash
    })
  },
  {
    path: '/movie/:slug',
    redirect: (to) => ({
      name: 'movie',
      params: { slug: to.params.slug },
      query: to.query,
      hash: to.hash
    })
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../views/AdminView.vue'),
    meta: { title: 'Панель админа' }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
    meta: { title: 'Страница не найдена' }
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, behavior: 'smooth' }
    return { top: 0 }
  }
})

// Фильмы пока в тёмном запуске: публичные маршруты доступны только владельцу.
// header намеренно остаётся disabled, поэтому попасть сюда можно лишь прямым URL.
router.beforeEach((to) => {
  if (!to.meta.requiresOwner) return true

  const { isOwner } = useAuth()
  return isOwner.value ? true : { name: 'games' }
})

router.afterEach((to) => {
  const base = 'mcmotorolla — игры и фильмы, которые я прошёл'
  document.title = to.name === 'games' ? base : `${to.meta.title ?? 'Страница'} · mcmotorolla`
})

export default router

