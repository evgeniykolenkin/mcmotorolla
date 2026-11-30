import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

const routes = [
  {
    path: '/',
    name: 'home',
    component: HomeView,
    meta: { title: 'Игры' }
  },
  {
    path: '/movies',
    name: 'movies',
    component: () => import('../views/MoviesView.vue'),
    meta: { title: 'Фильмы' }
  },
  {
    path: '/game/:slug',
    name: 'game',
    component: () => import('../views/GameView.vue'),
    meta: { title: 'Игра' }
  },
  {
    path: '/movie/:slug',
    name: 'movie',
    component: () => import('../views/MovieView.vue'),
    meta: { title: 'Фильм' }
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

router.afterEach((to) => {
  const base = 'mcmotorolla — игры и фильмы, которые я прошёл'
  document.title = to.name === 'home' ? base : `${to.meta.title ?? 'Страница'} · mcmotorolla`
})

export default router

