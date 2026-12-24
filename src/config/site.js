import { isSupabaseConfigured } from '../services/supabaseClient'

/** Канал Twitch: из него собираются ссылки на канал и на его клипы. */
const TWITCH_CHANNEL = 'mcmotorolla'

/**
 * Всё «брендирование» сайта в одном месте.
 * Меняешь ник или ссылку на Twitch/Telegram — правишь только этот файл.
 */
export const site = {
  nickname: 'mcmotorolla',
  // Заголовок сайта для вкладки браузера и поисковиков. Должен совпадать с
  // <title> и og:title в index.html и с SITE_TAGLINE в api/_ogMeta.js —
  // index.html статический, поэтому строка живёт в трёх местах.
  title: 'mcmotorolla — во что играл, что смотрел',
  // Подзаголовок-заголовок hero на главной («Игры, которые я прошёл»).
  tagline: 'Игры, которые я прошёл',
  subtitle:
    'Честный дневник: оценка от 1 до 10, сколько часов заняло и как это было. Без спойлеров там, где можно без них.',
  twitchUrl: `https://www.twitch.tv/${TWITCH_CHANNEL}`,
  // Список клипов канала — ссылка «Все клипы» у виджета клипов в hero
  twitchClipsUrl: `https://www.twitch.tv/${TWITCH_CHANNEL}/clips`,
  telegramUrl: 'https://t.me/mcmotoroller',
  year: new Date().getFullYear()
}

/**
 * Площадки стримера. Из этого списка строятся ссылки в подвале, а также
 * значения по умолчанию для двух кнопок hero на главной и странице фильмов
 * (их можно поменять прямо на сайте — см. src/config/content.js). В шапке соцсетей нет.
 * Пустой url — площадка просто не показывается.
 */
export const socials = [
  {
    key: 'twitch',
    label: 'Twitch',
    title: 'Канал на Twitch',
    icon: 'pi pi-twitch',
    url: site.twitchUrl
  },
  {
    key: 'telegram',
    label: 'Telegram',
    title: 'Телеграм-канал',
    icon: 'pi pi-telegram',
    url: site.telegramUrl
  }
].filter((social) => Boolean(social.url))

/**
 * Режим работы данных.
 * Локальный режим — Supabase не настроен, записи лежат в localStorage браузера.
 * Supabase — если в .env.local заданы VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY.
 */
export const isLocalBackend = !isSupabaseConfigured

/** Email владельца для входа (Supabase Auth). Если пусто — поле показывается в форме. */
export const ownerEmail = import.meta.env.VITE_OWNER_EMAIL ?? ''

/** Пароль локального режима — используется только пока Supabase не настроен. */
export const localOwnerPassword = import.meta.env.VITE_OWNER_PASSWORD ?? 'admin'

/**
 * Номер счётчика Яндекс Метрики (кабинет → счётчик → код счётчика).
 * Не секрет: он виден в исходном коде страниц любого сайта со счётчиком.
 * Пустое значение — аналитика выключена. Подключение и хиты —
 * src/services/metrika.js, старт — src/main.js.
 */
export const ymCounterId = 115558927
