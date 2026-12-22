/**
 * Снежинки для слоя снегопада: генератор и размеры исходных SVG.
 *
 * Настройки (сколько снежинок, скорость, дрейф) живут в `SNOWFALL_CONFIG`
 * в начале `NewYearSnowfall.vue`, здесь — только расчёт по этим настройкам.
 */

/** Исходные размеры SVG из `public/images/newyear/snowflake-*.svg`. */
export const SNOWFLAKE_DIMENSIONS = {
  xs: { width: 4, height: 4 },
  s: { width: 7, height: 8 },
  m: { width: 13, height: 15 },
  l: { width: 19, height: 21 }
}

function randomInRange({ min, max }, random) {
  return min + (max - min) * random()
}

function pickSnowflakeSize(config, random) {
  const totalWeight = config.sizes.reduce(
    (sum, size) => sum + Math.max(0, config.sizeWeights[size] ?? 0),
    0
  )

  if (totalWeight <= 0) {
    return config.sizes[0] ?? 'xs'
  }

  let cursor = random() * totalWeight

  for (const size of config.sizes) {
    const weight = Math.max(0, config.sizeWeights[size] ?? 0)

    if (cursor < weight) {
      return size
    }

    cursor -= weight
  }

  return config.sizes[config.sizes.length - 1] ?? 'xs'
}

/**
 * Генерирует снежинки для слоя снегопада.
 *
 * `random` можно подменить, чтобы получить предсказуемый результат.
 *
 * @param {object} config — настройки вида `SNOWFALL_CONFIG` из компонента
 * @param {() => number} [random]
 * @returns {Array<object>} снежинки с готовыми параметрами анимации
 */
export function createSnowflakes(config, random = Math.random) {
  const columns = Math.max(0, Math.floor(config.columns))
  const flakesPerColumn = Math.max(0, Math.floor(config.flakesPerColumn))
  const total = columns * flakesPerColumn

  if (total === 0) {
    return []
  }

  const flakes = []

  for (let index = 0; index < total; index += 1) {
    const column = index % columns
    const left = ((column + random()) / columns) * 100
    const drift = randomInRange(config.drift, random) * (random() < 0.5 ? -1 : 1)
    const rotation = randomInRange(config.rotation, random) * (random() < 0.5 ? -1 : 1)

    flakes.push({
      size: pickSnowflakeSize(config, random),
      left: Math.min(100, Math.max(0, left)),
      duration: randomInRange(config.fallDuration, random),
      delay: -random() * Math.max(0, config.maxDelay),
      drift,
      opacity: randomInRange(config.opacity, random),
      scale: randomInRange(config.scale, random),
      rotation
    })
  }

  return flakes
}
