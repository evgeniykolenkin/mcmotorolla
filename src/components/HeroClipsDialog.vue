<script setup>
import { computed, ref, watch } from "vue";
import Dialog from "primevue/dialog";
import Button from "primevue/button";
import Textarea from "primevue/textarea";
import { useSiteContent } from "../composables/useSiteContent";
import {
  HERO_BUTTONS_CONTENT_KEY,
  MAX_HERO_CLIPS,
  getByPath,
  normalizeHeroClips,
} from "../config/content";
import { parseTwitchClipUrl } from "../utils/twitch";

/**
 * Редактор списка Twitch-клипов для виджета.
 *
 * Владелец вставляет ссылки на клипы — по одной в строке. Список хранится
 * JSON-массивом: `hero.clips` (общий для главной и страницы фильмов) или
 * `itemClips.<id>` (свой у каждой игры/фильма). Ключ и лимит задаются
 * пропсами. Пустой список — виджета на сайте нет.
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

const stored = computed(() => {
  const list = getByPath(content.value, props.contentKey);
  return Array.isArray(list) ? list : [];
});

const draft = ref("");
const error = ref("");

// Живой разбор строк: сколько ссылок распознано и какие строки не поняты
const parsed = computed(() => {
  const lines = draft.value.split(/\r?\n/);
  const valid = [];
  const invalidLines = [];

  lines.forEach((line, index) => {
    const text = line.trim();
    if (!text) return;
    if (parseTwitchClipUrl(text)) valid.push(text);
    else invalidLines.push(index + 1);
  });

  return { valid, invalidLines };
});

// Уникальные slug без обрезки: нужно, чтобы поймать «больше лимита» до сохранения
const uniqueSlugs = computed(() => {
  const seen = new Set();
  const result = [];

  for (const line of parsed.value.valid) {
    const slug = parseTwitchClipUrl(line);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    result.push(slug);
  }

  return result;
});

const normalized = computed(() => normalizeHeroClips(parsed.value.valid, props.limit));
const overLimit = computed(() => uniqueSlugs.value.length > props.limit);

function loadDraft() {
  error.value = "";
  draft.value = stored.value.join("\n");
}

watch(visible, (open) => {
  if (open) loadDraft();
});

async function submit() {
  const { invalidLines } = parsed.value;
  error.value = "";

  if (invalidLines.length) {
    error.value = `Не удалось распознать ссылки в строках: ${invalidLines.join(", ")}. Нужна ссылка вида https://clips.twitch.tv/…`;
    return;
  }
  if (overLimit.value) {
    error.value = `Можно не больше ${props.limit} клипов — сейчас ${uniqueSlugs.value.length}`;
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
    :style="{ width: 'min(520px, 94vw)' }"
  >
    <div class="clips-dialog">
      <div class="clips-dialog__field">
        <Textarea
          v-model="draft"
          aria-label="Ссылки на клипы"
          rows="6"
          auto-resize
          class="clips-dialog__textarea"
          placeholder="https://clips.twitch.tv/…&#10;https://www.twitch.tv/mcmotorolla/clip/…"
        />
        <small class="muted">
          По одной ссылке с новой строки, до {{ limit }} штук.
          Порядок строк = порядок в плеере.
        </small>
      </div>

      <div class="clips-dialog__summary">
        <span v-if="parsed.invalidLines.length" class="clips-dialog__error">
          Не распознаны строки: {{ parsed.invalidLines.join(", ") }}
        </span>
        <span v-else-if="overLimit" class="clips-dialog__error">
          Выбрано {{ uniqueSlugs.length }} — можно не больше
          {{ limit }}
        </span>
        <span v-else class="muted">
          Распознано клипов: {{ uniqueSlugs.length }} из {{ limit }}
        </span>
      </div>

      <small v-if="error" class="clips-dialog__error">{{ error }}</small>

      <div class="clips-dialog__actions">
        <Button
          v-if="stored.length"
          label="Очистить"
          icon="pi pi-trash"
          text
          severity="danger"
          :disabled="saving"
          @click="clear"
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
  gap: 6px;
}

.clips-dialog__textarea {
  width: 100%;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.82rem;
  line-height: 1.5;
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
