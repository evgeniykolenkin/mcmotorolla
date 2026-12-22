/**
 * Пружинная физика шнурка-выключателя гирлянды.
 *
 * У шнурка две координаты, и обе — демпфированные пружины:
 * - оттяжка (px, вниз — плюс): жёсткая и быстро затухающая. Отпущенный шнурок
 *   втягивается обратно к положению покоя и выше не уходит: ниточка не
 *   сжимается, поэтому в положении покоя шарик отскакивает вниз всегда с одной
 *   и той же силой, сколько бы ни тянули, и ещё пару раз подпрыгивает, затухая.
 *   До самой гирлянды шарик не долетает — к проводу его не подбросить;
 * - наклон ниточки (градусы, влево — плюс): мягкий маятник с малым затуханием,
 *   который «пошатывается» уже после возврата. Длинный шнурок качается
 *   медленнее (период растёт как корень из длины), а на краю экрана шарик
 *   пружинит обратно — пределы оттяжки и наклона отдаёт `getBounds`.
 *
 * Период оттяжки тоже зависит от амплитуды: короткая протяжка возвращается
 * резко (четверть периода 0.24 с), длинная — заметно медленнее, иначе шнурок
 * телепортировался бы назад за пару кадров.
 *
 * Интегрируем полунеявным Эйлером с подшагом 2 мс: при любом шаге кадров
 * (60, 120 Гц, подтормаживающая вкладка) расчёт остаётся устойчивым.
 */

// Периоды и затухания подобраны на глаз: короткая оттяжка возвращается за
// четверть периода 0.24 с, длинная — за четверть от 0.24 + 0.55 с; наклон —
// неспешный маятник с периодом 0.7 с у ниточки обычной длины.
const PULL_PERIOD = 0.24
const PULL_PERIOD_STRETCH = 0.55
const PULL_LONG = 420
const PULL_DAMPING = 0.22
const SWAY_PERIOD = 0.7
const SWAY_DAMPING = 0.24
// Длинный шнурок — длинный маятник: период растёт как корень из длины, но не
// больше чем в 2.2 раза, иначе качание становится вялым.
const SWAY_STRETCH_MAX = 2.2
// Квадратичное трение в наклоне: гасит только размашистые замахи, мелкое
// «пошатывание» почти не трогает.
const SWAY_QUAD_DRAG = 0.006
// Упругость отскоков: от положения покоя и от края экрана шарик отталкивается,
// теряя часть скорости.
const BOUNCE_RESTITUTION = 0.32
const WALL_RESTITUTION = 0.35
// Отскок в положении покоя ограничен сверху этой скоростью (px/с): шарик
// отскакивает вниз всегда одинаково, сколько бы ни тянули, — на подскок примерно
// в диаметр шарика, а дальше подскоки затухают сами. Короткая протяжка и клик
// до предела не достают: у них отскок во столько раз меньше, во сколько меньше
// была скорость возврата.
const REST_REBOUND = 600

const TAU = Math.PI * 2
const PULL_OMEGA = TAU / PULL_PERIOD
const SWAY_OMEGA = TAU / SWAY_PERIOD

const STEP = 0.002
const MAX_FRAME = 0.05
const PULL_REST = 0.3
const PULL_REST_SPEED = 6
const SWAY_REST = 0.5
const SWAY_REST_SPEED = 6

/** Максимальный наклон ниточки, градусы (почти горизонталь). */
export const CORD_MAX_SWAY = 88

/**
 * @param {{
 *   onChange?: (pull: number, sway: number) => void,
 *   getBounds?: (pull: number, sway: number) => {
 *     maxPull?: number,
 *     minSway?: number,
 *     maxSway?: number
 *   },
 *   restLength?: number
 * }} options
 *   `onChange` вызывается на каждом кадре движения и один раз в покое;
 *   `getBounds` — пределы оттяжки и наклона в текущей геометрии окна;
 *   `restLength` — длина ниточки в покое: от неё считается, во сколько раз
 *   удлинившийся шнурок качается медленнее.
 */
export function createCordSpring({ onChange, getBounds, restLength = 1 } = {}) {
  let pull = 0
  let pullSpeed = 0
  let sway = 0
  let swaySpeed = 0
  let frame = 0
  let previousTime = 0
  const length = Math.max(restLength, 1)

  function emit() {
    onChange?.(pull, sway)
  }

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }

    previousTime = 0
  }

  // Пределы берём из геометрии окна: шарик не уходит за экран, а сама
  // ниточка — за CORD_MAX_SWAY
  function readBounds(currentPull, currentSway) {
    const { maxPull = Infinity, minSway = -CORD_MAX_SWAY, maxSway = CORD_MAX_SWAY } =
      getBounds?.(currentPull, currentSway) ?? {}

    return {
      maxPull,
      minSway: Math.max(-CORD_MAX_SWAY, minSway),
      maxSway: Math.min(CORD_MAX_SWAY, maxSway)
    }
  }

  function isResting() {
    return (
      Math.abs(pull) < PULL_REST &&
      Math.abs(pullSpeed) < PULL_REST_SPEED &&
      Math.abs(sway) < SWAY_REST &&
      Math.abs(swaySpeed) < SWAY_REST_SPEED
    )
  }

  function tick(time) {
    frame = 0
    const elapsed = previousTime > 0 ? Math.min(MAX_FRAME, (time - previousTime) / 1000) : STEP
    previousTime = time

    let left = elapsed

    while (left > 0) {
      const dt = Math.min(STEP, left)
      left -= dt

      // Длинная протяжка возвращается медленнее: жёсткость падает с амплитудой,
      // а отношение демпфирования к жёсткости остаётся прежним
      const pullOmega =
        PULL_OMEGA / (1 + PULL_PERIOD_STRETCH * Math.min(1, Math.abs(pull) / PULL_LONG))

      pullSpeed +=
        (-pullOmega * pullOmega * pull - 2 * PULL_DAMPING * pullOmega * pullSpeed) * dt
      pull += pullSpeed * dt

      // Пределы зависят от радиуса шнурка, а он меняется на каждом подшаге:
      // иначе шарик на миг вылетал бы за экран, пока пружина возвращает оттяжку
      const bounds = readBounds(pull, sway)

      if (pull < 0) {
        // Ниточка не сжимается: шарик, вернувшись в положение покоя, выше не
        // летит, а отскакивает вниз — всегда с одинаковой силой, сколько бы ни
        // тянули. Подскоки слабее предыдущего и затухают сами
        pull = 0
        if (pullSpeed < 0) {
          pullSpeed = Math.min(-pullSpeed * BOUNCE_RESTITUTION, REST_REBOUND)
        }
      } else if (pull > bounds.maxPull) {
        // Шарик утянули до предела длины ниточки
        pull = bounds.maxPull
        if (pullSpeed > 0) {
          pullSpeed = -pullSpeed * BOUNCE_RESTITUTION
        }
      }

      // Маятник длиной в радиус шнурка: чем длиннее ниточка, тем он медленнее
      const radius = Math.max(length + pull, 1)
      const swayStretch = Math.min(Math.sqrt(radius / length), SWAY_STRETCH_MAX)
      const swayOmega = SWAY_OMEGA / swayStretch

      swaySpeed +=
        (-swayOmega * swayOmega * sway -
          2 * SWAY_DAMPING * swayOmega * swaySpeed -
          SWAY_QUAD_DRAG * swaySpeed * Math.abs(swaySpeed)) *
        dt
      sway += swaySpeed * dt

      if (sway > bounds.maxSway) {
        sway = bounds.maxSway
        if (swaySpeed > 0) {
          swaySpeed = -swaySpeed * WALL_RESTITUTION
        }
      } else if (sway < bounds.minSway) {
        sway = bounds.minSway
        if (swaySpeed < 0) {
          swaySpeed = -swaySpeed * WALL_RESTITUTION
        }
      }
    }

    if (isResting()) {
      pull = 0
      pullSpeed = 0
      sway = 0
      swaySpeed = 0
      stop()
      emit()
      return
    }

    emit()
    frame = requestAnimationFrame(tick)
  }

  return {
    /**
     * Запускает движение из положения `nextPull`/`nextSway` со скоростями
     * `nextPullSpeed` (px/с) и `nextSwaySpeed` (град/с). Прежняя анимация
     * обрывается: шнурок продолжают с того места, где его отпустили.
     */
    launch(nextPull, nextSway, nextPullSpeed = 0, nextSwaySpeed = 0) {
      stop()
      pull = nextPull
      sway = nextSway
      pullSpeed = nextPullSpeed
      swaySpeed = nextSwaySpeed
      frame = requestAnimationFrame(tick)
    },

    /** Останавливает анимацию, не меняя координат: шнурок забрали пальцем. */
    stop,

    /** Мгновенно возвращает шнурок в покой (reduced motion, размонтирование). */
    reset() {
      pull = 0
      pullSpeed = 0
      sway = 0
      swaySpeed = 0
      stop()
      emit()
    }
  }
}
