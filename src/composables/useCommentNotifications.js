import { computed, ref, watch } from "vue";
import {
  commentsAvailable,
  commentsRepository,
} from "../services/commentsRepository";
import { useGuestIdentity } from "./useGuestIdentity";
import { useCommentsProbe } from "./useCommentsProbe";

/**
 * Уведомления владельца о новых комментариях.
 *
 * Отдельного «счётчика непрочитанных» в базе нет и не нужно: комментарии
 * открыты на чтение тому же ключу, которым пользуется сайт, поэтому по сигналу
 * пробника (`useCommentsProbe`, раз в две минуты) делается один обычный SELECT
 * «что появилось после baseline».
 *
 * «Прочитано» хранится в localStorage и состоит из двух независимых частей:
 *   * baseline — время установки, «всё, что раньше, не показываем». Ставится
 *     один раз при первом запуске и больше не двигается, поэтому в фид не
 *     всплывает вся история комментариев;
 *   * seenIds — id комментариев, которые открыли. Прочитанным считается именно
 *     конкретный комментарий, а не всё, что старше него: клик по одному
 *     убирает из колокольчика только его, остальные новые остаются на месте.
 *
 * Особенности, которые стоит помнить:
 *   * свои комментарии (тот же guest_id) в уведомления не попадают;
 *   * любой сбой сети просто оставляет прежний список — ошибки не вылезают в UI;
 *   * своего таймера нет: опрос идёт по сигналу пробника, поэтому колокольчик и
 *     список админа обновляются одним тиком; пока вкладка скрыта, проверок нет;
 *   * `revision` — счётчик пересчётов фида. Он нужен как событие «фид обновился»
 *     для тех, кто подписан, но не владеет списком: панель админа догоняет
 *     таблицу и при ручном `refresh()` колокольчика, который идёт мимо пробника.
 *     Длину фида (`unread`) для этого использовать нельзя: при замене одного
 *     непрочитанного другим она не меняется, а удаление её вообще не уменьшает.
 */
const BASELINE_KEY = "mcmotorolla.comments-baseline.v1";
const SEEN_IDS_KEY = "mcmotorolla.comments-seen-ids.v1";
const LEGACY_SEEN_KEY = "mcmotorolla.comments-seen.v1";
// Берём с запасом: часть строк отсеется как уже прочитанная, и в списке всё
// равно останется несколько новых. Больше 40 строк на опрос не нужно.
const POLL_LIMIT = 40;
// Хранить больше id незачем: в выборку попадают максимум POLL_LIMIT последних
// строк, поэтому вытесненный id уже не может вернуться в фид.
const SEEN_IDS_LIMIT = 200;

function readStoredBaseline() {
  try {
    const stored = localStorage.getItem(BASELINE_KEY);
    if (stored) return stored;

    // Переезд со старой схемы: раньше «прочитано» было одним ISO-временем,
    // которое сдвигалось при каждом клике. Оно становится точкой отсчёта —
    // иначе первый опрос заново обнулил бы уже показанные уведомления.
    const legacy = localStorage.getItem(LEGACY_SEEN_KEY);
    if (legacy) {
      localStorage.setItem(BASELINE_KEY, legacy);
      localStorage.removeItem(LEGACY_SEEN_KEY);
      return legacy;
    }

    return "";
  } catch {
    return "";
  }
}

function storeBaseline(value) {
  try {
    if (value) localStorage.setItem(BASELINE_KEY, value);
    else localStorage.removeItem(BASELINE_KEY);
  } catch {
    /* приватный режим — работаем без запоминания */
  }
}

function readStoredSeenIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_IDS_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((id) => typeof id === "string" && id)
      .slice(-SEEN_IDS_LIMIT);
  } catch {
    return [];
  }
}

function storeSeenIds(ids) {
  try {
    if (ids.length) localStorage.setItem(SEEN_IDS_KEY, JSON.stringify(ids));
    else localStorage.removeItem(SEEN_IDS_KEY);
  } catch {
    /* приватный режим — работаем без запоминания */
  }
}

const { guestId } = useGuestIdentity();
const probe = useCommentsProbe();

const items = ref([]);
const baseline = ref(readStoredBaseline());
const seenIds = ref(readStoredSeenIds());
const ready = ref(false);
const pending = ref(false);
const error = ref("");
// Монотонный счётчик: растёт после каждого пересчёта фида. Подписчикам, которым
// нужен не список, а факт «фид обновлён» (панель админа), длина `unread` не
// годится: 1→1 и удаление старых строк её не двигают.
const revision = ref(0);

let started = false;
let inFlight = false;
let stopWatching = null;

const unread = computed(() => items.value.length);

function isWorthShowing(item) {
  if (!item?.targetSlug) return false;
  if (item.targetPublished === false) return false;
  if (item.guestId && item.guestId === guestId.value) return false;
  return true;
}

function isSeen(item) {
  return seenIds.value.includes(String(item.id));
}

/**
 * Новый для владельца комментарий: появился после baseline и ещё не открыт.
 *
 * Правила те же, что и у списка в колокольчике (материал существует и
 * опубликован, чужой автор). Предикат смотрит на одну строку, поэтому его
 * можно применять не только к фиду опроса, но и к постраничной выборке админа —
 * так метка «новый» в таблице и счётчик в шапке всегда означают одно и то же.
 */
function isNew(comment) {
  if (!comment?.id) return false;
  if (!baseline.value) return false;

  const time = Date.parse(comment.createdAt ?? "");
  const since = Date.parse(baseline.value);
  if (!Number.isFinite(time) || !Number.isFinite(since) || time <= since) {
    return false;
  }

  return !isSeen(comment) && isWorthShowing(comment);
}

async function poll() {
  if (!commentsAvailable || !commentsRepository || inFlight) return;

  inFlight = true;
  pending.value = true;

  try {
    // Первый запуск: не показываем всё, что было до установки, — просто
    // запоминаем самый свежий комментарий как точку отсчёта.
    if (!baseline.value) {
      // Пробник уже знает это время — отдельный запрос не нужен.
      if (!probe.latestAt.value) await probe.refresh();
      baseline.value = probe.latestAt.value || new Date().toISOString();
      storeBaseline(baseline.value);
      items.value = [];
      ready.value = true;
      return;
    }

    const rows = await commentsRepository.listRecent({
      since: baseline.value,
      limit: POLL_LIMIT,
    });

    items.value = rows.filter(isNew);
    error.value = "";
    ready.value = true;
    // Единственное место, где фид реально пересчитан: тик пробника, возврат на
    // вкладку, ручное обновление колокольчика. Панель админа подписана сюда.
    revision.value += 1;
  } catch (err) {
    error.value = err?.message ?? "Не удалось проверить комментарии";
  } finally {
    inFlight = false;
    pending.value = false;
  }
}

/**
 * Отметить один комментарий прочитанным (по клику в колокольчике или в списке
 * админа). Из фида убирается только он: остальные новые остаются, даже если
 * они старше — прочитанным считается конкретное сообщение, а не всё до него.
 */
function markSeen(comment) {
  const id = String(comment?.id ?? "");
  if (!id) return;

  if (!seenIds.value.includes(id)) {
    seenIds.value = [...seenIds.value, id].slice(-SEEN_IDS_LIMIT);
    storeSeenIds(seenIds.value);
  }

  items.value = items.value.filter((item) => String(item.id) !== id);
}

/**
 * Включить уведомления владельца.
 *
 * Таймер здесь не заводится: стартом и остановкой единственного пробника
 * занимается `useCommentsProbe`, а колокольчик лишь подписывается на его сигнал.
 * Поэтому бейдж в шапке, бейдж вкладки и список админа просыпаются одним и тем
 * же тиком, а не каждый по своему расписанию.
 */
async function start() {
  if (started || !commentsAvailable) return;

  started = true;
  probe.start();

  // Ждём первое значение пробника, чтобы стартовый опрос фида прошёл один раз
  // и уже по известной точке отсчёта.
  if (!probe.latestAt.value) await probe.refresh();

  poll();
  stopWatching = watch(probe.latestAt, () => poll());
}

function stop() {
  started = false;

  if (stopWatching) {
    stopWatching();
    stopWatching = null;
  }

  probe.stop();
  items.value = [];
}

export function useCommentNotifications() {
  return {
    items,
    unread,
    revision,
    ready,
    pending,
    error,
    start,
    stop,
    refresh: poll,
    markSeen,
    isSeen,
    isNew,
  };
}
