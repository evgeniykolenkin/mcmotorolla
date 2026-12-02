<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import { formatRelativeTime } from '../utils/format'
import { countTextLength, truncateText } from '../utils/text'
import { useCommentNotifications } from '../composables/useCommentNotifications'
import { requestCommentFocus } from '../composables/useCommentFocus'

/**
 * Колокольчик новых комментариев.
 *
 * Виден только владельцу и только когда комментарии вообще доступны (то есть
 * при настроенном Supabase). Панель открывается наведением и кликом: мышью
 * удобно «заглянуть», с клавиатуры — кнопка и Esc.
 *
 * Клик по строке просит страницу материала подсветить комментарий и уводит на
 * эту страницу; в подвале — переход к полному списку в панели админа.
 */
const router = useRouter()
const { items, unread, pending, refresh, markSeen } = useCommentNotifications()

const open = ref(false)
const wrap = ref(null)
const trigger = ref(null)

// Панель, открытая наведением, закрывается вместе с уходом курсора; открытая
// (или закреплённая) кликом — ждёт Esc, клика мимо или выбора пункта.
const pinned = ref(false)

let closeTimer = null

const preview = computed(() => items.value.slice(0, 8))
const badge = computed(() => (unread.value > 99 ? '99+' : String(unread.value)))
const triggerLabel = computed(() =>
  unread.value ? `Новые комментарии: ${unread.value}` : 'Новые комментарии'
)

function cancelClose() {
  if (closeTimer) {
    clearTimeout(closeTimer)
    closeTimer = null
  }
}

function openPanel({ hover = false } = {}) {
  cancelClose()
  if (!open.value) {
    open.value = true
    pinned.value = !hover
    refresh()
  }
}

function scheduleClose() {
  cancelClose()
  if (pinned.value) return

  // Небольшая задержка: курсор должен успеть доехать от кнопки до панели.
  closeTimer = setTimeout(() => {
    open.value = false
    closeTimer = null
  }, 180)
}

function toggle() {
  if (!open.value) {
    openPanel()
    return
  }

  // Панель всплыла от наведения — клик её закрепляет, а не закрывает.
  if (!pinned.value) {
    pinned.value = true
    return
  }

  close()
}

function close({ focusTrigger = false } = {}) {
  open.value = false
  pinned.value = false
  if (focusTrigger) trigger.value?.$el?.focus()
}

function snippet(text) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return countTextLength(value) > 96 ? `${truncateText(value, 94).trimEnd()}…` : value
}

async function openItem(item) {
  markSeen(item)
  close()
  requestCommentFocus(item.id)

  try {
    await router.push({
      name: item.targetType === 'movie' ? 'movie' : 'game',
      params: { slug: item.targetSlug },
      hash: `#comment-${item.id}`
    })
  } catch {
    /* переход отменён — ничего страшного, подсветка просто не понадобится */
  }
}

async function goToAllComments() {
  close()

  try {
    await router.push({ name: 'admin', query: { tab: 'comments' } })
  } catch {
    /* переход отменён — панель просто останется закрытой */
  }
}

function onDocumentPointerDown(event) {
  if (!open.value) return
  if (!wrap.value?.contains(event.target)) close()
}

function onDocumentKeydown(event) {
  if (event.key === 'Escape' && open.value) close({ focusTrigger: true })
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  cancelClose()
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <div
    ref="wrap"
    class="bell"
    @mouseenter="openPanel({ hover: true })"
    @mouseleave="scheduleClose"
  >
    <Button
      ref="trigger"
      icon="pi pi-bell"
      text
      rounded
      severity="secondary"
      class="bell__trigger"
      :aria-label="triggerLabel"
      aria-haspopup="dialog"
      :aria-expanded="open"
      aria-controls="comment-bell-panel"
      @click="toggle"
    />
    <span v-if="unread" class="bell__badge" aria-hidden="true">{{ badge }}</span>

    <Transition name="bell">
      <div
        v-if="open"
        id="comment-bell-panel"
        class="bell__panel"
        role="dialog"
        aria-label="Новые комментарии"
      >
        <header class="bell__head">
          <span class="bell__title">Новые комментарии</span>
          <span v-if="unread" class="bell__count">{{ unread }}</span>
        </header>

        <ul v-if="preview.length" class="bell__list">
          <li v-for="item in preview" :key="item.id">
            <button type="button" class="bell__item" @click="openItem(item)">
              <i
                class="pi bell__icon"
                :class="item.targetType === 'movie' ? 'pi-video' : 'pi-desktop'"
                aria-hidden="true"
              />
              <span class="bell__body">
                <span class="bell__target">{{ item.targetTitle || 'Материал' }}</span>
                <span class="bell__text">{{ snippet(item.body) }}</span>
                <span class="bell__meta">
                  <span class="bell__author">{{ item.authorName || 'Аноним' }}</span>
                  <span v-if="item.parentId" class="bell__reply">ответ</span>
                  <span class="bell__time">{{ formatRelativeTime(item.createdAt) }}</span>
                </span>
              </span>
            </button>
          </li>
        </ul>

        <p v-else class="bell__empty">
          {{ pending ? 'Проверяю новые комментарии…' : 'Новых комментариев нет' }}
        </p>

        <footer class="bell__foot">
          <Button
            label="Все комментарии"
            icon="pi pi-comments"
            text
            size="small"
            severity="secondary"
            @click="goToAllComments"
          />
          <span class="bell__hint">Проверка раз в 2 минуты</span>
        </footer>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.bell {
  position: relative;
  display: inline-flex;
  align-items: center;
  /* Не растягиваться, если родитель — flex со stretch: панель считается от кнопки */
  align-self: center;
}

.bell__badge {
  position: absolute;
  top: 1px;
  right: 1px;
  min-width: 17px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--app-accent);
  color: #fff;
  font-size: 0.64rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 17px;
  text-align: center;
  box-shadow: 0 0 0 2px var(--app-bg);
  pointer-events: none;
}

.bell__panel {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(360px, 84vw);
  max-height: min(70vh, 460px);
  border: 1px solid var(--app-border);
  border-radius: 16px;
  background: var(--app-surface);
  box-shadow: 0 24px 48px -24px rgba(10, 4, 30, 0.55);
  overflow: hidden;
}

.bell__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--app-border);
}

.bell__title {
  font-size: 0.86rem;
  font-weight: 700;
}

.bell__count {
  padding: 0 7px;
  border-radius: 999px;
  background: var(--app-accent-soft);
  color: var(--app-accent);
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.7;
}

.bell__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 6px;
  min-height: 0;
  overflow-y: auto;
  list-style: none;
}

.bell__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 9px 8px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}

.bell__item:hover,
.bell__item:focus-visible {
  background: var(--app-accent-soft);
}

.bell__icon {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  border-radius: 9px;
  background: var(--app-surface-2);
  color: var(--app-accent);
  font-size: 0.74rem;
  line-height: 26px;
  text-align: center;
}

.bell__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bell__target {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.bell__text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--app-text-muted);
  font-size: 0.8rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.bell__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  color: var(--app-text-muted);
  font-size: 0.7rem;
  flex-wrap: wrap;
}

.bell__reply {
  padding: 0 6px;
  border: 1px solid var(--app-border);
  border-radius: 999px;
  font-size: 0.62rem;
  line-height: 1.5;
}

.bell__empty {
  padding: 20px 14px;
  color: var(--app-text-muted);
  font-size: 0.84rem;
  text-align: center;
}

.bell__foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 8px;
  padding: 6px 8px 8px;
  border-top: 1px solid var(--app-border);
}

.bell__hint {
  margin-left: auto;
  color: var(--app-text-muted);
  font-size: 0.72rem;
}

.bell-enter-active,
.bell-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}

.bell-enter-from,
.bell-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 820px) {
  .bell__panel {
    position: fixed;
    top: calc(var(--app-header-height) + 8px);
    right: 12px;
    left: 12px;
    width: auto;
  }
}

@media (max-width: 380px) {
  .bell__hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bell-enter-active,
  .bell-leave-active {
    transition: none;
  }
}
</style>
