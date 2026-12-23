<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { CORD_MAX_SWAY, createCordSpring } from '../utils/cordSpring'
import { createGarlandBulbs, createGarlandWirePath } from '../utils/garland'
import { playSwitchClick, preloadSwitchSound } from '../utils/switchSound'

/**
 * Настройки гирлянды. Размеры — в px, углы — в градусах, время — в секундах.
 *
 * Количество и расположение лампочек:
 * - `bulbSpacing` — желаемый шаг между лампочками. Чем меньше значение, тем гуще
 *   гирлянда. Количество считается как ceil(ширина / bulbSpacing) и затем
 *   ограничивается значениями `minBulbs` и `maxBulbs`.
 * - `minBulbs` / `maxBulbs` — минимум и максимум лампочек на узких и широких экранах.
 * - `margin` — отступ от левого и правого края, чтобы крайние лампочки не обрезались.
 *   Справа этот же отступ оставляет место шнурку-выключателю.
 *
 * Провод:
 * - `wireTop` — базовая высота провода от верха полосы: `0` — у самого верха.
 * - `wireSag` — глубина провисания между креплениями: `0` — прямой провод.
 * - `swagLength` — желаемая длина одной волны провисания. Реальная длина зависит
 *   от ширины: ширина делится на round(ширина / swagLength) волн.
 *   `wireTop + wireSag` лучше держать в пределах 10–12 px: высота полосы — 17 px.
 *
 * Вид лампочек и мерцание (анимируется яркость самой лампочки, без внешнего ореола):
 * - `scale` — диапазон размера лампочек: `1` — обычный размер.
 * - `rotation` — диапазон статического наклона лампочек в градусах.
 * - `twinkleDuration` — диапазон длительности одного цикла изменения яркости лампочки.
 * - `twinkleDelay` — максимальный разброс фаз старта мерцания: чем больше,
 *   тем сильнее лампочки мигают не синхронно.
 *
 * Реакция на курсор:
 * - `swayRadius` — радиус вокруг курсора, в пределах которого лампочки наклоняются.
 * - `swayAngle` — максимальный угол наклона от курсора. Для аккуратного эффекта
 *   подойдёт 6–12 градусов; большие значения дают сильный наклон.
 *
 * Цвета:
 * - `colors` — палитра. Сейчас стили поддерживают `amber`, `red`, `cyan`; для нового
 *   цвета нужно добавить стили `[data-color='...']` и вес в `colorWeights`.
 * - `colorWeights` — веса цветов, а не количество лампочек: например, `4:2:3`
 *   означает примерно 44% amber, 22% red и 33% cyan. Вес `0` отключает цвет.
 *   Если все веса равны нулю, используется первый цвет из `colors`.
 * - `colorMode` — `'balanced'` раскладывает цвета по весам равномерно, без длинных
 *   серий; `'random'` выбирает цвет случайно по весам (возможны скопления).
 * - `seed` — зерно генератора случайных параметров: при одинаковом seed и ширине
 *   получается одинаковый рисунок.
 *
 * Шнурок-выключатель (висит справа, отдельно от последней лампочки):
 * - `cordRight` — отступ шнурка от правого края гирлянды;
 * - `cordLength` — видимая длина ниточки в покое;
 * - `cordBallSize` — диаметр круглого шарика на конце (цвет — `--app-accent`);
 * - `cordPullThreshold` — на сколько нужно оттянуть, чтобы сработал выключатель
 *   (более короткая протяжка возвращает шнурок без переключения);
 * - `cordSound` — щелчок выключателя (`utils/switchSound.js`, запись
 *   `public/sounds/switch-click.mp3`).
 *
 * Шнурок тянут как настоящий: шарик идёт за пальцем в любую сторону, но не
 * дальше половины высоты hero-секции (на страницах без неё — не дальше 30 %
 * высоты окна) и не за края экрана. Влево ниточка
 * наклоняется почти до горизонтали, вправо шарик упирается в край экрана —
 * шнурок и так висит вплотную к нему. Отпущенный шнурок возвращает пружина
 * (`utils/cordSpring.js`): она втягивает его к положению покоя, выше шарик не
 * улетает — там он отскакивает вниз всегда с одной и той же силой и ещё пару
 * раз подпрыгивает, а ниточка «пошатывается» маятником.
 */
const GARLAND_CONFIG = {
  bulbSpacing: 40,
  minBulbs: 8,
  maxBulbs: 48,
  margin: 26,
  wireTop: 1.5,
  wireSag: 4,
  swagLength: 140,
  scale: { min: 0.86, max: 1.14 },
  rotation: { min: -4, max: 4 },
  twinkleDuration: { min: 3.4, max: 7.8 },
  twinkleDelay: 8,
  swayRadius: 50,
  swayAngle: 45,
  colors: ['amber', 'red', 'cyan'],
  colorWeights: { amber: 4, red: 2, cyan: 3 },
  colorMode: 'balanced',
  seed: 2026,
  cordRight: 10,
  cordLength: 36,
  cordBallSize: 14,
  cordPullThreshold: 14,
  cordSound: true
}

const FALLBACK_WIDTH = 1200
const BULB_CENTER_OFFSET = 8
const WIRE_VIEWBOX_HEIGHT = 17
const DEG_TO_RAD = Math.PI / 180
// Смещение указателя меньше этого — это клик/тап, а не протяжка шнурка
const CORD_CLICK_MAX_PULL = 4
// Скорости «толчка» для клика и клавиатуры: шарик приседает примерно на 6 px
// и слегка качается в сторону (стороны чередуются)
const CORD_CLICK_SPEED = 170
const CORD_CLICK_SWAY_SPEED = 80
// Боковой толчок при отпускании: даже если тянули строго вниз, шнурок
// возвращается с лёгким «пошатыванием»
const CORD_RELEASE_SWAY_SPEED = 85
// Пределы скоростей жеста: защита от рывка синтетического pointermove
const CORD_MAX_PULL_SPEED = 4000
const CORD_MAX_SWAY_SPEED = 1200
// Длинный шнурок не должен «выстреливать» шариком через пол-экрана: угловая
// скорость ограничена ещё и линейной скоростью шарика вбок
const CORD_MAX_LATERAL_SPEED = 2500
// Запас до края экрана: впритык к границе шарик не прижимаем
const CORD_EDGE_GAP = 1
// Длину ниточки ограничивает половина высоты hero-секции: шарик утягивается
// примерно до её середины, а не до низа окна. Hero-секция есть только на
// страницах каталога, поэтому на остальных (детальная, админка, 404) и для
// очень высокого hero в низком окне предел — 30 % высоты окна: шнурок короткий
// везде, а не только на главной
const CORD_HERO_SELECTOR = '.hero'
const CORD_HERO_LENGTH_SHARE = 0.5
const CORD_VIEWPORT_LENGTH_SHARE = 0.3
// Пауза перед отпусканием, после которой скорость жеста уже не учитываем
const CORD_GESTURE_IDLE_MS = 100

const props = defineProps({
  /** Переопределение настроек гирлянды поверх `GARLAND_CONFIG`. */
  config: { type: Object, default: () => ({}) },
  /** Горит ли гирлянда: шнурок гасит только лампочки, провод и шнурок остаются. */
  lit: { type: Boolean, default: true }
})

const emit = defineEmits(['toggle'])

const config = computed(() => ({ ...GARLAND_CONFIG, ...props.config }))
const isLit = computed(() => props.lit)
const cordLabel = computed(() => (isLit.value ? 'Выключить гирлянду' : 'Включить гирлянду'))
const cordPull = ref(0)
const cordSway = ref(0)
const cordSpring = createCordSpring({
  restLength: config.value.cordLength,
  getBounds: (pull, sway) => cordBounds(pull, sway),
  onChange: (pull, sway) => {
    cordPull.value = pull
    cordSway.value = sway
  }
})

let cordPointerId = null
let cordStartX = 0
let cordStartY = 0
let cordGrabX = 0
let cordGrabY = 0
let cordPullSpeed = 0
let cordSwaySpeed = 0
let cordMoveTime = 0

const root = ref(null)
const cord = ref(null)
const width = ref(0)
const effectiveWidth = computed(() => (width.value > 0 ? width.value : FALLBACK_WIDTH))
const bulbs = computed(() => createGarlandBulbs(effectiveWidth.value, config.value))
const wirePath = computed(() => createGarlandWirePath(effectiveWidth.value, config.value))

const swayById = reactive({})
const activeSwayIds = new Set()

let rootRect = { left: 0, top: 0, right: 0 }
let cordGeometryCache = null
let pointerPosition = null
let isPointerFrameScheduled = false
let resizeObserver = null

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

// Ширину полосы отслеживаем ResizeObserver вместо useElementSize из @vueuse/core:
// лишняя зависимость ради одного числа не нужна.
function measureWidth() {
  width.value = root.value ? root.value.getBoundingClientRect().width : 0
}

function updateRootRect() {
  if (!root.value) {
    return
  }

  const rect = root.value.getBoundingClientRect()

  rootRect = { left: rect.left, top: rect.top, right: rect.right }
  // Полоса сдвинулась или изменила ширину — пределы шнурка пересчитаются
  cordGeometryCache = null
}

function resetSway() {
  pointerPosition = null

  for (const id of activeSwayIds) {
    if (swayById[id] !== 0) {
      swayById[id] = 0
    }
  }

  activeSwayIds.clear()
}

function applyPointer(clientX, clientY) {
  if (prefersReducedMotion()) {
    resetSway()
    return
  }

  const currentConfig = config.value
  const pointerX = clientX - rootRect.left
  const pointerY = clientY - rootRect.top
  const nextActiveIds = new Set()

  for (const bulb of bulbs.value) {
    const dx = pointerX - bulb.left
    const dy = pointerY - (bulb.top + BULB_CENTER_OFFSET)
    const distance = Math.hypot(dx, dy)
    let sway = 0

    if (distance < currentConfig.swayRadius) {
      const proximity = 1 - distance / currentConfig.swayRadius
      const direction = Math.abs(dx) < 0.5 ? (bulb.id % 2 === 0 ? 1 : -1) : Math.sign(dx)
      const horizontalBias = Math.max(0.35, Math.min(1, Math.abs(dx) / currentConfig.swayRadius))

      sway = Number((proximity * horizontalBias * direction * currentConfig.swayAngle).toFixed(2))
    }

    if (sway !== 0) {
      nextActiveIds.add(bulb.id)
    }

    if ((swayById[bulb.id] ?? 0) !== sway) {
      swayById[bulb.id] = sway
    }
  }

  for (const id of activeSwayIds) {
    if (!nextActiveIds.has(id) && swayById[id] !== 0) {
      swayById[id] = 0
    }
  }

  activeSwayIds.clear()

  for (const id of nextActiveIds) {
    activeSwayIds.add(id)
  }
}

function schedulePointer(clientX, clientY) {
  pointerPosition = { x: clientX, y: clientY }

  if (isPointerFrameScheduled) {
    return
  }

  isPointerFrameScheduled = true

  requestAnimationFrame(() => {
    isPointerFrameScheduled = false

    if (pointerPosition) {
      applyPointer(pointerPosition.x, pointerPosition.y)
    }
  })
}

function isPointerNearGarland(clientY) {
  const radius = config.value.swayRadius

  return clientY >= rootRect.top - radius && clientY <= rootRect.top + WIRE_VIEWBOX_HEIGHT + radius
}

function handlePointerMove(event) {
  if (event.pointerType === 'touch') {
    return
  }

  if (!isPointerNearGarland(event.clientY)) {
    if (activeSwayIds.size > 0) {
      resetSway()
    }

    return
  }

  schedulePointer(event.clientX, event.clientY)
}

function handlePointerDown(event) {
  if (!isPointerNearGarland(event.clientY)) {
    return
  }

  schedulePointer(event.clientX, event.clientY)
}

function handlePointerUp(event) {
  // Страховка: если pointerup пришёл мимо кнопки шнурка (захват указателя не
  // сработал или потерялся), всё равно закрываем жест как обычное отпускание —
  // иначе шнурок залипнет. Обычно сюда не попадаем: кнопка обрабатывает
  // pointerup раньше и сама закрывает жест.
  if (cordPointerId !== null && event.pointerId === cordPointerId) {
    handleCordPointerUp(event)
  }

  if (event.pointerType === 'touch') {
    resetSway()
  }
}

function handlePointerOut(event) {
  if (!event.relatedTarget) {
    resetSway()
  }
}

function getBulbStyle(bulb) {
  return {
    '--garland-bulb-left': `${bulb.left}px`,
    '--garland-bulb-top': `${bulb.top}px`,
    '--garland-bulb-scale': String(bulb.scale),
    '--garland-bulb-rotation': `${bulb.rotation}deg`,
    '--garland-bulb-twinkle-duration': `${bulb.twinkleDuration}s`,
    '--garland-bulb-twinkle-delay': `${bulb.twinkleDelay}s`,
    '--garland-bulb-sway': `${swayById[bulb.id] ?? 0}deg`
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

// Точка крепления ниточки и запас места вокруг неё — в координатах окна, как
// у событий указателя. Ниточка не длиннее половины hero-секции, а за края окна
// шарик не выходит: влево места сколько угодно, вправо — считанные пиксели,
// потому что шнурок висит вплотную к правому краю. Геометрия меняется только
// вместе с размерами полосы, окна и hero-секции, поэтому считается один раз до
// ресайза (и пересчитывается в начале жеста): пружина спрашивает пределы на
// каждом подшаге.
function cordGeometry() {
  if (cordGeometryCache) {
    return cordGeometryCache
  }

  const viewportWidth = document.documentElement.clientWidth || window.innerWidth
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight
  const ballRadius = config.value.cordBallSize / 2 + CORD_EDGE_GAP
  const attachX = rootRect.right - config.value.cordRight
  // Высота hero-секции ищется в документе: сам шнурок живёт в шапке и о
  // разделах страницы ничего не знает
  const hero = document.querySelector(CORD_HERO_SELECTOR)
  const heroHeight = hero ? hero.getBoundingClientRect().height : 0
  // Пределы длины ниточки: половина hero-секции (если она есть) и не больше
  // 30 % высоты окна — на страницах без hero работает только второй предел
  const maxLength = Math.min(
    viewportHeight * CORD_VIEWPORT_LENGTH_SHARE,
    heroHeight > 0 ? heroHeight * CORD_HERO_LENGTH_SHARE : Infinity
  )

  cordGeometryCache = {
    attachX,
    attachY: rootRect.top,
    viewportWidth,
    viewportHeight,
    maxLength,
    bottomRoom: Math.max(0, viewportHeight - ballRadius - rootRect.top),
    roomLeft: Math.max(0, attachX - ballRadius - rootRect.left),
    roomRight: Math.max(0, rootRect.right - ballRadius - attachX),
    // Наклон ограничивает не шарик, а вся кнопка шнурка: она шире шарика и
    // поворачивается вокруг верхней кромки, поэтому её нижний угол уходит вбок
    // дальше шарика. Ширину берём у самой кнопки — CSS и расчёт не разъедутся
    cordHalfWidth: cord.value?.offsetWidth ? cord.value.offsetWidth / 2 : ballRadius,
    // Сколько места от точки крепления до краёв полосы — тот же запас, только
    // без вычета радиуса шарика: его тратит крен кнопки
    boxRoomLeft: attachX - rootRect.left,
    boxRoomRight: rootRect.right - attachX
  }

  return cordGeometryCache
}

// Наибольший радиус шнурка в направлении наклона: шарик упирается либо в
// предел длины ниточки, либо в низ или боковой край экрана. Наклон в градусах,
// положительный — влево.
function cordMaxRadius(sway) {
  const geometry = cordGeometry()
  const angle = sway * DEG_TO_RAD
  const side = Math.sin(angle)
  let radius = Math.min(
    geometry.maxLength,
    geometry.bottomRoom / Math.max(Math.cos(angle), 0.2)
  )

  if (side > 0) {
    radius = Math.min(radius, geometry.roomLeft / side)
  } else if (side < 0) {
    radius = Math.min(radius, geometry.roomRight / -side)
  }

  return radius
}

// Пределы шнурка при текущих оттяжке и наклоне: шарик и кнопка вокруг него
// остаются на экране, а ниточка не заваливается дальше CORD_MAX_SWAY.
// Положительный наклон уводит шарик влево — так же, как CSS-поворот в
// `--cord-sway`.
function cordBounds(pull, sway) {
  const geometry = cordGeometry()
  const { cordLength, cordBallSize } = config.value
  const radius = Math.max(cordLength + pull, 1)
  const sideLimit = (room) =>
    Math.min(CORD_MAX_SWAY, Math.asin(clamp(room / radius, 0, 1)) / DEG_TO_RAD)
  // Кнопка шнурка (хит-зона вокруг ниточки и шарика) — прямоугольник
  // cordHalfWidth × height: поворачиваясь вокруг верхней кромки, её нижний угол
  // уходит вбок на cordHalfWidth·cos|θ| + height·sin|θ|, то есть дальше шарика.
  // У правого края окна кнопка стоит вплотную, поэтому такой крен раньше
  // вылезал за экран и на время маятника (до полусекунды) рождал на странице
  // горизонтальный скролл. Ищем предел честно: cordHalfWidth·cos θ +
  // height·sin θ = room — это R·sin(θ + turn) = room, где R = √(a² + h²),
  // turn = atan2(a, h). Если места хватает на весь размах — предел общий
  const height = cordLength + pull + cordBallSize / 2
  const reach = Math.hypot(geometry.cordHalfWidth, height)
  const turn = Math.atan2(geometry.cordHalfWidth, height)
  const boxLimit = (room) =>
    room >= reach
      ? CORD_MAX_SWAY
      : Math.max(0, (Math.asin(clamp(room / reach, 0, 1)) - turn) / DEG_TO_RAD)

  return {
    maxPull: Math.max(0, cordMaxRadius(sway) - cordLength),
    minSway: -Math.min(sideLimit(geometry.roomRight), boxLimit(geometry.boxRoomRight)),
    maxSway: Math.min(sideLimit(geometry.roomLeft), boxLimit(geometry.boxRoomLeft))
  }
}

function toggleCord() {
  if (config.value.cordSound) {
    playSwitchClick(isLit.value ? 'off' : 'on')
  }

  emit('toggle')
}

// Боковой толчок — в сторону, где у шарика есть место: справа шнурок висит
// вплотную к краю экрана, поэтому «пошатывание» уходит влево.
function swayKick(speed) {
  const { minSway, maxSway } = cordBounds(cordPull.value, cordSway.value)

  return (maxSway >= -minSway ? 1 : -1) * speed
}

// Отпустили шнурок — дальше его движение считает пружина: она возвращает
// оттяжку с отскоком вверх, а наклону добавляет лёгкий толчок в сторону.
function releaseCord(pullSpeed = 0, swaySpeed = 0) {
  if (prefersReducedMotion()) {
    cordSpring.reset()
    return
  }

  cordSpring.launch(
    cordPull.value,
    cordSway.value,
    pullSpeed,
    swaySpeed + swayKick(CORD_RELEASE_SWAY_SPEED)
  )
}

// Клик или Enter/Space: шарик коротко «приседает» и возвращается — тот же
// пружинный возврат, только вместо протяжки ему задан начальный импульс.
function nudgeCord() {
  if (prefersReducedMotion()) {
    cordSpring.reset()
    return
  }

  cordSpring.launch(
    cordPull.value,
    cordSway.value,
    CORD_CLICK_SPEED,
    swayKick(CORD_CLICK_SWAY_SPEED)
  )
}

function clearCordGesture() {
  cordPointerId = null
  cordPullSpeed = 0
  cordSwaySpeed = 0
  cordMoveTime = 0
}

function handleCordPointerDown(event) {
  if (cordPointerId !== null || (event.pointerType === 'mouse' && event.button !== 0)) {
    return
  }

  cordPointerId = event.pointerId
  cordStartX = event.clientX
  cordStartY = event.clientY
  cordPullSpeed = 0
  cordSwaySpeed = 0
  cordMoveTime = 0

  // За жест берёмся заново — пересчитываем геометрию: hero-секция могла
  // появиться или измениться после загрузки текстов и переходов по разделам
  cordGeometryCache = null

  // Где шарик в момент захвата: от этой точки он и пойдёт за пальцем. Наклон
  // мог быть ненулевым — шнурок забирают прямо на лету
  const radius = config.value.cordLength + cordPull.value
  const angle = (cordSway.value * Math.PI) / 180
  cordGrabX = -Math.sin(angle) * radius
  cordGrabY = Math.cos(angle) * radius

  try {
    event.currentTarget?.setPointerCapture?.(event.pointerId)
  } catch {
    /* синтетические события без активного указателя — обходимся без захвата */
  }

  // Шнурок мог ещё доигрывать после прошлого раза — забираем его у пружины
  cordSpring.stop()
}

function handleCordPointerMove(event) {
  if (event.pointerId !== cordPointerId) {
    return
  }

  if (prefersReducedMotion()) {
    cordPull.value = 0
    cordSway.value = 0
    return
  }

  const time = performance.now()
  const { cordLength } = config.value
  const geometry = cordGeometry()
  // Указатель может уйти за край окна: считаем, что он упёрся в край, — иначе
  // шарик «ездил» бы по периметру экрана, пока курсор гуляет за его пределами
  const clientX = clamp(event.clientX, 0, geometry.viewportWidth)
  const clientY = clamp(event.clientY, 0, geometry.viewportHeight)
  // Куда палец увёл шарик от точки крепления
  const x = cordGrabX + clientX - cordStartX
  const y = cordGrabY + clientY - cordStartY
  // Выше крепления ниточка не задирается: вертикаль оттуда не тянет, остаётся
  // только смещение вбок — палец уходит к краю, шарик идёт туда же
  const reach = Math.hypot(x, Math.max(y, 0))
  // Угол как у настоящей нитки: 0 — шарик под креплением, 90 — на горизонте
  const left = y > 0 ? Math.atan2(-x, y) / DEG_TO_RAD : Math.sign(-x) * 90
  // Длину ниточки и низ окна ограничивают радиус, боковые края — наклон. Радиус
  // берём по направлению на указатель, а наклон поджимаем уже под найденный
  // радиус: у правого края шарик так и едет вниз вдоль края, а не замирает там,
  // где кончилось место в сторону указателя
  const lengthLimit = Math.min(
    geometry.maxLength,
    geometry.bottomRoom / Math.max(Math.cos(left * DEG_TO_RAD), 0.2)
  )
  const radius = Math.max(cordLength, Math.min(reach, lengthLimit))
  const { minSway, maxSway } = cordBounds(radius - cordLength, left)
  const sway = clamp(left, minSway, maxSway)
  const pull = Math.max(0, Math.min(radius, cordMaxRadius(sway)) - cordLength)

  if (cordMoveTime > 0) {
    const elapsed = (time - cordMoveTime) / 1000

    // Скорость жеста сглаживаем: одиночный рывок pointermove не должен
    // превращаться в бросок шнурка
    if (elapsed > 0.004 && elapsed < 0.25) {
      const swayRadius = Math.max(cordLength + pull, 1)
      const swayLimit = Math.min(
        CORD_MAX_SWAY_SPEED,
        (CORD_MAX_LATERAL_SPEED / swayRadius) * (180 / Math.PI)
      )

      cordPullSpeed = clamp(
        cordPullSpeed * 0.55 + ((pull - cordPull.value) / elapsed) * 0.45,
        -CORD_MAX_PULL_SPEED,
        CORD_MAX_PULL_SPEED
      )
      cordSwaySpeed = clamp(
        cordSwaySpeed * 0.55 + ((sway - cordSway.value) / elapsed) * 0.45,
        -swayLimit,
        swayLimit
      )
    }
  }

  cordMoveTime = time
  cordPull.value = pull
  cordSway.value = sway
}

function handleCordPointerUp(event) {
  if (event.pointerId !== cordPointerId) {
    return
  }

  const pull = cordPull.value
  // Если палец перед отпусканием замер, скорость жеста уже не при чём
  const isFresh = performance.now() - cordMoveTime < CORD_GESTURE_IDLE_MS
  const pullSpeed = isFresh ? cordPullSpeed : 0
  const swaySpeed = isFresh ? cordSwaySpeed : 0

  clearCordGesture()

  if (pull >= config.value.cordPullThreshold) {
    releaseCord(pullSpeed, swaySpeed)
    toggleCord()
    return
  }

  // Короткое смещение — обычный клик/тап: бусина «приседает» и возвращается
  if (pull < CORD_CLICK_MAX_PULL) {
    nudgeCord()
    toggleCord()
    return
  }

  // Протянули меньше порога — выключатель не сработал, шнурок просто возвращается
  releaseCord(pullSpeed, swaySpeed)
}

// Указатель отменили или захват потерян (браузер забрал жест): отпускаем шнурок
// без скоростей. После обычного pointerup сюда не попадаем — жест уже закрыт.
function handleCordPointerCancel(event) {
  if (event.pointerId !== cordPointerId) {
    return
  }

  clearCordGesture()
  releaseCord()
}

function handleCordClick(event) {
  // Клик мышью и тап уже обработаны в pointerup; сюда попадают только
  // Enter/Space с клавиатуры и вызовы из скринридеров (detail === 0)
  if (event.detail !== 0) {
    return
  }

  nudgeCord()
  toggleCord()
}

function getCordStyle() {
  return {
    '--cord-right': `${config.value.cordRight}px`,
    '--cord-length': `${config.value.cordLength}px`,
    '--cord-ball-size': `${config.value.cordBallSize}px`,
    '--cord-pull': `${cordPull.value}px`,
    '--cord-sway': `${cordSway.value}deg`
  }
}

watch(width, updateRootRect, { flush: 'post' })

onMounted(() => {
  measureWidth()
  updateRootRect()
  preloadSwitchSound()

  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(measureWidth)
    if (root.value) resizeObserver.observe(root.value)
  } else {
    window.addEventListener('resize', measureWidth, { passive: true })
  }

  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  window.addEventListener('pointerdown', handlePointerDown, { passive: true })
  window.addEventListener('pointerup', handlePointerUp, { passive: true })
  window.addEventListener('pointercancel', handlePointerUp, { passive: true })
  window.addEventListener('pointerout', handlePointerOut, { passive: true })
  document.addEventListener('pointerleave', resetSway, { passive: true })
  window.addEventListener('blur', resetSway)
  window.addEventListener('resize', updateRootRect, { passive: true })
})

onBeforeUnmount(() => {
  pointerPosition = null
  cordSpring.reset()
  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('resize', measureWidth)
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerdown', handlePointerDown)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('pointercancel', handlePointerUp)
  window.removeEventListener('pointerout', handlePointerOut)
  document.removeEventListener('pointerleave', resetSway)
  window.removeEventListener('blur', resetSway)
  window.removeEventListener('resize', updateRootRect)
})
</script>

<template>
  <div
    ref="root"
    class="new-year-garland"
    :class="{ 'new-year-garland--off': !isLit }"
  >
    <svg
      class="new-year-garland__defs"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <symbol
          id="new-year-bulb-symbol"
          viewBox="0 0 12 20"
        >
          <!-- Патрон и цоколь -->
          <path
            d="M3.55 0.8h4.9v3.4c0 .7-.4 1.1-.9 1.4H4.45c-.5-.3-.9-.7-.9-1.4V0.8Z"
            fill="#343a40"
          />
          <path
            d="M4.15 1.1h1.05v3.2H4.15z"
            fill="#7b838d"
            opacity=".75"
          />
          <path
            d="M4.05 3.8h3.9l.75 1.55H3.3L4.05 3.8Z"
            fill="#1d2126"
          />
          <path
            d="M3.65 5.2h4.7"
            stroke="#111418"
            stroke-width=".45"
            opacity=".5"
          />
          <!-- Стеклянная колба -->
          <path
            d="M3.55 5.55c0 1.35-2.05 2.75-2.05 6.1 0 3.5 1.85 6.25 4.5 6.25s4.5-2.75 4.5-6.25c0-3.35-2.05-4.75-2.05-6.1H3.55Z"
            fill="currentColor"
          />
          <!-- Объём и тень стекла -->
          <path
            d="M5.4 7.05c-1.1.95-2.1 2.55-2.1 4.75 0 2.15.85 3.95 2.35 4.8-2.75.35-4.8-1.65-4.8-4.85 0-2.8 1.65-4.35 2.15-5.35.55-.1 1.6.05 2.4.65Z"
            fill="#000"
            opacity=".16"
          />
          <!-- Блик -->
          <path
            d="M4 8.1c-.55.85-.85 1.85-.85 3.1 0 .35.45.45.65.2.2-1.05.45-1.95.95-2.75.25-.4-.35-.85-.75-.55Z"
            fill="#fff"
            opacity=".62"
          />
          <!-- Нить накаливания -->
          <path
            d="M4.65 14.85c.45-.95 1.25-.95 1.7 0 .35-.55.8-.75 1.25-.55"
            fill="none"
            stroke="#FFF4D0"
            stroke-width=".65"
            stroke-linecap="round"
            opacity=".9"
          />
          <circle
            cx="5.95"
            cy="13.35"
            r=".95"
            fill="#FFF7DD"
            opacity=".75"
          />
        </symbol>
      </defs>
    </svg>

    <svg
      class="new-year-garland__wire"
      :viewBox="`0 0 ${effectiveWidth} ${WIRE_VIEWBOX_HEIGHT}`"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path :d="wirePath" />
    </svg>

    <span
      v-for="bulb in bulbs"
      :key="bulb.id"
      class="new-year-garland__bulb"
      :data-color="bulb.color"
      :style="getBulbStyle(bulb)"
      aria-hidden="true"
    >
      <svg
        class="new-year-garland__bulb-svg"
        viewBox="0 0 12 20"
        aria-hidden="true"
        focusable="false"
      >
        <use href="#new-year-bulb-symbol" />
      </svg>
    </span>

    <button
      ref="cord"
      type="button"
      class="new-year-garland__cord"
      :class="{ 'new-year-garland__cord--off': !isLit }"
      :style="getCordStyle()"
      :aria-pressed="isLit"
      :aria-label="cordLabel"
      @pointerdown="handleCordPointerDown"
      @pointermove="handleCordPointerMove"
      @pointerup="handleCordPointerUp"
      @pointercancel="handleCordPointerCancel"
      @lostpointercapture="handleCordPointerCancel"
      @click="handleCordClick"
    >
      <span
        class="new-year-garland__cord-thread"
        aria-hidden="true"
      />
      <span
        class="new-year-garland__cord-ball"
        aria-hidden="true"
      />
    </button>
  </div>
</template>

<style scoped>
/* Полоса свисает под нижним краем липкой шапки: компонент рассчитан на
   размещение внутри <header>. +1px — толщина нижней рамки шапки. */
.new-year-garland {
  position: absolute;
  top: calc(100% + 1px);
  left: 0;
  z-index: 4;
  width: 100%;
  height: 17px;
  overflow: visible;
  pointer-events: none;
  user-select: none;
}

.new-year-garland__defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}

.new-year-garland__wire {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  color: var(--app-text-muted);
}

.new-year-garland__wire path {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.new-year-garland__bulb {
  --bulb-color: #faaf20;

  position: absolute;
  top: calc(var(--garland-bulb-top) - 2px);
  left: var(--garland-bulb-left);
  width: 11px;
  height: 18px;
  color: var(--bulb-color);
  transform-origin: 50% 2px;
  transform: translate(-50%, 0)
    rotate(calc(var(--garland-bulb-rotation) + var(--garland-bulb-sway)))
    scale(var(--garland-bulb-scale));
  transition:
    transform 420ms cubic-bezier(0.22, 1.4, 0.36, 1),
    color 260ms ease;
}

.new-year-garland__bulb[data-color='amber'] {
  --bulb-color: #faaf20;
}

.new-year-garland__bulb[data-color='red'] {
  --bulb-color: #fa352d;
}

.new-year-garland__bulb[data-color='cyan'] {
  --bulb-color: #05acbc;
}

/* Гирлянда погашена шнурком: стёкла становятся серыми, мерцание замирает */
.new-year-garland--off .new-year-garland__bulb {
  --bulb-color: color-mix(in srgb, var(--app-text-muted) 78%, transparent);
}

.new-year-garland--off .new-year-garland__bulb-svg {
  animation: none;
  filter: grayscale(1) brightness(0.82);
  opacity: 0.4;
}

.new-year-garland__bulb-svg {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: brightness(1.06) saturate(1.03);
  animation: new-year-garland-core var(--garland-bulb-twinkle-duration) ease-in-out infinite;
  animation-delay: var(--garland-bulb-twinkle-delay);
  transition:
    opacity 260ms ease,
    filter 260ms ease;
}

@keyframes new-year-garland-core {
  0%,
  100% {
    opacity: 1;
    filter: brightness(1.2) saturate(1.3);
  }

  38% {
    opacity: 0.92;
    filter: brightness(0.74) saturate(0.98);
  }

  47% {
    opacity: 0.99;
    filter: brightness(1.1) saturate(1.05);
  }

  63% {
    opacity: 0.88;
    filter: brightness(0.64) saturate(0.96);
  }

  73% {
    opacity: 0.95;
    filter: brightness(0.98) saturate(0.99);
  }
}

/* Шнурок-выключатель: висит справа от последней лампочки и перекинут поверх
   провода — ниточка идёт от верхнего края полосы, пересекает провод и уходит
   вниз к шарику. Тянется за указателем, наклоняется за ним через `--cord-sway`
   (поворот вокруг точки крепления) и возвращается пружиной из
   `utils/cordSpring.js`; короткий клик/тап «приседает» шариком.
   Кнопка — хит-зона шириной 20px. */
.new-year-garland__cord {
  position: absolute;
  top: 0;
  right: calc(var(--cord-right, 10px) - 10px);
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
  width: 20px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  /* Наклон считает пружина: rotate без CSS-перехода, чтобы кадры не отставали */
  transform: rotate(var(--cord-sway, 0deg));
  transform-origin: 50% 0;
}

.new-year-garland__cord:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 1px;
}

/* Ниточка шнурка: тонкая линия от верхнего края полосы до шарика. Она
   перекинута поверх провода (z-index кнопки выше полотна провода). При
   оттяжке просто удлиняется — новых элементов не появляется. Высоту ведёт
   пружина покадрово, поэтому CSS-перехода у неё нет; короче `--cord-length`
   ниточка не бывает — выше положения покоя шарик не поднимается. */
.new-year-garland__cord-thread {
  display: block;
  width: 1.5px;
  height: calc(var(--cord-length, 36px) + var(--cord-pull, 0px));
  border-radius: 1px;
  background: var(--app-text-muted);
}

/* Шарик на конце ниточки — в акцентном цвете оформления сайта */
.new-year-garland__cord-ball {
  position: relative;
  z-index: 1;
  display: block;
  width: var(--cord-ball-size, 14px);
  height: var(--cord-ball-size, 14px);
  margin-top: calc(var(--cord-ball-size, 14px) / -2);
  border-radius: 50%;
  background:
    radial-gradient(
      circle at 32% 26%,
      rgba(255, 255, 255, 0.85) 0%,
      rgba(255, 255, 255, 0.28) 18%,
      transparent 46%
    ),
    radial-gradient(
      circle at 50% 45%,
      color-mix(in srgb, var(--app-accent) 78%, #ffffff) 0%,
      var(--app-accent) 46%,
      color-mix(in srgb, var(--app-accent) 70%, #000000) 100%
    );
  box-shadow:
    0 2px 4px rgba(0, 0, 0, 0.4),
    inset 0 -2px 3px rgba(0, 0, 0, 0.3),
    inset 0 1px 2px rgba(255, 255, 255, 0.45);
  /* Шарик не поворачивается вместе с ниточкой: блик всегда остаётся сверху,
     как у настоящего шарика. Отдельный `rotate` — чтобы поворот шёл кадр в
     кадр без перехода, а фильтр на наведении анимировался. */
  rotate: calc(var(--cord-sway, 0deg) * -1);
  transition: filter 0.2s ease;
}

/* Наведение: подсвечивается только сам шарик — ниточка и размер не меняются.
   Намёк, что шнурок кликабелен */
.new-year-garland__cord:hover .new-year-garland__cord-ball {
  filter: brightness(1.18) saturate(1.15);
}

/* Гирлянда погашена: шарик приглушён, состояние читается без подписи. Именно
   фильтр, а не opacity: полупрозрачный шарик просвечивал бы ниточку насквозь. */
.new-year-garland__cord--off .new-year-garland__cord-ball {
  filter: saturate(0.45) brightness(0.82);
}

/* На выключенной гирлянде наведение тоже подсвечивает шарик: он светлеет, но
   остаётся приглушённее, чем на включённой */
.new-year-garland__cord--off:hover .new-year-garland__cord-ball {
  filter: saturate(0.75) brightness(1.04);
}

@media (prefers-reduced-motion: reduce) {
  .new-year-garland__bulb {
    transform: translate(-50%, 0) rotate(var(--garland-bulb-rotation))
      scale(var(--garland-bulb-scale));
    transition: none;
  }

  .new-year-garland__bulb-svg {
    animation: none;
  }

  .new-year-garland__cord-thread,
  .new-year-garland__cord-ball {
    transition: none;
  }
}
</style>
