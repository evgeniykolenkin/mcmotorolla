/**
 * Щелчок выключателя-шнурка (гирлянда в шапке).
 *
 * Основной звук — запись щелчка выключателя `public/sounds/switch-click.mp3`.
 * В записи ~0.17 с тишины до щелчка и шумовой хвост после, поэтому при
 * проигрывании из неё вырезается только сам щелчок: границы ищутся по
 * огибающей (`findClickRange`), так что файл можно заменить, не трогая числа.
 * Файл скачивается заранее (`preloadSwitchSound`), декодируется через Web Audio
 * API при первом щелчке и дальше играет из памяти.
 *
 * `AudioContext` создаётся лениво при первом вызове — браузеры разрешают запуск
 * звука только из пользовательского жеста, а вызов всегда происходит из
 * обработчика клика/тапа/клавиши.
 *
 * Если файл не загрузился (офлайн, 404, старый браузер), звучит запасной
 * щелчок — синтез Web Audio без файлов:
 * - шумовая «искра» контакта: полоса ~4.4 кГц, спад 14 мс;
 * - два высоких металлических призвука: ~3.5 и ~5.3 кГц, спад 55 мс;
 * - еле слышный низкий «толчок» корпуса: ~190 Гц, спад 30 мс.
 */

const SOUND_URL = "/sounds/switch-click.mp3";
// Громкость намеренно фоновая: щелчок слышен, но не спорит с контентом.
// Общая для обоих путей — и для записи, и для запасного синтеза.
const SOUND_LEVEL = 0.04;
const PITCH_ON = 1.04;
const PITCH_OFF = 0.96;

// Границы щелчка в записи: начало — первый сэмпл громче 15% пика файла,
// конец — последний громче 4%. По краям небольшие запасы, чтобы не срезать
// атаку и не оборвать хвост; в конце — короткий спад, чтобы срез был без щелчка.
const ONSET_RATIO = 0.15;
const TAIL_RATIO = 0.04;
const PRE_ROLL = 0.004;
const TAIL_PAD = 0.02;
const FADE_OUT = 0.015;

const CLICK_LEVEL = 0.34;
const CLICK_DECAY = 0.014;
const CLICK_HIGHPASS = 1700;
const CLICK_BAND = 4400;
const CLICK_BAND_Q = 1.1;

const RING_LEVEL = 0.14;
const RING_DECAY = 0.055;
const RING_BASE = 3500;
const RING_PARTIALS = [
  { ratio: 1, level: 1 },
  { ratio: 1.52, level: 0.5 },
];

const THUMP_LEVEL = 0.1;
const THUMP_DECAY = 0.03;

const NOISE_SECONDS = 0.02;

let audioContext = null;
let noiseBuffer = null;
let soundBytes = null;
let soundRequest = null;
let clickSample = null;

function getAudioContext() {
  if (audioContext) {
    return audioContext;
  }

  if (typeof window === "undefined") {
    return null;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;

  if (typeof AudioContextClass !== "function") {
    return null;
  }

  try {
    audioContext = new AudioContextClass();
  } catch {
    audioContext = null;
  }

  return audioContext;
}

function getNoiseBuffer(context) {
  if (noiseBuffer && noiseBuffer.sampleRate === context.sampleRate) {
    return noiseBuffer;
  }

  const length = Math.max(1, Math.floor(context.sampleRate * NOISE_SECONDS));

  noiseBuffer = context.createBuffer(1, length, context.sampleRate);

  const data = noiseBuffer.getChannelData(0);

  for (let index = 0; index < length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }

  return noiseBuffer;
}

/** Скачивает запись щелчка один раз; ошибку запоминает как `null`. */
function downloadSound() {
  if (soundBytes || soundRequest) {
    return soundRequest ?? Promise.resolve(soundBytes);
  }

  soundRequest = fetch(SOUND_URL)
    .then((response) => (response.ok ? response.arrayBuffer() : null))
    .catch(() => null)
    .then((bytes) => {
      soundBytes = bytes;
      soundRequest = null;

      return bytes;
    });

  return soundRequest;
}

/** Заранее скачивает запись щелчка: к первому клику файл уже в памяти. */
export function preloadSwitchSound() {
  try {
    downloadSound();
  } catch {
    /* без сети или fetch звук необязателен — сработает синтез */
  }
}

/**
 * Ищет в записи сам щелчок: от первого громкого сэмпла до последнего.
 * Возвращает смещение и длину фрагмента в секундах буфера.
 */
function findClickRange(buffer) {
  const data = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  const length = data.length;
  let peak = 0;

  for (let index = 0; index < length; index += 1) {
    const level = Math.abs(data[index]);

    if (level > peak) {
      peak = level;
    }
  }

  if (peak === 0) {
    return null;
  }

  const onsetThreshold = peak * ONSET_RATIO;
  const tailThreshold = peak * TAIL_RATIO;
  let onset = 0;

  while (onset < length && Math.abs(data[onset]) < onsetThreshold) {
    onset += 1;
  }

  if (onset >= length) {
    return null;
  }

  let tail = length - 1;

  while (tail > onset && Math.abs(data[tail]) < tailThreshold) {
    tail -= 1;
  }

  const offset = Math.max(0, onset / rate - PRE_ROLL);
  const end = Math.min(buffer.duration, (tail + 1) / rate + TAIL_PAD);

  return { offset, duration: end - offset };
}

/** Проигрывает вырезанный из записи щелчок. */
function playSample(context, sample, pitch) {
  const now = context.currentTime;
  const duration = sample.duration / pitch;

  const source = context.createBufferSource();
  source.buffer = sample.buffer;
  source.playbackRate.value = pitch;

  const gain = context.createGain();
  gain.gain.setValueAtTime(SOUND_LEVEL, now);
  gain.gain.setValueAtTime(SOUND_LEVEL, now + Math.max(0, duration - FADE_OUT));
  gain.gain.linearRampToValueAtTime(0, now + duration);

  source.connect(gain).connect(context.destination);
  source.start(now, sample.offset, sample.duration);
  source.stop(now + duration + 0.01);
}

/** Шумовая «искра» контакта — яркая и очень короткая. */
function playContactSpark(context, now, pitch, output) {
  const noise = context.createBufferSource();
  noise.buffer = getNoiseBuffer(context);

  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = CLICK_HIGHPASS * pitch;

  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = CLICK_BAND * pitch;
  band.Q.value = CLICK_BAND_Q;

  const gain = context.createGain();
  gain.gain.setValueAtTime(CLICK_LEVEL, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + CLICK_DECAY);

  noise.connect(highpass).connect(band).connect(gain).connect(output);
  noise.start(now);
  noise.stop(now + NOISE_SECONDS + 0.005);
}

/** Металлический «звон» контакта: две несоизмеримые высокие синусоиды. */
function playRing(context, now, pitch, output) {
  for (const partial of RING_PARTIALS) {
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.value = RING_BASE * partial.ratio * pitch;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(RING_LEVEL * partial.level, now + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + RING_DECAY);

    oscillator.connect(gain).connect(output);
    oscillator.start(now);
    oscillator.stop(now + RING_DECAY + 0.01);
  }
}

/** Низкий «толчок» корпуса — только чтобы щелчок не был совсем без тела. */
function playThump(context, now, pitch, output) {
  const oscillator = context.createOscillator();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(200 * pitch, now);
  oscillator.frequency.exponentialRampToValueAtTime(
    135 * pitch,
    now + THUMP_DECAY,
  );

  const gain = context.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(THUMP_LEVEL, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + THUMP_DECAY);

  oscillator.connect(gain).connect(output);
  oscillator.start(now);
  oscillator.stop(now + THUMP_DECAY + 0.01);
}

/** Запасной синтезированный щелчок — если запись недоступна. */
function playSynthClick(context, pitch) {
  const now = context.currentTime;

  // Общая шина с той же фоновой громкостью, что и у записи
  const output = context.createGain();
  output.gain.value = SOUND_LEVEL;

  playContactSpark(context, now, pitch, output);
  playRing(context, now, pitch, output);
  playThump(context, now, pitch, output);

  output.connect(context.destination);
}

/**
 * Проигрывает щелчок выключателя.
 *
 * @param {'on' | 'off'} [kind] — включение звучит чуть выше, выключение — ниже.
 */
export function playSwitchClick(kind = "on") {
  try {
    const context = getAudioContext();

    if (!context) {
      return;
    }

    if (context.state === "suspended") {
      context.resume();
    }

    const pitch = kind === "off" ? PITCH_OFF : PITCH_ON;

    if (clickSample) {
      playSample(context, clickSample, pitch);

      return;
    }

    downloadSound().then(async (bytes) => {
      try {
        if (!bytes) {
          playSynthClick(context, pitch);

          return;
        }

        // decodeAudioData забирает ArrayBuffer себе, поэтому декодируем копию
        const buffer = await context.decodeAudioData(bytes.slice(0));
        const range = findClickRange(buffer);

        if (!range) {
          playSynthClick(context, pitch);

          return;
        }

        clickSample = { buffer, ...range };
        playSample(context, clickSample, pitch);
      } catch {
        playSynthClick(context, pitch);
      }
    });
  } catch {
    /* звук — необязательное украшение: без Web Audio просто молчим */
  }
}
