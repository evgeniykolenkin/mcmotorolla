import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useAuth } from '../composables/useAuth'
import { site } from '../config/site'
import { trackPageView } from '../services/metrika'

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
    // Поиск и сортировка переписывают query через replace, оставаясь на той же
    // странице: прокруткой в этом случае управляет сама CatalogView.
    meta: { title: 'Игры', keepQueryScroll: true }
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
    meta: { title: 'Фильмы', requiresOwner: true, keepQueryScroll: true }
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

    // Смена фильтра — это replace того же адреса с другим query. Список
    // каталога в этом случае сам поднимает страницу к панели фильтров
    // (CatalogView), поэтому роутер не должен ни бросать его к hero, ни
    // отматывать в начало. Панель админа сюда не попадает: у её вкладок
    // смена query обязана начинать страницу сверху.
    const samePath = to.name === from.name && to.path === from.path
    if (samePath && to.meta.keepQueryScroll) return false

    const hash = String(to.hash ?? '')
    if (!hash) return { top: 0 }

    // К комментарию из уведомления элемента может ещё не быть: строки
    // приходят запросом уже после смены маршрута, а нужная бывает и вовсе не
    // на первой странице. Поэтому селектор отдаём роутеру только когда
    // элемент реально в DOM — иначе он пишет warning «Couldn't find element».
    // Прокрутку к комментарию всё равно делает сама страница материала через
    // scrollIntoView, когда данные отрисовались.
    //
    // Ищем через getElementById, а не querySelector: id комментария — UUID и
    // может начинаться с цифры, для CSS-селектора это невалидный идентификатор.
    const target =
      hash.length > 1 ? document.getElementById(hash.slice(1)) : null
    if (target) return { el: target, behavior: 'smooth' }

    // Пока элемента нет, внутри той же страницы позицию не трогаем: иначе
    // пользователь «прыгает» в начало и обратно. При переходе с другой
    // страницы показываем начало материала, чтобы не унаследовать прокрутку.
    return samePath ? false : { top: 0 }
  }
})

// Фильмы пока в тёмном запуске: публичные маршруты доступны только владельцу.
// header намеренно остаётся disabled, поэтому попасть сюда можно лишь прямым URL.
router.beforeEach((to) => {
  if (!to.meta.requiresOwner) return true

  const { isOwner } = useAuth()
  return isOwner.value ? true : { name: 'games' }
})

router.afterEach((to, from) => {
  // Заголовок главной — та же строка, что <title> и og:title в index.html.
  const base = site.title
  document.title = to.name === 'games' ? base : `${to.meta.title ?? 'Страница'} · mcmotorolla`

  // Хит Метрики на переход: SPA не перезагружает страницу, поэтому счётчик
  // сам видит только первый заход (подробности — services/metrika.js)
  trackPageView(to, from)
})

export default router

