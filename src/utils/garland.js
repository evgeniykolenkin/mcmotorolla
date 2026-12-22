/**
 * Гирлянда: провод-волна и лампочки под фактическую ширину слоя.
 *
 * Настройки живут в `GARLAND_CONFIG` в начале `NewYearGarland.vue`, здесь —
 * только расчёт по ним. Генератор случайных чисел детерминированный: при
 * ресайзе окна рисунок гирлянды не меняется.
 */

function randomInRange({ min, max }, random) {
  return min + (max - min) * random()
}

/**
 * Детерминированный генератор случайных чисел (mulberry32).
 * Нужен, чтобы при ресайзе окна лампочки не меняли цвета и характер мерцания.
 */
export function createSeededRandom(seed) {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6d2b79f5) >>> 0

    let value = state

    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function pickGarlandColor(config, random) {
  const totalWeight = config.colors.reduce(
    (sum, color) => sum + Math.max(0, config.colorWeights[color] ?? 0),
    0
  )

  if (totalWeight <= 0) {
    return config.colors[0] ?? 'amber'
  }

  let cursor = random() * totalWeight

  for (const color of config.colors) {
    const weight = Math.max(0, config.colorWeights[color] ?? 0)

    if (cursor < weight) {
      return color
    }

    cursor -= weight
  }

  return config.colors[config.colors.length - 1] ?? 'amber'
}

/**
 * Раскладывает цвета по весам без случайных скоплений.
 *
 * На каждом шаге «долг» каждого цвета увеличивается на его вес; лампочку
 * получает цвет с наибольшим долгом, после чего его долг уменьшается на общий вес.
 * Такой алгоритм сохраняет пропорции `colorWeights` и не меняет начало
 * последовательности при изменении количества лампочек.
 */
export function createBalancedColorSequence(count, config) {
  const safeCount = Math.max(0, Math.floor(count))

  if (safeCount === 0) {
    return []
  }

  const colors = config.colors.length > 0 ? config.colors : ['amber']
  const fallbackColor = colors[0] ?? 'amber'
  const weights = colors.map((color) => Math.max(0, config.colorWeights[color] ?? 0))
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)

  if (totalWeight <= 0) {
    return Array.from({ length: safeCount }, () => fallbackColor)
  }

  const scores = colors.map(() => 0)
  const sequence = []

  for (let index = 0; index < safeCount; index += 1) {
    let bestIndex = 0

    for (let colorIndex = 0; colorIndex < colors.length; colorIndex += 1) {
      const score = (scores[colorIndex] ?? 0) + (weights[colorIndex] ?? 0)

      scores[colorIndex] = score

      if (score > (scores[bestIndex] ?? 0)) {
        bestIndex = colorIndex
      }
    }

    scores[bestIndex] = (scores[bestIndex] ?? 0) - totalWeight
    sequence.push(colors[bestIndex] ?? fallbackColor)
  }

  return sequence
}

function getSwagStep(width, config) {
  const safeWidth = Math.max(1, width)
  const swagLength = Math.max(1, config.swagLength)
  const swagCount = Math.max(1, Math.round(safeWidth / swagLength))

  return safeWidth / swagCount
}

/** Высота провода в точке x — общая формула для провода и лампочек. */
function getGarlandWireY(x, width, config) {
  const step = getSwagStep(width, config)
  const phase = (((x % step) + step) % step) / step

  return config.wireTop + config.wireSag * 4 * phase * (1 - phase)
}

/** SVG-путь провода с плавными провисаниями. */
export function createGarlandWirePath(width, config) {
  const safeWidth = Math.max(1, width)
  const step = getSwagStep(safeWidth, config)
  const swagCount = Math.round(safeWidth / step)
  const controlY = config.wireTop + config.wireSag * 2

  let path = `M 0 ${config.wireTop}`

  for (let index = 0; index < swagCount; index += 1) {
    const startX = index * step
    const endX = startX + step
    const controlX = (startX + endX) / 2

    path += ` Q ${controlX} ${controlY} ${endX} ${config.wireTop}`
  }

  return path
}

/**
 * Генерирует лампочки гирлянды под фактическую ширину слоя.
 *
 * `random` можно подменить; по умолчанию используется детерминированный
 * генератор с `config.seed`.
 */
export function createGarlandBulbs(
  width,
  config,
  random = createSeededRandom(config.seed)
) {
  const safeWidth = Math.max(0, width)

  if (safeWidth === 0) {
    return []
  }

  const minBulbs = Math.max(0, Math.floor(config.minBulbs))
  const maxBulbs = Math.max(minBulbs, Math.floor(config.maxBulbs))
  const spacing = Math.max(1, config.bulbSpacing)
  const count = Math.min(maxBulbs, Math.max(minBulbs, Math.ceil(safeWidth / spacing)))

  if (count === 0) {
    return []
  }

  const margin = Math.min(Math.max(0, config.margin), safeWidth / 2)
  const usableWidth = Math.max(0, safeWidth - margin * 2)
  const step = count > 1 ? usableWidth / (count - 1) : 0
  const jitterRange = Math.min(step * 0.28, spacing * 0.22)
  const balancedColors =
    config.colorMode === 'balanced' ? createBalancedColorSequence(count, config) : null
  const bulbs = []

  for (let index = 0; index < count; index += 1) {
    const baseLeft = count > 1 ? margin + index * step : safeWidth / 2
    const jitter = (random() - 0.5) * 2 * jitterRange
    const left = Math.min(safeWidth - margin, Math.max(margin, baseLeft + jitter))

    bulbs.push({
      id: index,
      color: balancedColors ? (balancedColors[index] ?? 'amber') : pickGarlandColor(config, random),
      left,
      top: getGarlandWireY(left, safeWidth, config),
      scale: randomInRange(config.scale, random),
      rotation: randomInRange(config.rotation, random),
      twinkleDuration: randomInRange(config.twinkleDuration, random),
      twinkleDelay: -random() * Math.max(0, config.twinkleDelay)
    })
  }

  return bulbs
}
