/**
 * Длина текста в символах Unicode (code points).
 *
 * Совпадает с char_length() в Postgres: эмодзи «😀» — один символ, хотя в
 * строке JS занимает две UTF-16 code units. Считаем именно так, чтобы
 * клиентский лимит комментария не расходился с серверным: иначе эмодзи
 * «съедали» бы лимит в 2–8 раз.
 */
export function countTextLength(value) {
  return Array.from(String(value ?? '')).length
}

/**
 * Обрезает текст до `max` code points, не разрезая суррогатную пару.
 * Нужно там, где раньше стоял String#slice (ник, короткие подписи).
 */
export function truncateText(value, max) {
  const text = String(value ?? '')
  const limit = Number(max)
  if (!Number.isFinite(limit) || limit <= 0) return ''

  let result = ''
  let length = 0
  for (const char of text) {
    if (length >= limit) break
    result += char
    length += 1
  }
  return result
}
