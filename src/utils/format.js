/** '2024-03-15' → '15 марта 2024' */
export function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
}

/** Дата прохождения или «Не помню», если дата неизвестна. */
export function formatCompletionDate(value) {
  return formatDate(value) || 'Не помню'
}

/**
 * Дата и время комментария: '22 ноября 2026, 14:35'.
 * Для title у относительного времени.
 */
export function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Время комментария по-человечески: «только что», «5 минут назад», «вчера».
 * Старше недели показываем обычной датой, чтобы не читать «8 месяцев назад».
 */
export function formatRelativeTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  // Будущее время из-за рассинхрона часов не показываем: «только что».
  const diff = Math.min(0, date.getTime() - Date.now())
  const abs = Math.abs(diff)

  if (abs < 45_000) return 'только что'

  const rtf = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' })

  if (abs < 60 * 60_000) return rtf.format(Math.round(diff / 60_000), 'minute')
  if (abs < 24 * 60 * 60_000) return rtf.format(Math.round(diff / (60 * 60_000)), 'hour')
  if (abs < 7 * 24 * 60 * 60_000) return rtf.format(Math.round(diff / (24 * 60 * 60_000)), 'day')

  return formatDate(value)
}

/** 12.5 → '12,5 ч' */
export function formatHours(value) {
  if (value === null || value === undefined || value === '') return ''
  return `${String(value).replace('.', ',')} ч`
}

/** Минуты → '2 ч 15 мин' (для фильмов). */
export function formatMinutes(value) {
  if (value === null || value === undefined || value === '') return ''
  const minutes = Math.max(0, Math.round(Number(value)))
  if (!Number.isFinite(minutes)) return ''

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} мин`
  if (!rest) return `${hours} ч`
  return `${hours} ч ${rest} мин`
}

/** Сумма минут → десятичные часы без лишнего нуля: 135 → '2,3'. */
export function formatHoursFromMinutes(value) {
  const minutes = Number(value)
  if (!Number.isFinite(minutes) || minutes <= 0) return '0'
  return (Math.round((minutes / 60) * 10) / 10).toString().replace('.', ',')
}

export const RATING_LABELS = {
  10: 'Шедевр',
  9: 'Великолепно',
  8: 'Отлично',
  7: 'Хорошо',
  6: 'Неплохо',
  5: 'Средне',
  4: 'Слабо',
  3: 'Плохо',
  2: 'Очень плохо',
  1: 'Ужасно'
}

/**
 * Статусы прохождения: порядок — приоритет в сортировке «По статусу прохождения»
 * и в селекте формы (сначала пройденные, потом текущие, потом брошенные).
 */
export const STATUS_OPTIONS = [
  { label: 'Пройдена', value: 'completed' },
  { label: 'Прохожу сейчас', value: 'playing' },
  { label: 'Брошена', value: 'dropped' }
]

export const STATUS_LABELS = Object.fromEntries(
  STATUS_OPTIONS.map((option) => [option.value, option.label])
)

/**
 * Подпись даты прохождения с учётом статуса: «Пройдена: 15 марта 2024».
 * Для «Прохожу сейчас» возвращает пустую строку — статус уже виден в бейдже.
 * labels можно переопределить для другого каталога (например, фильмов).
 */
export function formatCompletionStatusDate(
  status,
  completedAt,
  labels = STATUS_LABELS,
  unknownLabel = 'дата неизвестна'
) {
  const value = status || 'completed'
  if (value === 'playing') return ''

  const label = labels[value] ?? labels.completed
  return `${label}: ${formatDate(completedAt) || unknownLabel}`
}

/** Подпись даты создания карточки: «Добавлена: 15 марта 2024»; без даты — пустая строка. */
export function formatAddedDateLabel(createdAt, adjective = 'Добавлена') {
  const date = formatDate(createdAt)
  return date ? `${adjective}: ${date}` : ''
}

/**
 * Короткие подписи для бейджа на карточке: «Прохожу сейчас» в узкую плашку
 * не влезает. Полные подписи остаются в форме и в title бейджа.
 */
export const STATUS_SHORT_LABELS = {
  completed: 'Пройдена',
  playing: 'Прохожу',
  dropped: 'Брошена'
}

/**
 * Статус для бейджа: старые записи без статуса считаем пройденными —
 * ровно так же, как сортировка «По статусу прохождения» в useGames.
 */
export function statusTone(
  status,
  labels = STATUS_LABELS,
  shortLabels = STATUS_SHORT_LABELS
) {
  const value = shortLabels[status] ? status : 'completed'
  return {
    tone: value,
    short: shortLabels[value],
    label: labels[value]
  }
}

/**
 * Инициалы для заглушки обложки: «Elden Ring» → «ER».
 * Кириллица, латиница и цифры сохраняются, остальные символы отбрасываются.
 */
export function initialsFromTitle(title) {
  return String(title ?? '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

/**
 * Цветовая шкала оценки 1–10.
 * tone — суффикс для CSS-класса, label — текстовое пояснение.
 */
export function ratingTone(rating = 0) {
  const value = Number(rating)

  if (value >= 9) return { tone: 'great', label: RATING_LABELS[value] ?? 'Топ' }
  if (value >= 7) return { tone: 'good', label: RATING_LABELS[value] ?? 'Хорошо' }
  if (value >= 5) return { tone: 'meh', label: RATING_LABELS[value] ?? 'Средне' }
  return { tone: 'bad', label: RATING_LABELS[value] ?? 'Слабо' }
}

/** Date → 'YYYY-MM-DD' (локальная дата, без сдвигов часового пояса). */
export function toIsoDate(value) {
  if (value === null || value === undefined || value === '') return ''

  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 'YYYY-MM-DD' → Date (локальная полночь). */
export function fromIsoDate(value) {
  if (!value) return new Date()
  const [year, month, day] = String(value).split('-').map(Number)
  if (!year || !month || !day) return new Date()

  return new Date(year, month - 1, day)
}

