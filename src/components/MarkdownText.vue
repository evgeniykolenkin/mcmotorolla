<script setup>
import { computed, onBeforeUnmount, watch } from 'vue'
import { renderMarkdown } from '../utils/markdown'

const props = defineProps({
  text: { type: String, default: '' },
  tag: { type: String, default: 'div' }
})

// renderMarkdown уже прогоняет результат через DOMPurify
const html = computed(() => renderMarkdown(props.text))

const SPOILER_HIDE_MS = 5000
const timers = new Map()

function setSpoilerRevealed(spoiler, revealed) {
  spoiler.classList.toggle('is-revealed', revealed)
  spoiler.setAttribute('aria-expanded', String(revealed))
  spoiler.title = revealed ? 'Скрыть спойлер' : 'Показать спойлер'

  clearTimeout(timers.get(spoiler))
  timers.delete(spoiler)

  if (revealed) {
    timers.set(
      spoiler,
      setTimeout(() => setSpoilerRevealed(spoiler, false), SPOILER_HIDE_MS)
    )
  }
}

function clearTimers() {
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
}

// v-html заменяет DOM — старые таймеры относятся к удалённым элементам
watch(html, clearTimers)
onBeforeUnmount(clearTimers)

function onSpoilerClick(event) {
  const spoiler = event.target?.closest?.('.md-spoiler')
  if (!spoiler) return

  if (!spoiler.classList.contains('is-revealed')) {
    // Ссылка внутри скрытого спойлера не должна сработать до раскрытия
    event.preventDefault()
    setSpoilerRevealed(spoiler, true)
    return
  }

  // По ссылке внутри раскрытого спойлера кликаем как обычно
  if (event.target.closest?.('a')) return
  setSpoilerRevealed(spoiler, false)
}

function onSpoilerKeydown(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return

  const spoiler = event.target?.closest?.('.md-spoiler')
  if (!spoiler || event.target !== spoiler) return

  event.preventDefault()
  setSpoilerRevealed(spoiler, !spoiler.classList.contains('is-revealed'))
}
</script>

<template>
  <component
    :is="tag"
    v-if="html"
    class="markdown-body"
    v-html="html"
    @click="onSpoilerClick"
    @keydown="onSpoilerKeydown"
  />
</template>
