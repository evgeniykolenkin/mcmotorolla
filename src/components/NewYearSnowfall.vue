<script setup>
import { computed } from 'vue'
import { createSnowflakes, SNOWFLAKE_DIMENSIONS } from '../utils/snowfall'

/**
 * Настройки снегопада. Меняйте значения здесь:
 * - `columns` × `flakesPerColumn` — общее количество снежинок;
 * - `fallDuration` — скорость падения (секунды на один пролёт);
 * - `maxDelay` — разброс стартовой задержки (снежинки распределены по экрану сразу);
 * - `drift`, `rotation`, `opacity`, `scale` — хаотичность движения и размера;
 * - `sizes` и `sizeWeights` — какие SVG использовать и как часто.
 */
const SNOWFALL_CONFIG = {
  columns: 12,
  flakesPerColumn: 4,
  fallDuration: { min: 9, max: 18 },
  maxDelay: 18,
  drift: { min: 32, max: 96 },
  opacity: { min: 0.35, max: 0.8 },
  scale: { min: 0.8, max: 1.35 },
  rotation: { min: 120, max: 360 },
  sizes: ['xs', 's', 'm', 'l'],
  sizeWeights: { xs: 4, s: 3, m: 2, l: 1 }
}

const props = defineProps({
  /** Переопределение настроек снегопада поверх `SNOWFALL_CONFIG`. */
  config: { type: Object, default: () => ({}) }
})

const flakes = computed(() => createSnowflakes({ ...SNOWFALL_CONFIG, ...props.config }))

function getFlakeStyle(flake) {
  const { width, height } = SNOWFLAKE_DIMENSIONS[flake.size]

  return {
    '--snowflake-left': `${flake.left}%`,
    '--snowflake-width': `${width}px`,
    '--snowflake-height': `${height}px`,
    '--snowflake-duration': `${flake.duration}s`,
    '--snowflake-delay': `${flake.delay}s`,
    '--snowflake-drift': `${flake.drift}px`,
    '--snowflake-rotation': `${flake.rotation}deg`,
    '--snowflake-half-rotation': `${flake.rotation / 2}deg`,
    '--snowflake-opacity': String(flake.opacity),
    '--snowflake-scale': String(flake.scale),
    '--snowflake-mask': `url('/images/newyear/snowflake-${flake.size}.svg')`
  }
}
</script>

<template>
  <div
    class="new-year-snowfall"
    aria-hidden="true"
  >
    <span
      v-for="(flake, index) in flakes"
      :key="index"
      class="new-year-snowfall__flake"
      :data-size="flake.size"
      :style="getFlakeStyle(flake)"
    />
  </div>
</template>

<style scoped>
/* Слой выше шапки (50) и липкой панели каталога (40), но ниже поповеров,
   диалогов и тостов PrimeVue (от 1000): снег не перекрывает окна. */
.new-year-snowfall {
  position: fixed;
  inset: 0;
  z-index: 80;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
}

.new-year-snowfall__flake {
  position: absolute;
  top: 0;
  left: var(--snowflake-left);
  width: var(--snowflake-width);
  height: var(--snowflake-height);
  opacity: var(--snowflake-opacity);
  background-color: var(--app-snow);
  mask-image: var(--snowflake-mask);
  mask-repeat: no-repeat;
  mask-position: center;
  mask-size: contain;
  -webkit-mask-image: var(--snowflake-mask);
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  -webkit-mask-size: contain;
  animation: new-year-snow-fall var(--snowflake-duration) linear infinite;
  animation-delay: var(--snowflake-delay);
  will-change: transform;
}

@keyframes new-year-snow-fall {
  0% {
    transform: translate3d(0, -12vh, 0) rotate(0deg) scale(var(--snowflake-scale));
  }

  50% {
    transform: translate3d(var(--snowflake-drift), 50vh, 0) rotate(var(--snowflake-half-rotation))
      scale(var(--snowflake-scale));
  }

  100% {
    transform: translate3d(0, 112vh, 0) rotate(var(--snowflake-rotation))
      scale(var(--snowflake-scale));
  }
}

@media (prefers-reduced-motion: reduce) {
  .new-year-snowfall {
    display: none;
  }
}
</style>
