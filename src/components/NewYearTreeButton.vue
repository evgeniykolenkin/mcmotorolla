<script setup>
import { computed } from 'vue'
import { useNewYearMood } from '../composables/useNewYearMood'

/**
 * Кнопка «Новогоднее настроение»: контур ёлочки с гирляндой из точек.
 *
 * Неактивна — приглушённый контур без огоньков, активна — зелёный контур и
 * цветные точки, которые мерцают (при `prefers-reduced-motion` — без мерцания).
 * Показывается только в новогодний сезон (15 декабря — 15 января), состояние
 * общее с остальными виджетами через `useNewYearMood`.
 *
 * Два вида: без `label` — круглая иконка для шапки, с `label` — строка во всю
 * ширину, как ссылки мобильного меню (ёлочка + подпись).
 */
defineProps({
  /** Подпись рядом с ёлочкой: с ней кнопка становится строкой бургер-меню. */
  label: { type: String, default: '' }
})

const { isNewYearMoodEnabled, toggleNewYearMood } = useNewYearMood()

const ariaLabel = computed(() =>
  isNewYearMoodEnabled.value
    ? 'Выключить новогоднее настроение'
    : 'Включить новогоднее настроение'
)
</script>

<template>
  <button
    type="button"
    class="ny-tree"
    :class="{ 'ny-tree--active': isNewYearMoodEnabled, 'ny-tree--row': label }"
    :aria-pressed="isNewYearMoodEnabled"
    :aria-label="label ? undefined : ariaLabel"
    @click="toggleNewYearMood"
  >
    <svg
      class="ny-tree__icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        class="ny-tree__outline"
        d="M12 2.6L15.6 8.4H13.7L17.6 13.6H15.3L19.4 18.6H12.9V21.6H11.1V18.6H4.6L8.7 13.6H6.4L10.3 8.4H8.4Z"
      />
      <circle
        class="ny-tree__dot ny-tree__dot--amber"
        cx="12"
        cy="6.8"
        r="1"
        style="--ny-dot-delay: 0s"
      />
      <circle
        class="ny-tree__dot ny-tree__dot--red"
        cx="9.8"
        cy="11.8"
        r="1"
        style="--ny-dot-delay: -0.7s"
      />
      <circle
        class="ny-tree__dot ny-tree__dot--cyan"
        cx="14.2"
        cy="12"
        r="1"
        style="--ny-dot-delay: -1.4s"
      />
      <circle
        class="ny-tree__dot ny-tree__dot--red"
        cx="11"
        cy="16.2"
        r="1"
        style="--ny-dot-delay: -2.1s"
      />
      <circle
        class="ny-tree__dot ny-tree__dot--cyan"
        cx="13.7"
        cy="16.4"
        r="1"
        style="--ny-dot-delay: -0.35s"
      />
    </svg>
    <span v-if="label" class="ny-tree__label">{{ label }}</span>
  </button>
</template>

<style scoped>
.ny-tree {
  --ny-tree-green: #2fbf71;
  --ny-tree-amber: #faaf20;
  --ny-tree-red: #fa352d;
  --ny-tree-cyan: #05acbc;

  display: inline-grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--app-text-muted);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.ny-tree:hover {
  background: var(--app-accent-soft);
  color: var(--app-text);
}

.ny-tree:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 2px;
}

.ny-tree--active {
  color: var(--app-text);
}

/* Строка бургер-меню: геометрия как у ссылок .mobile-nav__link в AppHeader */
.ny-tree--row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  width: 100%;
  height: auto;
  padding: 11px 12px;
  border-radius: 14px;
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.2;
  text-align: left;
}

/* Включённое настроение подсвечено так же, как активный раздел меню */
.ny-tree--row.ny-tree--active {
  background: var(--app-accent-soft);
}

.ny-tree--row .ny-tree__icon {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
}

.ny-tree__label {
  min-width: 0;
}

.ny-tree__icon {
  width: 1.5rem;
  height: 1.5rem;
  overflow: visible;
}

.ny-tree__outline {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: stroke 0.2s ease;
}

.ny-tree--active .ny-tree__outline {
  stroke: var(--ny-tree-green);
}

/* Точки-огоньки видны только во включённом настроении */
.ny-tree__dot {
  opacity: 0;
  transition: opacity 0.2s ease;
}

.ny-tree__dot--amber {
  fill: var(--ny-tree-amber);
}

.ny-tree__dot--red {
  fill: var(--ny-tree-red);
}

.ny-tree__dot--cyan {
  fill: var(--ny-tree-cyan);
}

.ny-tree--active .ny-tree__dot {
  opacity: 1;
  animation: ny-tree-twinkle 2.6s ease-in-out infinite;
  animation-delay: var(--ny-dot-delay, 0s);
}

@keyframes ny-tree-twinkle {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ny-tree,
  .ny-tree__outline,
  .ny-tree__dot {
    transition: none;
  }

  .ny-tree--active .ny-tree__dot {
    animation: none;
  }
}
</style>
