import { catalogs } from './catalogs'
import { site } from './site'
import { clipPageUrl, parseTwitchClipUrl } from '../utils/twitch'

/**
 * Тексты, которые владелец правит прямо на сайте (шапка, hero каталогов, подвал).
 *
 * Здесь — значения по умолчанию: они показываются, пока в базе нет своих
 * (и если Supabase недоступен). Реальные правки лежат в public.site_settings
 * и перекрывают дефолт по ключу.
 *
 * Ключ — путь через точку: 'hero.title' → content.hero.title,
 * 'moviesHero.title' → content.moviesHero.title.
 *
 * Кнопки hero общие для всех страниц каталога: правка на главной сразу видна
 * на странице фильмов и наоборот. Тексты и фоны у страниц остаются своими.
 */
const sharedHeroButtons = {
  primaryLabel: 'Смотреть на Twitch',
  primaryUrl: site.twitchUrl,
  primaryIcon: 'pi pi-twitch',
  primaryColor: 'accent',
  secondaryLabel: 'Телеграм-канал',
  secondaryUrl: site.telegramUrl,
  secondaryIcon: 'pi pi-telegram',
  secondaryColor: 'outline'
}

/** Положение фона по умолчанию для любой страницы с hero. */
const DEFAULT_HERO_BG_POSITION = '50% 50%'

export const contentDefaults = {
  // В шапке правится только картинка: ник и подпись живут в src/config/site.js
  brand: {
    avatarUrl: ''
  },
  // Главная страница (/games): свой текст и фон + общие кнопки hero.
  hero: {
    title: site.tagline,
    subtitle: site.subtitle,
    ...sharedHeroButtons,
    // Добавленные владельцем кнопки: JSON-массив [{ label, url, icon, color }]
    extraButtons: [],
    // Twitch-клипы для виджета в hero: JSON-массив ссылок на клипы.
    // Пустой список (дефолт) — виджета нет, hero выглядит как обычно.
    clips: [],
    bgUrl: '',
    bgPosition: DEFAULT_HERO_BG_POSITION
  },
  // Страница фильмов (/movies): только свои текст и фон, кнопки — из hero.
  moviesHero: {
    title: catalogs.movies.hero.title,
    subtitle: catalogs.movies.hero.subtitle,
    bgUrl: '',
    bgPosition: DEFAULT_HERO_BG_POSITION
  },
  // Клипы страниц записей: объект { [id записи]: [ссылки на клипы] }.
  // Ключи приходят из настроек как itemClips.<id>, дефолт — ни у кого клипов нет.
  itemClips: {},
  footer: {
    text: `${site.nickname} · дневник игр и фильмов`
  },
  appearance: {
    // Цветовой пресет сайта: id из src/config/themes.js
    theme: 'purple'
  }
}

/** Иконки для кнопок hero — только те, что есть в PrimeIcons. */
export const BUTTON_ICONS = [
  { label: 'Twitch', value: 'pi pi-twitch' },
  { label: 'Telegram', value: 'pi pi-telegram' },
  { label: 'YouTube', value: 'pi pi-youtube' },
  { label: 'Discord', value: 'pi pi-discord' },
  { label: 'Twitter / X', value: 'pi pi-twitter' },
  { label: 'Instagram', value: 'pi pi-instagram' },
  { label: 'TikTok', value: 'pi pi-tiktok' },
  { label: 'Facebook', value: 'pi pi-facebook' },
  { label: 'Сайт', value: 'pi pi-globe' },
  { label: 'Ссылка', value: 'pi pi-link' },
  { label: 'Донат', value: 'pi pi-heart' },
  { label: 'Игра', value: 'pi pi-star' },
  { label: 'Видео', value: 'pi pi-video' },
  { label: 'Внешняя ссылка', value: 'pi pi-external-link' }
]

/**
 * Цвета кнопок hero. accent — акцент текущей темы без явного severity,
 * outline — прозрачная кнопка с рамкой (прежний вид добавленных кнопок),
 * остальные значения совпадают с severity PrimeVue.
 */
export const BUTTON_COLORS = [
  { label: 'Акцентный', value: 'accent', swatch: 'var(--app-accent)' },
  { label: 'Синий', value: 'info', swatch: '#0ea5e9' },
  { label: 'Зелёный', value: 'success', swatch: '#22c55e' },
  { label: 'Оранжевый', value: 'warn', swatch: '#f97316' },
  { label: 'Красный', value: 'danger', swatch: '#ef4444' },
  { label: 'Фиолетовый', value: 'help', swatch: '#a855f7' },
  {
    label: 'Контрастный',
    value: 'contrast',
    swatch: 'linear-gradient(135deg, #0f172a 0 50%, #f8fafc 50% 100%)'
  },
  {
    label: 'Прозрачный',
    value: 'outline',
    swatch: 'repeating-linear-gradient(45deg, transparent 0 3px, var(--app-border) 3px 4px)'
  }
]

export const MAX_EXTRA_BUTTONS = 4
// Клипы в настройке hero.clips: список ручной, а плеер один — пятнадцати хватает
// с запасом (это же число — лимит редактора клипов по умолчанию)
export const MAX_CLIPS = 15
// Клипы на странице игры/фильма: свой список у каждой записи, но поменьше
export const MAX_ITEM_CLIPS = 10
// Ключи настроек клипов записей: itemClips.<id записи>
export const ITEM_CLIPS_PREFIX = 'itemClips.'
// Название клипа в редакторе: короткая подпись-лейбл, длинное обрезаем
export const MAX_CLIP_TITLE = 80

/**
 * Положение фона главной — это значение CSS object-position в процентах.
 * Проценты, а не top/center/bottom: владелец выбирает любой кусок кадра,
 * а не три фиксированных, и это же значение двигает рамку в диалоге.
 */
export const BG_POSITIONS = [
  { label: 'Верх', value: '50% 0%' },
  { label: 'Центр', value: '50% 50%' },
  { label: 'Низ', value: '50% 100%' }
]

// Белый список иконок кнопок: всё, что пришло из базы, проверяется по нему
const ICON_VALUES = new Set(BUTTON_ICONS.map((icon) => icon.value))
// Белый список цветов: произвольные значения из базы не попадут в severity
const COLOR_VALUES = new Set(BUTTON_COLORS.map((color) => color.value))
// Старые записи в базе: до раунда 5 позиция хранилась как top | center | bottom
const POSITION_PRESETS = { top: '50% 0%', center: '50% 50%', bottom: '50% 100%' }
const POSITION_PATTERN = /^(\d{1,3})%\s+(\d{1,3})%$/
const FALLBACK_ICON = 'pi pi-external-link'

/** Ссылка кнопки: только http(s), иначе пустая строка. */
export function normalizeUrl(value) {
  const url = String(value ?? '').trim()
  if (!/^https?:\/\//i.test(url)) return ''

  try {
    return new URL(url).toString()
  } catch {
    return ''
  }
}

/** Цвет кнопки из белого списка; неизвестное значение заменяется на fallback. */
export function normalizeButtonColor(value, fallback = 'accent') {
  const color = String(value ?? '').trim()
  return COLOR_VALUES.has(color) ? color : fallback
}

/**
 * Настройки PrimeVue Button для цвета hero-кнопки.
 * accent — акцент текущей темы (severity не задаём), outline — прозрачная.
 */
export function buttonAppearance(value) {
  const color = normalizeButtonColor(value)
  if (color === 'outline') return { severity: 'secondary', outlined: true }
  if (color === 'accent') return { severity: undefined, outlined: false }
  return { severity: color, outlined: false }
}

function normalizeExtraButton(raw) {
  if (!raw || typeof raw !== 'object') return null

  const label = String(raw.label ?? '').trim().slice(0, 40)
  const url = normalizeUrl(raw.url)
  if (!label || !url) return null

  const icon = ICON_VALUES.has(raw.icon) ? raw.icon : FALLBACK_ICON
  // Старые кнопки без color остаются прозрачными, как были до выбора цвета
  const color = normalizeButtonColor(raw.color, 'outline')
  return { label, url, icon, color }
}

/** Массив добавленных кнопок из JSON: чистим мусор и ограничиваем количество. */
export function normalizeExtraButtons(value) {
  const list = Array.isArray(value) ? value : []

  return list.map(normalizeExtraButton).filter(Boolean).slice(0, MAX_EXTRA_BUTTONS)
}

/**
 * Запись списка клипов — пара «ссылка + название»: { url, title }. Название
 * необязательное: пустая строка значит «как раньше, без подписи». Старые
 * настройки хранили просто ссылки строкой — читаем и их тоже.
 */
export function clipLinkOf(item) {
  return typeof item === 'string' ? item : String(item?.url ?? '')
}

export function clipTitleOf(item) {
  return typeof item === 'string' || !item ? '' : String(item.title ?? '')
}

/** slug клипа из записи списка: и редактору, и плееру нужен именно он. */
export function clipSlugOf(item) {
  return parseTwitchClipUrl(clipLinkOf(item))
}

/** Название клипа: одна строка, без хвостов и не длиннее MAX_CLIP_TITLE. */
export function normalizeClipTitle(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CLIP_TITLE)
}

/**
 * Клипы для виджета-плеера: из сохранённого списка берём только записи с
 * распознанным slug-ом и без дублей (как normalizeClips), но без лимита —
 * плееру нужны и slug для embed, и название владельца для подписи под плеером.
 * Название может быть пустым: тогда подпись в подвале карточки не рисуется.
 */
export function clipsForPlayer(value) {
  const list = Array.isArray(value) ? value : []
  const seen = new Set()
  const result = []

  for (const item of list) {
    const slug = clipSlugOf(item)
    if (!slug || seen.has(slug)) continue

    seen.add(slug)
    result.push({ slug, title: normalizeClipTitle(clipTitleOf(item)) })
  }

  return result
}

/**
 * Клипы Twitch из JSON: только валидные, без дублей, не больше limit
 * (по умолчанию MAX_CLIPS). Храним парой { url, title }: адрес
 * канонический clips.twitch.tv/<slug>, название — как ввёл владелец (может
 * быть пустым). Разбор мягкий (parseTwitchClipUrl): голый slug принимается
 * только здесь, при чтении старых настроек, — редактор требует полную ссылку.
 */
export function normalizeClips(value, limit = MAX_CLIPS) {
  const max = Math.max(1, Number(limit) || MAX_CLIPS)
  const list = Array.isArray(value) ? value : []
  const seen = new Set()
  const result = []

  for (const item of list) {
    const slug = clipSlugOf(item)
    if (!slug || seen.has(slug)) continue

    seen.add(slug)
    result.push({ url: clipPageUrl(slug), title: normalizeClipTitle(clipTitleOf(item)) })
    if (result.length >= max) break
  }

  return result
}

/** Ссылки на клипы страницы записи: тот же формат, лимит поменьше. */
export function normalizeItemClips(value) {
  return normalizeClips(value, MAX_ITEM_CLIPS)
}

/**
 * Позиция фона: старые top/center/bottom, проценты вида «50% 30%» или дефолт.
 * Проценты ограничиваем 0–100, чтобы в CSS не улетело что-то вроде «300%».
 */
export function normalizeBgPosition(value) {
  const position = String(value ?? '').trim().toLowerCase()
  if (POSITION_PRESETS[position]) return POSITION_PRESETS[position]

  const match = position.match(POSITION_PATTERN)
  if (!match) return '50% 50%'

  const clamp = (part) => Math.min(100, Math.max(0, Number(part)))
  return `${clamp(match[1])}% ${clamp(match[2])}%`
}

/**
 * Кнопки hero общие для страниц каталога: их читают и главная, и фильмы.
 * Название ключа осталось `hero`, поэтому уже сохранённые кнопки не теряются.
 */
export const HERO_BUTTONS_CONTENT_KEY = 'hero'

/** У каждой страницы свой заголовок, подзаголовок и фон. */
const HERO_PAGE_CONTENT_KEYS = ['hero', 'moviesHero']
const HERO_PAGE_TEXT_FIELDS = ['title', 'subtitle']
const HERO_BUTTON_TEXT_FIELDS = [
  'primaryLabel',
  'primaryIcon',
  'secondaryLabel',
  'secondaryIcon'
]

/**
 * Пустое значение в базе не должно оставлять шапку или заголовок без текста,
 * поэтому для этих ключей пустая строка = «показывать дефолт».
 * Для картинок и ссылок кнопок hero пустая строка — осознанное действие:
 * «картинки нет» / «кнопку скрыть».
 */
const KEEP_DEFAULT_WHEN_EMPTY = new Set([
  ...HERO_PAGE_CONTENT_KEYS.flatMap((prefix) =>
    HERO_PAGE_TEXT_FIELDS.map((field) => `${prefix}.${field}`)
  ),
  ...HERO_BUTTON_TEXT_FIELDS.map((field) => `${HERO_BUTTONS_CONTENT_KEY}.${field}`),
  'footer.text'
])

/**
 * Ключи, которые в базе лежат строкой JSON, а в приложении — массивом.
 * Для каждого — свой нормализатор: битый JSON оставляет дефолт.
 */
const JSON_NORMALIZERS = {
  [`${HERO_BUTTONS_CONTENT_KEY}.extraButtons`]: normalizeExtraButtons,
  [`${HERO_BUTTONS_CONTENT_KEY}.clips`]: normalizeClips
}

/** Ключи позиции фона: значения нормализуются для каждой страницы отдельно. */
const BG_POSITION_KEYS = new Set(
  HERO_PAGE_CONTENT_KEYS.map((prefix) => `${prefix}.bgPosition`)
)

/** Кнопки фильмов раньше были отдельными — теперь они общие (hero.*). */
const LEGACY_MOVIES_BUTTON_FIELDS = [
  'primaryLabel',
  'primaryUrl',
  'primaryIcon',
  'primaryColor',
  'secondaryLabel',
  'secondaryUrl',
  'secondaryIcon',
  'secondaryColor',
  'extraButtons'
]

/**
 * Ключи, убранные из интерфейса: старые правки могли остаться в базе,
 * но в дерево контента они больше не попадают.
 */
const DEPRECATED_KEYS = new Set([
  'hero.eyebrow',
  'hero.eyebrowIcon',
  ...LEGACY_MOVIES_BUTTON_FIELDS.map((field) => `moviesHero.${field}`)
])

/**
 * Иконки приходят из базы — проверяем по белому списку и подставляем дефолт
 * конкретного ключа (у кнопок — внешняя ссылка).
 */
const ICON_FALLBACKS = Object.fromEntries(
  ['primaryIcon', 'secondaryIcon'].map((field) => [
    `${HERO_BUTTONS_CONTENT_KEY}.${field}`,
    FALLBACK_ICON
  ])
)

/** Цвета базовых кнопок: пустое или неизвестное значение возвращает прежний вид. */
const COLOR_FALLBACKS = {
  [`${HERO_BUTTONS_CONTENT_KEY}.primaryColor`]: 'accent',
  [`${HERO_BUTTONS_CONTENT_KEY}.secondaryColor`]: 'outline'
}

/** 'hero.title' → значение во вложенном объекте (или undefined). */
export function getByPath(source, path) {
  return String(path)
    .split('.')
    .reduce((value, part) => (value === null || value === undefined ? undefined : value[part]), source)
}

/** 'hero.title' → записывает значение во вложенный объект, создавая уровни. */
export function setByPath(target, path, value) {
  const parts = String(path).split('.')
  const last = parts.pop()
  let node = target

  for (const part of parts) {
    if (!node[part] || typeof node[part] !== 'object') node[part] = {}
    node = node[part]
  }

  node[last] = value
  return target
}

/** Дефолт для конкретного ключа — нужен кнопке «вернуть как было». */
export function defaultFor(key) {
  return getByPath(contentDefaults, key) ?? ''
}

/**
 * Дефолты + правки из базы. Правки приходят плоским объектом
 * ({ 'hero.title': '…' }) и разворачиваются в дерево.
 */
export function applyOverrides(overrides = {}, defaults = contentDefaults) {
  const result = JSON.parse(JSON.stringify(defaults))

  for (const [key, rawValue] of Object.entries(overrides ?? {})) {
    // Убранные из интерфейса ключи просто игнорируем
    if (DEPRECATED_KEYS.has(key)) continue

    // Массивы (кнопки, клипы) хранятся строкой JSON: битый JSON — не повод падать
    if (key in JSON_NORMALIZERS) {
      try {
        setByPath(result, key, JSON_NORMALIZERS[key](JSON.parse(String(rawValue ?? ''))))
      } catch {
        // оставляем дефолт (пустой список)
      }
      continue
    }

    // Клипы страницы записи: itemClips.<id>, тот же JSON-массив ссылок
    if (key.startsWith(ITEM_CLIPS_PREFIX)) {
      try {
        setByPath(result, key, normalizeItemClips(JSON.parse(String(rawValue ?? ''))))
      } catch {
        // битый JSON — оставляем пустой список
      }
      continue
    }

    const value = rawValue === null || rawValue === undefined ? '' : String(rawValue)
    if (!value && KEEP_DEFAULT_WHEN_EMPTY.has(key)) continue
    if (BG_POSITION_KEYS.has(key)) {
      setByPath(result, key, normalizeBgPosition(value))
      continue
    }
    if (key in ICON_FALLBACKS) {
      const fallback = ICON_FALLBACKS[key]
      setByPath(result, key, ICON_VALUES.has(value) ? value : fallback)
      continue
    }
    if (key in COLOR_FALLBACKS) {
      setByPath(result, key, normalizeButtonColor(value, COLOR_FALLBACKS[key]))
      continue
    }

    setByPath(result, key, value)
  }

  return result
}

/**
 * Кнопки hero в порядке показа: слоты primary, secondary и extraButtons.
 * Видимая кнопка — с непустой ссылкой; скрытые остаются в списке, чтобы при
 * перестановке не сдвинуться со своих мест.
 */
function heroButtonSlots(data) {
  const source = data ?? {}
  const extras = Array.isArray(source.extraButtons) ? source.extraButtons : []
  const slot = (label, url, icon, color) => ({
    payload: { label: label ?? '', url: url ?? '', icon: icon ?? '', color: color ?? '' }
  })

  return [
    slot(source.primaryLabel, source.primaryUrl, source.primaryIcon, source.primaryColor),
    slot(
      source.secondaryLabel,
      source.secondaryUrl,
      source.secondaryIcon,
      source.secondaryColor
    ),
    ...extras.map((button) =>
      slot(button?.label, button?.url, button?.icon, button?.color)
    )
  ].map((item) => ({ ...item, visible: Boolean(normalizeUrl(item.payload.url)) }))
}

/**
 * Перестановка кнопок hero перетаскиванием.
 *
 * Кнопки хранятся не одним списком, а слотами: primary*, secondary* и
 * JSON-массив extraButtons. Поэтому смена порядка — это перезапись слотов:
 * первая видимая кнопка уходит в primary, вторая — в secondary, остальные —
 * в extraButtons. Скрытые кнопки (пустая ссылка) остаются на своих местах.
 *
 * from — индекс перетаскиваемой кнопки среди видимых, to — индекс, куда её
 * вставили после удаления из списка. Возвращает patch для save() только с
 * изменившимися ключами или null, если порядок не поменялся.
 */
export function buildHeroButtonOrderPatch(data, from, to) {
  const slots = heroButtonSlots(data)
  const visible = slots.filter((slot) => slot.visible)
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null
  if (from < 0 || from >= visible.length) return null

  const target = Math.min(Math.max(to, 0), visible.length - 1)
  if (target === from) return null

  const order = visible.map((slot) => slot.payload)
  const [moved] = order.splice(from, 1)
  order.splice(target, 0, moved)

  // Видимые слоты получают новые значения, скрытые остаются как были
  let cursor = 0
  const reordered = slots.map((slot) => (slot.visible ? order[cursor++] : slot.payload))
  const [primary, secondary, ...extras] = reordered

  const prefix = HERO_BUTTONS_CONTENT_KEY
  const patch = {
    [`${prefix}.primaryLabel`]: primary.label,
    [`${prefix}.primaryUrl`]: normalizeUrl(primary.url),
    [`${prefix}.primaryIcon`]: primary.icon,
    [`${prefix}.primaryColor`]: normalizeButtonColor(primary.color, 'accent'),
    [`${prefix}.secondaryLabel`]: secondary.label,
    [`${prefix}.secondaryUrl`]: normalizeUrl(secondary.url),
    [`${prefix}.secondaryIcon`]: secondary.icon,
    [`${prefix}.secondaryColor`]: normalizeButtonColor(secondary.color, 'outline'),
    [`${prefix}.extraButtons`]: normalizeExtraButtons(extras)
  }

  // В базу уходят только изменившиеся ключи: лишние правки не нужны
  const source = data ?? {}
  const current = {
    [`${prefix}.primaryLabel`]: String(source.primaryLabel ?? ''),
    [`${prefix}.primaryUrl`]: String(source.primaryUrl ?? ''),
    [`${prefix}.primaryIcon`]: String(source.primaryIcon ?? ''),
    [`${prefix}.primaryColor`]: normalizeButtonColor(source.primaryColor, 'accent'),
    [`${prefix}.secondaryLabel`]: String(source.secondaryLabel ?? ''),
    [`${prefix}.secondaryUrl`]: String(source.secondaryUrl ?? ''),
    [`${prefix}.secondaryIcon`]: String(source.secondaryIcon ?? ''),
    [`${prefix}.secondaryColor`]: normalizeButtonColor(source.secondaryColor, 'outline'),
    [`${prefix}.extraButtons`]: JSON.stringify(normalizeExtraButtons(source.extraButtons))
  }

  const changed = {}
  for (const [key, value] of Object.entries(patch)) {
    const next = key.endsWith('.extraButtons') ? JSON.stringify(value) : String(value)
    if (next === current[key]) continue
    changed[key] = value
  }

  return Object.keys(changed).length ? changed : null
}
