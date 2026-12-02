/**
 * Оптимистичное применение клика по реакции к агрегату комментария.
 *
 * У гостя на комментарий только одна реакция:
 *   * клик по своей — снимает её;
 *   * клик по чужой — заменяет прежнюю (она уходит в минус, новая в плюс);
 *   * если своей не было — добавляет новую.
 *
 * Список не мутируется: возвращается новый массив, чтобы Vue увидел изменение
 * Map в composable. Пустые чипы не остаются.
 */
export function applyReaction(list, emoji) {
  const mine = list.find((item) => item.reacted)

  if (mine?.emoji === emoji) {
    const count = mine.count - 1
    return count > 0
      ? list.map((item) => (item.emoji === emoji ? { ...item, count, reacted: false } : item))
      : list.filter((item) => item.emoji !== emoji)
  }

  const next = []
  for (const item of list) {
    if (item.reacted) {
      const count = item.count - 1
      if (count > 0) next.push({ ...item, count, reacted: false })
      continue
    }
    next.push(item.emoji === emoji ? { ...item, count: item.count + 1, reacted: true } : item)
  }
  if (!next.some((item) => item.emoji === emoji)) {
    next.push({ emoji, count: 1, reacted: true })
  }
  return next
}
