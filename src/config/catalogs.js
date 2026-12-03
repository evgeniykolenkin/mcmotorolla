import {
  STATUS_LABELS,
  STATUS_OPTIONS,
  STATUS_SHORT_LABELS,
  formatAddedDateLabel,
  formatCompletionStatusDate,
  formatDate,
  formatHours,
  formatHoursFromMinutes,
  formatMinutes
} from '../utils/format'
import { kinopoiskFilmUrl, kinopoiskSearchUrl } from '../utils/kinopoisk'

/**
 * Описание каталогов сайта.
 *
 * Игры и фильмы хранятся в отдельных таблицах, но приложение работает с общей
 * моделью записи:
 *   title, slug, coverUrl, category, genre, rating, duration, finishedAt,
 *   verdict, review, status, published, releaseYear, externalId,
 *   createdAt, updatedAt.
 *
 * category — платформа у игры и режиссёр у фильма;
 * duration — часы у игры и минуты у фильма;
 * finishedAt — дата прохождения или просмотра;
 * externalId — Steam appid или TMDB id;
 * kinopoiskId — id фильма на Кинопоиске (только у фильмов: ссылка для зрителя).
 *
 * Здесь же лежат подписи, маршруты и правила отображения, чтобы карточки,
 * фильтры, формы и админка были общими для обоих разделов.
 */

export const GAME_PLATFORMS = [
  'ПК',
  'PlayStation 5',
  'PlayStation 4',
  'Xbox Series X/S',
  'Nintendo Switch',
  'Steam Deck',
  'Мобильные'
]

export const MOVIE_STATUS_OPTIONS = [
  { label: 'Просмотрен', value: 'completed' },
  { label: 'Смотрю сейчас', value: 'playing' },
  { label: 'Брошен', value: 'dropped' }
]

export const MOVIE_STATUS_LABELS = Object.fromEntries(
  MOVIE_STATUS_OPTIONS.map((option) => [option.value, option.label])
)

export const MOVIE_STATUS_SHORT_LABELS = {
  completed: 'Просмотрен',
  playing: 'Смотрю',
  dropped: 'Брошен'
}


const games = {
  key: 'games',
  table: 'games',
  storageKey: 'mcmotorolla.games.v1',
  migration: 'supabase/0001_games.sql',
  commentsTarget: 'game',
  routes: {
    list: 'games',
    detail: 'game'
  },
  admin: {
    tab: 'games',
    tabLabel: 'Игры',
    title: 'Список игр',
    eyebrow: 'панель админа',
    addLabel: 'Добавить игру',
    emptyTitle: 'В дневнике нет ни одной записи',
    emptyText: 'Добавь первую игру — она сразу появится в разделе «Игры».'
  },
  hero: {
    title: 'Игры, которые я прошёл',
    subtitle: 'Дневник пройденных игр: оценки, часы и заметки.',
    icon: 'pi pi-desktop'
  },
  labels: {
    singular: 'игра',
    singularAccusative: 'игру',
    plural: 'игры',
    listTitle: 'Игры',
    item: 'Игра',
    catalogTitle: 'Игры',
    review: 'Как проходил',
    reviewPlaceholder: '**Итог:** коротко о впечатлениях.\n\n## Что понравилось\n- …',
    verdict: 'Короткий вывод',
    verdictPlaceholder: 'Одна фраза, которая попадёт на карточку',
    emptyReview: 'Описание прохождения пока не заполнено.',
    emptyTitle: 'Игр пока нет',
    emptyText: 'Как только стример пройдёт первую игру, она появится здесь.',
    emptyOwnerText: 'Добавь первую игру через панель владельца.',
    notFoundTitle: 'Игра недоступна',
    notFoundText: 'Возможно, запись удалили, ссылка устарела или игру сняли с публикации.',
    notFoundOwnerText: 'Возможно, запись удалили, ссылка устарела или игру сняли с публикации.',
    searchPlaceholder: 'Поиск по названию, жанру, описанию…',
    searchAria: 'Поиск по играм',
    viewAria: 'Вид игр',
    total: (count) => `Всего игр: ${count}`,
    found: (total, found) => `${total} · найдено: ${found}`,
    noResultsTitle: 'Ничего не нашлось',
    noResultsText: 'Попробуй изменить запрос или сбросить поиск.',
    upNext: {
      title: 'Рядом по подборке',
      all: 'Все игры',
      aria: 'Игры рядом по подборке',
      prev: 'Предыдущие игры',
      next: 'Следующие игры'
    }
  },
  category: {
    label: 'Платформа',
    type: 'select',
    options: GAME_PLATFORMS,
    default: 'ПК'
  },
  date: {
    label: 'Дата прохождения',
    columnLabel: 'Дата прохождения',
    addedAdjective: 'Добавлена',
    unknown: 'Не помню',
    format: (value) => formatDate(value) || 'Не помню',
    statusLabel: (status, value) =>
      formatCompletionStatusDate(status, value, STATUS_LABELS),
    addedLabel: (createdAt) => formatAddedDateLabel(createdAt, 'Добавлена')
  },
  duration: {
    label: 'Часов в игре',
    shortLabel: 'ч',
    placeholder: '—',
    format: formatHours,
    input: { min: 0, max: 9999, maxFractionDigits: 1 },
    statLabel: 'Часов в играх',
    statValue: (value) => String(Math.round(value)),
    statSuffix: ''
  },
  statusOptions: STATUS_OPTIONS,
  statusLabels: STATUS_LABELS,
  statusShortLabels: STATUS_SHORT_LABELS,
  sort: {
    added: 'По дате добавления',
    recent: 'По дате прохождения',
    rating: 'По оценке',
    title: 'По названию',
    status: 'По статусу прохождения'
  },
  stats: {
    completed: 'Пройдено',
    dropped: 'Брошено',
    average: 'Средняя оценка'
  },
  form: {
    createTitle: 'Новая игра',
    editTitle: 'Редактировать игру',
    submitCreate: 'Добавить игру',
    submitEdit: 'Сохранить изменения',
    titleLabel: 'Название игры *',
    titlePlaceholder: 'Начните вводить название — например, Elden Ring',
    coverAlt: 'Обложка игры',
    savedCreate: 'Игра добавлена',
    savedEdit: 'Изменения сохранены',
    deleted: 'Игра удалена',
    deleteHeader: 'Удалить игру?',
    deleteMessage: (title) =>
      `«${title}» исчезнет из дневника. Действие необратимо.`,
    publishHeader: 'Опубликовать игру?',
    publishMessage: (title) =>
      `«${title}» появится в общем каталоге и станет доступна всем посетителям. Комментарии и реакции к ней тоже станут публичными.`,
    unpublishHeader: 'Снять игру с публикации?',
    unpublishMessage: (title) =>
      `«${title}» и комментарии к ней исчезнут с сайта. Комментарии сохранятся: вы продолжите видеть их здесь, а после повторной публикации они снова станут видны всем.`
  },
  metadata: {
    provider: 'steam',
    hint: 'Подсказки из Steam подставят обложку, жанр и год. Платформу и текст выбираете сами.',
    empty: 'В Steam ничего не нашлось — введите название вручную',
    unavailable: 'Steam не отвечает — заполните поля вручную',
    detailsError: 'Не удалось загрузить данные из Steam — заполните вручную',
    filledHint: 'Данные из Steam — можно заменить своей ссылкой',
    manualCoverHint: 'Можно вставить ссылку на любую картинку'
  },
  externalLink: (item) =>
    item.externalId
      ? {
          label: 'Steam',
          title: 'Страница игры в Steam',
          url: `https://store.steampowered.com/app/${item.externalId}/`
        }
      : null,
  columns: {
    title: 'title',
    slug: 'slug',
    coverUrl: 'cover_url',
    category: 'platform',
    genre: 'genre',
    rating: 'rating',
    duration: 'hours',
    finishedAt: 'completed_at',
    verdict: 'verdict',
    review: 'review',
    status: 'status',
    published: 'published',
    releaseYear: 'release_year',
    externalId: 'steam_app_id'
  },
  optionalColumns: ['release_year', 'steam_app_id'],
  heroContentKey: 'hero'
}


const movies = {
  key: 'movies',
  table: 'movies',
  storageKey: 'mcmotorolla.movies.v1',
  migration: 'supabase/0006_movies.sql',
  commentsTarget: 'movie',
  routes: {
    list: 'movies',
    detail: 'movie'
  },
  admin: {
    tab: 'movies',
    tabLabel: 'Фильмы',
    title: 'Список фильмов',
    eyebrow: 'панель админа',
    addLabel: 'Добавить фильм',
    emptyTitle: 'В дневнике нет ни одного фильма',
    emptyText: 'Добавь первый фильм — он сразу появится в разделе «Фильмы».'
  },
  hero: {
    title: 'Фильмы, которые я посмотрел',
    subtitle: 'Оценки, впечатления и заметки — без спойлеров там, где можно без них.',
    icon: 'pi pi-video'
  },
  labels: {
    singular: 'фильм',
    singularAccusative: 'фильм',
    plural: 'фильмы',
    listTitle: 'Фильмы',
    item: 'Фильм',
    catalogTitle: 'Фильмы',
    review: 'Впечатления',
    reviewPlaceholder: '**Итог:** коротко о впечатлениях.\n\n## Что понравилось\n- …',
    verdict: 'Короткий вывод',
    verdictPlaceholder: 'Одна фраза, которая попадёт на карточку',
    emptyReview: 'Впечатления пока не описаны.',
    emptyTitle: 'Фильмов пока нет',
    emptyText: 'Как только появится первый просмотренный фильм, он будет здесь.',
    emptyOwnerText: 'Добавь первый фильм через панель владельца.',
    notFoundTitle: 'Фильм недоступен',
    notFoundText: 'Возможно, запись удалили, ссылка устарела или фильм сняли с публикации.',
    notFoundOwnerText: 'Возможно, запись удалили, ссылка устарела или фильм сняли с публикации.',
    searchPlaceholder: 'Поиск по названию, жанру, режиссёру…',
    searchAria: 'Поиск по фильмам',
    viewAria: 'Вид фильмов',
    total: (count) => `Всего фильмов: ${count}`,
    found: (total, found) => `${total} · найдено: ${found}`,
    noResultsTitle: 'Ничего не нашлось',
    noResultsText: 'Попробуй изменить запрос или сбросить поиск.',
    upNext: {
      title: 'Рядом по подборке',
      all: 'Все фильмы',
      aria: 'Фильмы рядом по подборке',
      prev: 'Предыдущие фильмы',
      next: 'Следующие фильмы'
    }
  },
  category: {
    label: 'Режиссёр',
    type: 'text',
    options: [],
    default: ''
  },
  date: {
    label: 'Дата просмотра',
    columnLabel: 'Дата просмотра',
    addedAdjective: 'Добавлен',
    unknown: 'Не помню',
    format: (value) => formatDate(value) || 'Не помню',
    statusLabel: (status, value) =>
      formatCompletionStatusDate(status, value, MOVIE_STATUS_LABELS),
    addedLabel: (createdAt) => formatAddedDateLabel(createdAt, 'Добавлен')
  },
  duration: {
    label: 'Длительность, мин',
    shortLabel: 'мин',
    placeholder: '—',
    format: formatMinutes,
    input: { min: 1, max: 999, maxFractionDigits: 0 },
    statLabel: 'Часов просмотра',
    statValue: formatHoursFromMinutes,
    statSuffix: ''
  },
  statusOptions: MOVIE_STATUS_OPTIONS,
  statusLabels: MOVIE_STATUS_LABELS,
  statusShortLabels: MOVIE_STATUS_SHORT_LABELS,
  sort: {
    added: 'По дате добавления',
    recent: 'По дате просмотра',
    rating: 'По оценке',
    title: 'По названию',
    status: 'По статусу просмотра'
  },
  stats: {
    completed: 'Просмотрено',
    dropped: 'Брошено',
    average: 'Средняя оценка'
  },

  form: {
    createTitle: 'Новый фильм',
    editTitle: 'Редактировать фильм',
    submitCreate: 'Добавить фильм',
    submitEdit: 'Сохранить изменения',
    titleLabel: 'Название фильма *',
    titlePlaceholder: 'Начните вводить название — например, Дюна',
    coverAlt: 'Обложка фильма',
    savedCreate: 'Фильм добавлен',
    savedEdit: 'Изменения сохранены',
    deleted: 'Фильм удалён',
    deleteHeader: 'Удалить фильм?',
    deleteMessage: (title) =>
      `«${title}» исчезнет из дневника. Действие необратимо.`,
    publishHeader: 'Опубликовать фильм?',
    publishMessage: (title) =>
      `«${title}» появится в общем каталоге и станет доступен всем посетителям. Комментарии и реакции к нему тоже станут публичными.`,
    unpublishHeader: 'Снять фильм с публикации?',
    unpublishMessage: (title) =>
      `«${title}» и комментарии к нему исчезнут с сайта. Комментарии сохранятся: вы продолжите видеть их здесь, а после повторной публикации они снова станут видны всем.`,
    kinopoiskLabel: 'Кинопоиск',
    kinopoiskHint:
      'Заполнится само, когда выберете фильм в подсказках TMDB. Можно исправить: ID или ссылка вида https://www.kinopoisk.ru/film/435/ — без ID кнопка ведёт на поиск'
  },
  metadata: {
    provider: 'tmdb',
    hint: 'Подсказки из TMDB подставят постер, жанр, год и режиссёра. Оценку и текст выбираете сами.',
    empty: 'В TMDB ничего не нашлось — введите название вручную',
    unavailable: 'TMDB не отвечает — заполните поля вручную',
    detailsError: 'Не удалось загрузить данные из TMDB — заполните вручную',
    filledHint: 'Данные из TMDB — можно заменить своей ссылкой',
    manualCoverHint: 'Можно вставить ссылку на любую картинку'
  },
  /**
   * Ссылка на Кинопоиск: точная страница, если в карточке заполнен kinopoiskId,
   * иначе — поиск по названию и году. TMDB зрителю не показываем: часть сетей
   * его не открывает, а метаданные из него всё равно приходят при заполнении.
   */
  externalLink: (item) => {
    if (item.kinopoiskId) {
      return {
        label: 'Кинопоиск',
        title: 'Страница фильма на Кинопоиске',
        url: kinopoiskFilmUrl(item.kinopoiskId)
      }
    }

    const query = [item.title, item.releaseYear].filter(Boolean).join(' ').trim()
    if (!query) return null

    return {
      label: 'Кинопоиск',
      title: 'Найти фильм на Кинопоиске',
      url: kinopoiskSearchUrl(item.title, item.releaseYear)
    }
  },
  columns: {
    title: 'title',
    slug: 'slug',
    coverUrl: 'cover_url',
    category: 'director',
    genre: 'genre',
    rating: 'rating',
    duration: 'runtime_minutes',
    finishedAt: 'watched_at',
    verdict: 'verdict',
    review: 'review',
    status: 'status',
    published: 'published',
    releaseYear: 'release_year',
    externalId: 'tmdb_id',
    kinopoiskId: 'kinopoisk_id'
  },
  optionalColumns: ['kinopoisk_id'],
  heroContentKey: 'moviesHero'
}

export const catalogs = { games, movies }
export const catalogList = [games, movies]

export function getCatalog(key) {
  return catalogs[key] ?? catalogs.games
}

export function catalogSortOptions(catalog) {
  return [
    { label: catalog.sort.added, value: 'added' },
    { label: catalog.sort.recent, value: 'recent' },
    { label: catalog.sort.rating, value: 'rating' },
    { label: catalog.sort.title, value: 'title' },
    { label: catalog.sort.status, value: 'status' }
  ]
}

