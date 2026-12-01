import { readonly, ref } from "vue";
import {
  commentsAvailable,
  commentsRepository,
} from "../services/commentsRepository";

/**
 * Единственный «пробник» базы комментариев.
 *
 * Колокольчик в шапке и список в панели админа не опрашивают базу сами: у них
 * нет собственных таймеров, поэтому счётчик в шапке, бейдж вкладки и строки
 * таблицы не расходятся во времени. Раз в две минуты здесь делается один
 * крошечный запрос — время самого свежего комментария (`order by created_at
 * desc, limit 1`, десятки байт). Если время выросло, обновляется `latestAt`,
 * и все подписчики просыпаются одним и тем же тиком, каждый со своим запросом.
 *
 * Особенности:
 *   * первый ответ — только точка отсчёта (`primed`): иначе каждый вход
 *     владельца выглядел бы как «появились новые»;
 *   * пробник смотрит только на `created_at`, поэтому удаление комментария сам
 *     не заметит; для нас это безопасно — удаляет только владелец и только из
 *     панели, где список перезагружается сразу;
 *   * таймер живёт, пока есть хоть один подписчик; пока вкладка скрыта, проверок
 *     нет, а при возврате на неё проверка идёт сразу;
 *   * сбой сети просто оставляет прежнее значение — ошибка не вылезает в UI.
 */
const PROBE_INTERVAL_MS = 2 * 60 * 1000;

// Время самого свежего комментария, каким его видела эта вкладка.
const latestAt = ref("");

let primed = false;
let subscribers = 0;
let timer = null;
let current = null;
let listening = false;

function parseTime(value) {
  const time = Date.parse(value ?? "");
  return Number.isFinite(time) ? time : 0;
}

function onVisibilityChange() {
  if (!document.hidden) probe();
}

function bindVisibility() {
  if (listening) return;
  document.addEventListener("visibilitychange", onVisibilityChange);
  listening = true;
}

function unbindVisibility() {
  if (!listening) return;
  document.removeEventListener("visibilitychange", onVisibilityChange);
  listening = false;
}

async function runProbe() {
  try {
    const newest = String((await commentsRepository.latestCreatedAt()) ?? "");

    // Первый ответ — точка отсчёта, а не «новое»: всё, что было до входа,
    // подписчикам показывать не нужно.
    if (!primed) {
      primed = true;
      latestAt.value = newest;
      return false;
    }

    if (!newest) return false;
    if (latestAt.value && parseTime(newest) <= parseTime(latestAt.value)) {
      return false;
    }

    latestAt.value = newest;
    return true;
  } catch {
    // Сеть пропала — молчим и повторим на следующем тике.
    return false;
  }
}

/**
 * Одна проверка «появилось ли что-то новее».
 * Возвращает true, если время самого свежего комментария выросло.
 * Параллельные вызовы ждут один и тот же запрос.
 */
function probe() {
  if (!commentsAvailable || !commentsRepository) return Promise.resolve(false);
  if (current) return current;

  current = runProbe().finally(() => {
    current = null;
  });

  return current;
}

function start() {
  if (!commentsAvailable || !commentsRepository) return;

  subscribers += 1;
  if (subscribers > 1) return;

  bindVisibility();
  timer = setInterval(() => {
    if (!document.hidden) probe();
  }, PROBE_INTERVAL_MS);
  // Не ждём первого тика: подписчики должны сразу узнать актуальное время.
  probe();
}

function stop() {
  if (subscribers === 0) return;

  subscribers -= 1;
  if (subscribers > 0) return;

  if (timer) clearInterval(timer);
  timer = null;
  unbindVisibility();
}

export function useCommentsProbe() {
  return {
    latestAt: readonly(latestAt),
    start,
    stop,
    refresh: probe,
  };
}
