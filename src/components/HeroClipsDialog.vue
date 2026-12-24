<script setup>
import { computed, nextTick, ref, watch } from "vue";
import Dialog from "primevue/dialog";
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import { useConfirm } from "primevue/useconfirm";
import { useSiteContent } from "../composables/useSiteContent";
import {
  HERO_BUTTONS_CONTENT_KEY,
  MAX_CLIP_TITLE,
  MAX_HERO_CLIPS,
  clipLinkOf,
  clipTitleOf,
  getByPath,
  normalizeHeroClips,
} from "../config/content";
import { parseTwitchClipLink } from "../utils/twitch";

/**
 * Редактор списка Twitch-клипов для виджета.
 *
 * Владелец вставляет ссылки на клипы — по одной в строке списка. Строки
 * пронумерованы и покрашены зеброй, чтобы при правке было видно, где какой
 * клип: Enter добавляет строку ниже, вставка многострочного списка из
 * буфера разбивается на строки, перетаскивание за ручку меняет порядок.
 * Ссылка не переносится на вторую строку — длинная обрезается многоточием,
 * а при фокусе поле прокручивается по горизонтали.
 *
 * Строка принимает только полную ссылку Twitch на клип: «asdas» и голый код
 * клипа без https:// сразу подсвечиваются как ошибка и сохранить не дают —
 * никакой автосборки ссылки из мусора.
 *
 * У каждого клипа может быть своё название — необязательная подпись мелким
 * шрифтом над полем со ссылкой, как лейбл. Пока названия нет, в поле стоит
 * подсказка «Дать название»: строка не выглядит пустой, а написанное название
 * отличается от подсказки контрастом. В настройках клип хранится парой
 * { url, title }.
 *
 * Список хранится JSON-массивом: `hero.clips` (общий для главной и страницы
 * фильмов) или `itemClips.<id>` (свой у каждой игры/фильма). Ключ и лимит
 * задаются пропсами. Пустой список — виджета на сайте нет.
 */
const props = defineProps({
  // Ключ настройки: 'hero.clips' или 'itemClips.<id записи>'
  contentKey: { type: String, default: `${HERO_BUTTONS_CONTENT_KEY}.clips` },
  // Сколько ссылок можно сохранить
  limit: { type: Number, default: MAX_HERO_CLIPS },
  // Заголовок окна
  header: { type: String, default: "Ссылки на клипы" },
});

const visible = defineModel({ type: Boolean, default: false });
const emit = defineEmits(["saved", "cleared"]);

const { content, save, reset, saving } = useSiteContent();
const confirm = useConfirm();

const stored = computed(() => {
  const list = getByPath(content.value, props.contentKey);
  return Array.isArray(list) ? list : [];
});

// Строки редактора: { id, url, title }. id нужен для :key и фокуса — по
// индексу нельзя, строки переставляются перетаскиванием.
const rows = ref([]);
const error = ref("");
let rowSeq = 0;

function makeRow(url = "", title = "") {
  rowSeq += 1;
  return { id: rowSeq, url, title };
}

/**
 * Живой разбор строк: пустая, не ссылка на клип, дубль. Дублем считается
 * повтор той же ссылки ниже по списку — первая строка остаётся рабочей.
 * Название на разбор не влияет: оно необязательное и в лимит не входит.
 */
const rowStates = computed(() => {
  const seen = new Set();

  return rows.value.map((row, index) => {
    const text = row.url.trim();
    const title = row.title.trim();
    const slug = text ? parseTwitchClipLink(text) : "";
    const invalid = Boolean(text) && !slug;
    let duplicate = false;

    if (slug) {
      if (seen.has(slug)) duplicate = true;
      else seen.add(slug);
    }

    return { index, text, title, slug, invalid, duplicate };
  });
});

// Заполненные строки и занимают лимит: пустые строки в счёт не идут
const filledCount = computed(() => rowStates.value.filter((row) => row.text).length);
const canAddRow = computed(() => filledCount.value < props.limit);
const overLimit = computed(() => filledCount.value > props.limit);

// Строки заполнены, но это не ссылка на клип: их подсвечивает рамка, а счётчик
// нужен только чтобы не дать сохранить список
const invalidCount = computed(
  () => rowStates.value.filter((row) => row.invalid).length
);
const duplicateNumbers = computed(() =>
  rowStates.value.filter((row) => row.duplicate).map((row) => row.index + 1)
);

// Уникальные slug без обрезки: нужно, чтобы поймать «больше лимита» до сохранения
const uniqueSlugs = computed(() => {
  const seen = new Set();

  for (const row of rowStates.value) {
    if (row.slug) seen.add(row.slug);
  }

  return [...seen];
});

const normalized = computed(() =>
  normalizeHeroClips(
    rowStates.value
      .filter((row) => row.slug)
      .map((row) => ({ url: row.text, title: row.title })),
    props.limit
  )
);

// --- Фокус: поля строк ищем по id строки, а не по индексу ---
const inputs = new Map();

function setInputRef(id, el) {
  if (el) inputs.set(id, el);
  else inputs.delete(id);
}

function focusRow(id, caret = "end") {
  nextTick(() => {
    const component = inputs.get(id);
    const el = component?.$el ?? component;
    if (!el || typeof el.focus !== "function") return;

    el.focus();
    if (caret === "end" && typeof el.setSelectionRange === "function") {
      const end = String(el.value ?? "").length;
      el.setSelectionRange(end, end);
    }
  });
}

function loadDraft() {
  error.value = "";
  resetRowDrag();

  // Настройки хранят пары { url, title }; старые списки — просто строки
  const list = stored.value.map((item) =>
    makeRow(clipLinkOf(item), clipTitleOf(item))
  );
  rows.value = list.length ? list : [makeRow()];
}

watch(visible, (open) => {
  if (open) loadDraft();
  else resetRowDrag();
});

// Любая правка списка делает прежний текст ошибки неактуальным
watch(
  rows,
  () => {
    if (error.value) error.value = "";
  },
  { deep: true }
);

/** Вставить пустую строку на позицию at — по Enter или кнопкой «Добавить клип» */
function insertRow(at) {
  if (saving.value || !canAddRow.value) return;

  const row = makeRow();
  const list = [...rows.value];
  list.splice(at, 0, row);
  rows.value = list;
  focusRow(row.id);
}

function addRow() {
  insertRow(rows.value.length);
}

function onRowEnter(index) {
  const row = rows.value[index];
  // В последней пустой строке Enter ничего не делает: пустые строки не плодим
  if (!row || (!row.url.trim() && index === rows.value.length - 1)) return;
  insertRow(index + 1);
}

// focus = "same" — курсор в строку, вставшую на место удалённой (крестик),
// focus = "prev" — в предыдущую (Backspace в пустой строке).
function removeRow(index, focus = "same") {
  if (saving.value) return;

  const list = [...rows.value];

  // Единственную строку не удаляем, а очищаем: без строк редактор пустой
  if (list.length <= 1) {
    if (list[0]) {
      list[0].url = "";
      list[0].title = "";
    }
    return;
  }

  list.splice(index, 1);
  rows.value = list;

  const target =
    focus === "prev"
      ? list[Math.max(0, index - 1)]
      : list[index] ?? list[index - 1];
  if (target) focusRow(target.id);
}

function onRowBackspace(index, event) {
  const row = rows.value[index];
  // Строку с названием не удаляем: название уже написали, стирать его Backspace-ом жалко
  if (!row || row.url || row.title.trim() || rows.value.length <= 1) return;

  event.preventDefault();
  removeRow(index, "prev");
}

/**
 * Вставка из буфера: одна ссылка вставляется как обычно, а многострочный
 * список (старый сценарий «вставил пачку ссылок») разбивается на строки —
 * пустую строку заменяет, к заполненной добавляется после неё.
 */
function onRowPaste(index, event) {
  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (!/\r?\n/.test(text)) return;

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return;

  event.preventDefault();

  const list = [...rows.value];
  const inserted = lines.map((line) => makeRow(line));
  const empty = !list[index]?.url.trim();

  if (empty) list.splice(index, 1, ...inserted);
  else list.splice(index + 1, 0, ...inserted);

  rows.value = list;
  focusRow(inserted[inserted.length - 1].id);
}

/**
 * Порядок строк меняется перетаскиванием за ручку слева (как кнопки в hero):
 * HTML5 drag&drop — мышь/трекпад, на тач-экранах переноса нет. Индикатор —
 * полоска над или под строкой, смотря по тому, в какой половине курсор.
 */
const dragIndex = ref(-1);
const dropIndex = ref(-1);
const dropAfter = ref(false);

function isDropTarget(index) {
  return dragIndex.value >= 0 && dropIndex.value === index && index !== dragIndex.value;
}

function resetRowDrag() {
  dragIndex.value = -1;
  dropIndex.value = -1;
  dropAfter.value = false;
}

function onRowDragStart(index, event) {
  if (saving.value) {
    event.preventDefault();
    return;
  }

  dragIndex.value = index;
  dropIndex.value = -1;
  dropAfter.value = false;
  // Firefox без setData перетаскивание не начинает
  event.dataTransfer?.setData("text/plain", String(index + 1));
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onRowDragOver(index, event) {
  if (dragIndex.value < 0) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";

  // Своя же строка целью не бывает: бросок на себя порядок не меняет
  if (index === dragIndex.value) {
    dropIndex.value = -1;
    dropAfter.value = false;
    return;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  dropIndex.value = index;
  dropAfter.value = event.clientY > rect.top + rect.height / 2;
}

/** Курсор ушёл со строк (зазор между ними) — гасим индикатор */
function onRowsDragOver(event) {
  if (dragIndex.value < 0) return;
  const row = event.target instanceof Element ? event.target.closest(".clips-dialog__row") : null;
  if (row) return;
  dropIndex.value = -1;
  dropAfter.value = false;
}

function onRowDrop(index, event) {
  if (dragIndex.value < 0) return;
  event.preventDefault();

  const from = dragIndex.value;
  const after = dropAfter.value;
  resetRowDrag();

  if (index === from) return;

  // После изъятия перетаскиваемой строки цель ниже сдвигается на одну
  let to = after ? index + 1 : index;
  if (index > from) to -= 1;
  if (to === from) return;
  moveRow(from, to);
}

function moveRow(from, to) {
  const list = [...rows.value];
  const current = list[from];
  if (!current) return;

  list.splice(from, 1);
  list.splice(to, 0, current);
  rows.value = list;
}

async function submit() {
  error.value = "";

  if (invalidCount.value) {
    error.value = `Нужна полная ссылка вида https://clips.twitch.tv/… или https://www.twitch.tv/<канал>/clip/…`;
    return;
  }
  if (overLimit.value) {
    error.value = `Можно не больше ${props.limit} клипов — сейчас ${filledCount.value}`;
    return;
  }

  try {
    await save({ [props.contentKey]: normalized.value });
    emit("saved", normalized.value.length);
    visible.value = false;
  } catch (err) {
    error.value = err?.message ?? "Не удалось сохранить клипы";
  }
}

/**
 * «Очистить всё» удаляет все сохранённые ссылки без возврата — сначала спрашиваем.
 * Само удаление делает clear() только после подтверждения.
 */
function askClear() {
  confirm.require({
    header: "Очистить все клипы?",
    message: `Все сохранённые клипы (${stored.value.length}) будут удалены — вернуть их будет нельзя.`,
    icon: "pi pi-exclamation-triangle",
    rejectProps: { label: "Отмена", severity: "secondary", outlined: true },
    acceptProps: { label: "Очистить всё", severity: "danger" },
    accept: () => clear()
  });
}

async function clear() {
  error.value = "";

  try {
    await reset(props.contentKey);
    emit("cleared");
    visible.value = false;
  } catch (err) {
    error.value = err?.message ?? "Не удалось очистить клипы";
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    :header="header"
    modal
    :draggable="false"
    :dismissable-mask="!saving"
    :style="{ width: 'min(560px, 94vw)' }"
  >
    <div class="clips-dialog">
      <div class="clips-dialog__field">
        <div
          class="clips-dialog__list"
          :class="{ 'clips-dialog__list--dragging': dragIndex >= 0 }"
          @dragover="onRowsDragOver"
        >
          <div
            v-for="(row, index) in rows"
            :key="row.id"
            class="clips-dialog__row"
            :class="{
              'clips-dialog__row--invalid': rowStates[index]?.invalid,
              'clips-dialog__row--duplicate': rowStates[index]?.duplicate,
              'clips-dialog__row--dragging': dragIndex === index,
              'clips-dialog__row--drop-before': isDropTarget(index) && !dropAfter,
              'clips-dialog__row--drop-after': isDropTarget(index) && dropAfter
            }"
            @dragover="onRowDragOver(index, $event)"
            @drop="onRowDrop(index, $event)"
          >
            <span class="clips-dialog__num">{{ index + 1 }}</span>

            <span
              class="clips-dialog__handle"
              :class="{ 'clips-dialog__handle--disabled': saving }"
              :draggable="!saving"
              aria-hidden="true"
              @dragstart="onRowDragStart(index, $event)"
              @dragend="resetRowDrag"
            >
              <i class="pi pi-bars" />
            </span>

            <div class="clips-dialog__fields">
              <!-- Название клипа: необязательная подпись-лейбл над ссылкой.
                   Пока названия нет, в поле стоит подсказка «Дать название» —
                   строка не выглядит пустой -->
              <InputText
                v-model="row.title"
                class="clips-dialog__title"
                :class="{ 'clips-dialog__title--filled': rowStates[index]?.title }"
                size="small"
                autocomplete="off"
                :maxlength="MAX_CLIP_TITLE"
                placeholder="Дать название"
                :aria-label="`Название клипа ${index + 1}`"
                :disabled="saving"
                @keydown.enter.prevent="onRowEnter(index)"
              />

              <InputText
                :ref="(el) => setInputRef(row.id, el)"
                v-model="row.url"
                class="clips-dialog__input"
                size="small"
                spellcheck="false"
                autocomplete="off"
                placeholder="https://clips.twitch.tv/…"
                :aria-label="`Ссылка на клип ${index + 1}`"
                :disabled="saving"
                @keydown.enter.prevent="onRowEnter(index)"
                @keydown.backspace="onRowBackspace(index, $event)"
                @paste="onRowPaste(index, $event)"
              />
            </div>

            <button
              type="button"
              class="clips-dialog__remove"
              :aria-label="`Убрать клип ${index + 1}`"
              :disabled="saving"
              @click="removeRow(index)"
            >
              <i class="pi pi-times" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div class="clips-dialog__toolbar">
          <Button
            label="Добавить клип"
            icon="pi pi-plus"
            size="small"
            text
            :disabled="saving || !canAddRow"
            @click="addRow"
          />
        </div>
      </div>

      <div class="clips-dialog__summary">
        <span v-if="invalidCount" class="clips-dialog__error">
          Есть строки без ссылки на клип
        </span>
        <span v-else-if="overLimit" class="clips-dialog__error">
          Заполнено {{ filledCount }} строк — можно не больше {{ limit }}
        </span>
        <span v-else class="muted">
          Распознано клипов: {{ uniqueSlugs.length }} из {{ limit }}
          <template v-if="duplicateNumbers.length">
            · повторы: {{ duplicateNumbers.join(", ") }}
          </template>
        </span>
      </div>

      <small v-if="error" class="clips-dialog__error">{{ error }}</small>

      <div class="clips-dialog__actions">
        <Button
          v-if="stored.length"
          label="Очистить всё"
          icon="pi pi-trash"
          text
          severity="danger"
          :disabled="saving"
          @click="askClear"
        />
        <span class="spacer" />
        <Button
          label="Отмена"
          text
          severity="secondary"
          :disabled="saving"
          @click="visible = false"
        />
        <Button label="Сохранить" :loading="saving" @click="submit" />
      </div>
    </div>
  </Dialog>
</template>

<style scoped>
.clips-dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.clips-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.clips-dialog__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: min(46vh, 360px);
  overflow-y: auto;
  padding: 2px 4px 2px 2px;
}

.clips-dialog__list--dragging {
  user-select: none;
}

.clips-dialog__row {
  position: relative;
  display: grid;
  grid-template-columns: 18px 16px minmax(0, 1fr) 26px;
  align-items: center;
  gap: 6px;
  padding: 3px 4px;
  border-radius: 8px;
  transition: background 0.15s ease, opacity 0.15s ease;
}

/* Зебра: на длинном списке глаз не теряет, где какая строка. Оба ряда со своим
   оттенком акцента — без «пустых» строк на фоне диалога */
.clips-dialog__row:nth-child(odd) {
  background: color-mix(in srgb, var(--app-accent) 6%, transparent);
}

.clips-dialog__row:nth-child(even) {
  background: color-mix(in srgb, var(--app-accent) 14%, transparent);
}

.clips-dialog__row--dragging {
  opacity: 0.45;
}

.clips-dialog__row--invalid {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, #ef5b5b 65%, transparent);
}

.clips-dialog__row--duplicate {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, #e0a63c 65%, transparent);
}

/* Индикатор места вставки при перетаскивании — как у кнопок в hero */
.clips-dialog__row--drop-before::before,
.clips-dialog__row--drop-after::after {
  content: "";
  position: absolute;
  left: 2px;
  right: 2px;
  height: 3px;
  border-radius: 999px;
  background: var(--app-accent);
  pointer-events: none;
}

.clips-dialog__row--drop-before::before {
  top: -4px;
}

.clips-dialog__row--drop-after::after {
  bottom: -4px;
}

.clips-dialog__num {
  color: var(--app-text-muted);
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
  user-select: none;
}

.clips-dialog__handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--app-text-muted);
  font-size: 0.78rem;
  cursor: grab;
  touch-action: none;
}

.clips-dialog__handle:active {
  cursor: grabbing;
  color: var(--app-accent);
}

.clips-dialog__handle--disabled {
  opacity: 0.4;
  cursor: default;
}

.clips-dialog__input {
  width: 100%;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.82rem;
  text-overflow: ellipsis;
}

/* Название и ссылка одной колонкой: название — мелкий лейбл над полем */
.clips-dialog__fields {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

/* Своя, «лейбловая» внешность вместо рамки формы: селекторы с .clips-dialog__row
   перебивают стили InputText из темы PrimeVue */
.clips-dialog__row .clips-dialog__title {
  width: 100%;
  min-width: 0;
  height: 18px;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: none;
  color: var(--app-text-muted);
  font-size: 0.72rem;
  line-height: 18px;
  text-overflow: ellipsis;
  transition: background 0.15s ease, color 0.15s ease;
}

/* Пустое название показывает подсказку «Дать название» — строка не выглядит пустой */
.clips-dialog__row .clips-dialog__title::placeholder {
  color: var(--app-text-muted);
  opacity: 0.7;
}

/* Написанное название — уже подпись, а не подсказка: контрастнее плейсхолдера */
.clips-dialog__row .clips-dialog__title--filled {
  color: color-mix(in srgb, var(--app-text) 80%, var(--app-text-muted));
}

.clips-dialog__row .clips-dialog__title:focus {
  background: color-mix(in srgb, var(--app-text) 8%, transparent);
  box-shadow: none;
  color: var(--app-text);
  outline: none;
}

.clips-dialog__remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--app-text-muted);
  font-size: 0.72rem;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.clips-dialog__remove:hover:not(:disabled),
.clips-dialog__remove:focus-visible {
  background: color-mix(in srgb, #ef5b5b 14%, transparent);
  color: #ef5b5b;
}

.clips-dialog__remove:disabled {
  opacity: 0.4;
  cursor: default;
}

.clips-dialog__toolbar {
  display: flex;
  align-items: center;
}

.clips-dialog__summary {
  font-size: 0.84rem;
}

.clips-dialog__error {
  color: #ef5b5b;
  font-size: 0.82rem;
}

.clips-dialog__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
</style>
