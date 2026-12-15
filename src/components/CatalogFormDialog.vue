<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import AutoComplete from 'primevue/autocomplete'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import Select from 'primevue/select'
import InputNumber from 'primevue/inputnumber'
import Checkbox from 'primevue/checkbox'
import DatePicker from 'primevue/datepicker'
import ToggleSwitch from 'primevue/toggleswitch'
import Message from 'primevue/message'
import RatingInput from './RatingInput.vue'
import MarkdownText from './MarkdownText.vue'
import { useCatalog } from '../composables/useCatalog'
import { getMetadata, searchMetadata } from '../services/metadataClient'
import { importCover, isExternalCover, isUploadAvailable, removeImage } from '../services/mediaRepo'
import { lookupKinopoiskId } from '../services/kinopoiskClient'
import { fromIsoDate, toIsoDate } from '../utils/format'
import { imageSrc } from '../utils/imageSrc'
import { kinopoiskFilmUrl, parseKinopoiskId } from '../utils/kinopoisk'

const visible = defineModel({ type: Boolean, default: false })
const props = defineProps({
  catalog: { type: Object, required: true },
  item: { type: Object, default: null }
})
const emit = defineEmits(['saved'])

const { save } = useCatalog(props.catalog)

const emptyForm = () => ({
  id: null,
  title: '',
  coverUrl: '',
  category: props.catalog.category.default,
  genre: '',
  rating: 8,
  duration: null,
  finishedAt: new Date(),
  dateUnknown: false,
  verdict: '',
  review: '',
  status: 'completed',
  published: true,
  releaseYear: null,
  externalId: null,
  kinopoiskId: null
})

const form = reactive(emptyForm())
const saving = ref(false)

/** Поле «Кинопоиск» показываем только там, где колонка объявлена в конфиге (фильмы). */
const kinopoiskEnabled = computed(() => Boolean(props.catalog.columns?.kinopoiskId))

const kinopoiskAuto = ref(false)
const kinopoiskBusy = ref(false)

/**
 * Принимает и голый ID, и ссылку с kinopoisk.ru: вставленная ссылка сразу
 * превращается в число, поэтому в БД всегда уходит целое или null.
 */
const kinopoiskModel = computed({
  get: () => (form.kinopoiskId ? String(form.kinopoiskId) : ''),
  set: (value) => {
    form.kinopoiskId = parseKinopoiskId(value)
    // ввели вручную — это уже не «определено автоматически»
    kinopoiskAuto.value = false
  }
})

/** Ссылка на страницу фильма — для кнопки «Проверить» под полем. */
const kinopoiskPreview = computed(() =>
  form.kinopoiskId ? kinopoiskFilmUrl(form.kinopoiskId) : ''
)

/**
 * Ищет Kinopoisk id по TMDB id и подставляет в поле: владельцу не нужно
 * открывать Кинопоиск и копировать число. Ответ отдаёт /api/kinopoisk
 * (Wikidata). Ошибки не показываем — без id кнопка на странице фильма
 * ведёт на поиск по названию и году.
 */
let kinopoiskRequest = 0

async function fillKinopoiskId(tmdbId) {
  if (!kinopoiskEnabled.value) return

  const id = Number(tmdbId)
  if (!Number.isInteger(id) || id <= 0) return
  if (form.kinopoiskId) return

  const ticket = ++kinopoiskRequest
  kinopoiskBusy.value = true

  try {
    const found = await lookupKinopoiskId(id)
    // пока ждали, могли выбрать другой фильм — чужой id не подставляем
    if (ticket !== kinopoiskRequest) return
    if (Number(form.externalId) !== id) return

    if (found) {
      form.kinopoiskId = found
      kinopoiskAuto.value = true
    }
  } finally {
    if (ticket === kinopoiskRequest) kinopoiskBusy.value = false
  }
}

const errors = reactive({
  title: '',
  rating: '',
  releaseYear: '',
  duration: '',
  general: ''
})

// --- Markdown в поле отзыва -------------------------------------------------
const mdMode = ref('edit')
const mdHelpOpen = ref(false)
const MD_HELP = [
  { syntax: '# Заголовок', example: '# Заголовок', note: 'заголовок 1 уровня' },
  { syntax: '## Подзаголовок', example: '## Подзаголовок', note: 'заголовок 2 уровня' },
  { syntax: '### Мелкий', example: '### Мелкий заголовок', note: 'заголовок 3 уровня' },
  {
    syntax: '#### … ######',
    example: '#### Четвёртый\n##### Пятый\n###### Шестой',
    note: 'уровни 4–6 — ещё мельче'
  },
  { syntax: '**жирный**', example: '**жирный**', note: 'жирный текст' },
  { syntax: '*курсив*', example: '*курсив*', note: 'курсив' },
  { syntax: '~~зачёркнутый~~', example: '~~зачёркнутый~~', note: 'зачёркивание' },
  { syntax: '++подчёркнутый++', example: '++подчёркнутый++', note: 'подчёркивание' },
  {
    syntax: '||спойлер||',
    example: '||секрет||',
    note: 'скрытый текст — нажмите, чтобы показать (скроется через 5 с)'
  },
  { syntax: '`код`', example: '`код`', note: 'код в строке' },
  { syntax: '- пункт', example: '- пункт\n- ещё пункт', note: 'маркированный список' },
  { syntax: '1. пункт', example: '1. первый\n2. второй', note: 'нумерованный список' },
  {
    syntax: '  - вложенный',
    example: '- пункт\n  - вложенный',
    note: 'вложенность — отступ в 2 пробела'
  },
  {
    syntax: '- [ ] дело',
    example: '- [ ] не пройдено\n- [x] пройдено',
    note: 'чек-лист: [ ] и [x]'
  },
  { syntax: '> цитата', example: '> цитата', note: 'цитата' },
  { syntax: '[текст](https://…)', example: '[текст](https://example.com)', note: 'ссылка' },
  {
    syntax: 'https://…',
    example: 'https://example.com',
    note: 'просто ссылка — станет кликабельной'
  },
  { syntax: '---', example: '---', note: 'разделитель' },
  { syntax: '\\*', example: '\\*не курсив\\*', note: 'показать символ без разметки' }
]

/** AutoComplete при выборе опции отдаёт объект — приводим к строке названия. */
const titleModel = computed({
  get: () => form.title,
  set: (value) => {
    form.title = typeof value === 'string' ? value : String(value?.name ?? '')
  }
})

// --- Автозаполнение из Steam / TMDB ----------------------------------------
const suggestions = ref([])
const metadataBusy = ref(false)
const metadataError = ref('')
const coverFailed = ref(false)
let searchController = null
let detailsController = null
let lastQuery = ''

/**
 * Панель подсказок рендерится в body, и без ограничения её ширину диктуют
 * длинные названия — она растягивается на весь экран. Поэтому меряем ширину
 * поля и отдаём её в overlayStyle: панель = инпут.
 */
const titleField = ref(null)
const titleOverlayStyle = ref({})
let titleWidthObserver = null

function measureTitleWidth() {
  const width = titleField.value?.clientWidth ?? 0
  if (width > 0) titleOverlayStyle.value = { width: `${width}px` }
}

function startTitleWidthTracking() {
  nextTick(() => {
    measureTitleWidth()

    if (titleWidthObserver || !titleField.value || typeof ResizeObserver === 'undefined') return
    titleWidthObserver = new ResizeObserver(measureTitleWidth)
    titleWidthObserver.observe(titleField.value)
  })
}

function stopTitleWidthTracking() {
  titleWidthObserver?.disconnect()
  titleWidthObserver = null
}

onBeforeUnmount(stopTitleWidthTracking)

const isEdit = computed(() => Boolean(props.item?.id))
const dialogHeader = computed(() =>
  isEdit.value ? props.catalog.form.editTitle : props.catalog.form.createTitle
)

function resetErrors() {
  Object.assign(errors, {
    title: '',
    rating: '',
    releaseYear: '',
    duration: '',
    general: ''
  })
}

/** Поиск по мере ввода: min 2 символа, PrimeVue сам дебаунсит (delay=350). */
async function onSearchMetadata(event) {
  const query = String(event?.query ?? '').trim()
  if (query.length < 2) {
    suggestions.value = []
    return
  }
  if (query === lastQuery) return
  lastQuery = query

  searchController?.abort()
  searchController = new AbortController()
  const controller = searchController

  try {
    const results = await searchMetadata(props.catalog.metadata.provider, query, {
      signal: controller.signal
    })
    if (!controller.signal.aborted) suggestions.value = results
  } catch (error) {
    if (error?.name === 'AbortError') return
    suggestions.value = []
    lastQuery = ''
    metadataError.value = props.catalog.metadata.unavailable
  }
}

/** Выбор подсказки: подтягиваем обложку, жанр, год и (для фильма) режиссёра. */
async function onPickMetadata(event) {
  const picked = event?.value
  if (!picked?.id) return

  form.title = picked.name
  metadataError.value = ''
  metadataBusy.value = true

  detailsController?.abort()
  detailsController = new AbortController()
  const controller = detailsController

  try {
    const metadata = await getMetadata(props.catalog.metadata.provider, picked.id, {
      signal: controller.signal
    })
    if (controller.signal.aborted) return

    form.title = metadata.title || picked.name
    form.coverUrl = metadata.coverUrl || ''
    if (metadata.genre) form.genre = metadata.genre
    if (metadata.releaseYear) form.releaseYear = metadata.releaseYear
    if (metadata.duration) form.duration = metadata.duration
    if (metadata.category) form.category = metadata.category
    form.externalId = metadata.externalId
    // выбрали другой фильм — старый id Кинопоиска к нему уже не относится;
    // новый подставится сам, не ждём его: поля TMDB уже заполнены выше
    if (kinopoiskEnabled.value) {
      form.kinopoiskId = null
      kinopoiskAuto.value = false
      fillKinopoiskId(metadata.externalId)
    }
    coverFailed.value = false
  } catch (error) {
    if (error?.name === 'AbortError') return
    metadataError.value = props.catalog.metadata.detailsError
  } finally {
    if (detailsController === controller) metadataBusy.value = false
  }
}

/**
 * Убирает только обложку. externalId (Steam appid / TMDB id) — отдельные
 * метаданные записи: по ним строится кнопка-ссылка на магазин, и при замене
 * картинки на свою она не должна исчезать.
 */
function clearCover() {
  form.coverUrl = ''
  coverFailed.value = false
}

function fillForm() {
  resetErrors()
  suggestions.value = []
  // старые ответы автоподстановки Кинопоиска больше не нужны
  kinopoiskRequest += 1
  kinopoiskBusy.value = false
  kinopoiskAuto.value = false
  metadataError.value = ''
  coverFailed.value = false
  lastQuery = ''
  mdMode.value = 'edit'
  mdHelpOpen.value = false

  if (!props.item) {
    Object.assign(form, emptyForm())
    return
  }

  const dateUnknown = !props.item.finishedAt

  Object.assign(form, {
    ...props.item,
    verdict: props.item.verdict ?? '',
    review: props.item.review ?? '',
    duration: props.item.duration ?? null,
    coverUrl:
      props.item.coverUrl && props.item.coverUrl !== 'null' ? props.item.coverUrl : '',
    releaseYear: props.item.releaseYear ?? null,
    externalId: props.item.externalId ?? null,
    kinopoiskId: props.item.kinopoiskId ?? null,
    finishedAt: dateUnknown ? null : fromIsoDate(props.item.finishedAt),
    dateUnknown
  })

  // у старой записи id Кинопоиска может не быть — подтянем по TMDB id
  if (kinopoiskEnabled.value && !form.kinopoiskId && form.externalId) {
    fillKinopoiskId(form.externalId)
  }
}

watch(visible, (open) => {
  if (open) fillForm()
})

watch(
  () => props.item,
  () => {
    if (visible.value) fillForm()
  }
)

function onDateUnknownChange(value) {
  form.dateUnknown = Boolean(value)
  if (!form.dateUnknown && !form.finishedAt) form.finishedAt = new Date()
}

function validate() {
  resetErrors()

  if (form.title.trim().length < 2) errors.title = 'Название — минимум 2 символа'

  const rating = Number(form.rating)
  if (!Number.isFinite(rating) || rating < 1 || rating > 10) {
    errors.rating = 'Оценка должна быть от 1 до 10'
  }

  if (form.releaseYear !== null && form.releaseYear !== undefined && form.releaseYear !== '') {
    const year = Number(form.releaseYear)
    if (!Number.isFinite(year) || year < 1888 || year > 2100) {
      errors.releaseYear = 'Год — от 1888 до 2100'
    }
  }

  if (form.duration !== null && form.duration !== undefined && form.duration !== '') {
    const duration = Number(form.duration)
    const { min, max } = props.catalog.duration.input
    if (!Number.isFinite(duration) || duration < min || duration > max) {
      errors.duration = `${props.catalog.duration.label} — от ${min} до ${max}`
    }
  }

  return !errors.title && !errors.rating && !errors.releaseYear && !errors.duration
}

/**
 * Внешняя афиша (TMDB) копируется в Supabase Storage при сохранении: так
 * картинка больше не зависит от доступности чужого CDN. Если скопировать
 * не удалось, сохраняем внешнюю ссылку — её отдаст прокси /api/image.
 * Возвращает адрес загруженного файла или ''.
 */
async function localizeCover() {
  if (!isUploadAvailable || !isExternalCover(form.coverUrl)) return ''

  try {
    const uploaded = await importCover(form.coverUrl)
    if (!uploaded?.url) return ''

    form.coverUrl = uploaded.url
    coverFailed.value = false
    return uploaded.url
  } catch (error) {
    console.warn('[cover] не удалось скопировать в Storage:', error?.message)
    return ''
  }
}

async function submit() {
  if (!validate()) return

  saving.value = true
  const previousCover = props.item?.coverUrl ?? ''
  const originalCover = form.coverUrl
  let uploadedCover = ''
  try {
    uploadedCover = await localizeCover()

    const { dateUnknown, ...payload } = form
    // у игр поля нет — не отправляем лишнюю колонку в payload
    if (!kinopoiskEnabled.value) delete payload.kinopoiskId
    const saved = await save({
      ...payload,
      finishedAt: dateUnknown ? null : toIsoDate(form.finishedAt) || null
    })

    // старый файл в Storage больше не нужен (для внешней ссылки — no-op)
    if (previousCover && previousCover !== saved.coverUrl) removeImage(previousCover)

    emit('saved', saved, isEdit.value)
    visible.value = false
  } catch (err) {
    // сохранение не удалось — свежая копия в Storage осталась бы бесхозной
    if (uploadedCover) {
      removeImage(uploadedCover)
      form.coverUrl = originalCover
    }
    errors.general = err?.message ?? 'Не удалось сохранить запись'
  } finally {
    saving.value = false
  }
}
</script>
<template>
  <Dialog
    v-model:visible="visible"
    :header="dialogHeader"
    modal
    :draggable="false"
    :dismissable-mask="!saving"
    :style="{ width: 'min(720px, 94vw)' }"
    @show="startTitleWidthTracking"
    @hide="stopTitleWidthTracking"
  >
    <form class="catalog-form" @submit.prevent="submit">
      <div ref="titleField" class="field field--full">
        <label for="catalog-title">{{ catalog.form.titleLabel }}</label>
        <AutoComplete
          v-model="titleModel"
          input-id="catalog-title"
          :suggestions="suggestions"
          :delay="350"
          :min-length="2"
          :loading="metadataBusy"
          :overlay-style="titleOverlayStyle"
          :invalid="Boolean(errors.title)"
          option-label="name"
          :placeholder="catalog.form.titlePlaceholder"
          fluid
          @complete="onSearchMetadata"
          @item-select="onPickMetadata"
        >
          <template #option="{ option }">
            <div class="metadata-option">
              <img
                v-if="option.image"
                :src="imageSrc(option.image)"
                alt=""
                class="metadata-option__image"
                loading="lazy"
              />
              <span class="metadata-option__name">{{ option.name }}</span>
              <span v-if="option.subtitle" class="metadata-option__score">
                {{ option.subtitle }}
              </span>
            </div>
          </template>
          <template #empty>
            <div class="metadata-empty muted">{{ catalog.metadata.empty }}</div>
          </template>
        </AutoComplete>
        <small class="field__hint muted">{{ catalog.metadata.hint }}</small>
        <small v-if="errors.title" class="field__error">{{ errors.title }}</small>
        <small v-if="metadataError" class="field__warn">{{ metadataError }}</small>
      </div>

      <div class="field field--full">
        <label>Оценка *</label>
        <RatingInput v-model="form.rating" />
        <small v-if="errors.rating" class="field__error">{{ errors.rating }}</small>
      </div>

      <div class="field">
        <label for="catalog-category">{{ catalog.category.label }}</label>
        <Select
          v-if="catalog.category.type === 'select'"
          id="catalog-category"
          v-model="form.category"
          :options="catalog.category.options"
          fluid
        />
        <InputText
          v-else
          id="catalog-category"
          v-model="form.category"
          :placeholder="catalog.category.label"
          fluid
        />
      </div>

      <div class="field">
        <label for="catalog-genre">Жанр</label>
        <InputText id="catalog-genre" v-model="form.genre" placeholder="Жанр" fluid />
      </div>

      <div class="field">
        <label for="catalog-year">Год выхода</label>
        <InputNumber
          id="catalog-year"
          v-model="form.releaseYear"
          :min="1888"
          :max="2100"
          :use-grouping="false"
          placeholder="—"
          fluid
        />
        <small v-if="errors.releaseYear" class="field__error">{{ errors.releaseYear }}</small>
      </div>

      <div v-if="kinopoiskEnabled" class="field">
        <label for="catalog-kinopoisk">{{ catalog.form.kinopoiskLabel }}</label>
        <InputText
          id="catalog-kinopoisk"
          v-model="kinopoiskModel"
          placeholder="Найдётся автоматически"
          fluid
        />
        <small v-if="form.kinopoiskId" class="field__hint muted">
          <template v-if="kinopoiskAuto">ID определён автоматически.</template>
          <template v-else>ID сохранён.</template>
          <a :href="kinopoiskPreview" target="_blank" rel="noopener">Проверить страницу ↗</a>
        </small>
        <small v-else-if="kinopoiskBusy" class="field__hint muted">
          Ищу фильм на Кинопоиске…
        </small>
        <small v-else class="field__hint muted">{{ catalog.form.kinopoiskHint }}</small>
      </div>

      <div class="field">
        <label for="catalog-duration">{{ catalog.duration.label }}</label>
        <InputNumber
          id="catalog-duration"
          v-model="form.duration"
          :min="catalog.duration.input.min"
          :max="catalog.duration.input.max"
          :max-fraction-digits="catalog.duration.input.maxFractionDigits"
          :placeholder="catalog.duration.placeholder"
          fluid
        />
        <small v-if="errors.duration" class="field__error">{{ errors.duration }}</small>
      </div>
      <div class="field">
        <label for="catalog-date">{{ catalog.date.label }}</label>
        <DatePicker
          id="catalog-date"
          v-model="form.finishedAt"
          date-format="dd.mm.yy"
          show-icon
          :manual-input="false"
          :disabled="form.dateUnknown"
          fluid
        />
        <div class="date-unknown">
          <Checkbox
            :model-value="form.dateUnknown"
            input-id="catalog-date-unknown"
            binary
            @update:model-value="onDateUnknownChange"
          />
          <label for="catalog-date-unknown">Не помню дату</label>
        </div>
      </div>

      <div class="field">
        <label for="catalog-status">Статус</label>
        <Select
          id="catalog-status"
          v-model="form.status"
          :options="catalog.statusOptions"
          option-label="label"
          option-value="value"
          fluid
        />
      </div>

      <div class="field field--full">
        <label for="catalog-cover">Обложка</label>
        <div class="cover-row">
          <div class="cover-preview" :class="{ 'cover-preview--empty': !form.coverUrl }">
            <img
              v-if="form.coverUrl && !coverFailed"
              :src="imageSrc(form.coverUrl)"
              :alt="form.title || catalog.form.coverAlt"
              class="cover-preview__image"
              @error="coverFailed = true"
            />
            <span v-else class="cover-preview__hint muted">
              {{ coverFailed ? 'не загрузилась' : 'нет обложки' }}
            </span>
          </div>
          <div class="cover-fields">
            <InputText
              id="catalog-cover"
              v-model="form.coverUrl"
              placeholder="https://… (необязательно)"
              fluid
            />
            <div class="cover-fields__actions">
              <small class="field__hint muted">
                {{
                  form.externalId
                    ? catalog.metadata.filledHint
                    : catalog.metadata.manualCoverHint
                }}
              </small>
              <Button
                v-if="form.coverUrl"
                type="button"
                label="Убрать"
                icon="pi pi-times"
                size="small"
                text
                severity="secondary"
                @click="clearCover"
              />
            </div>
          </div>
        </div>
      </div>

      <div class="field field--full">
        <label for="catalog-verdict">{{ catalog.labels.verdict }}</label>
        <InputText
          id="catalog-verdict"
          v-model="form.verdict"
          :placeholder="catalog.labels.verdictPlaceholder"
          fluid
        />
      </div>

      <div class="field field--full">
        <div class="review-head">
          <label for="catalog-review">{{ catalog.labels.review }}</label>
          <div class="review-head__tools">
            <button
              type="button"
              class="md-help__toggle"
              :aria-expanded="mdHelpOpen"
              aria-controls="md-help"
              aria-label="Как оформить текст"
              v-tooltip.top="'Как оформить текст'"
              @click="mdHelpOpen = !mdHelpOpen"
            >
              ?
            </button>
            <span class="review-tabs">
              <button
                type="button"
                :class="{ 'is-active': mdMode === 'edit' }"
                @click="mdMode = 'edit'"
              >
                Текст
              </button>
              <button
                type="button"
                :class="{ 'is-active': mdMode === 'preview' }"
                @click="mdMode = 'preview'"
              >
                Предпросмотр
              </button>
            </span>
          </div>
        </div>

        <div v-if="mdHelpOpen" id="md-help" class="md-help">
          <p class="md-help__intro muted">
            Markdown — простые символы для оформления. Пустая строка = новый абзац, одиночный
            Enter = перенос строки.
          </p>
          <p class="md-help__intro muted">
            Заголовков шесть уровней — по числу решёток в начале строки: чем больше решёток,
            тем мельче шрифт. # — самый крупный, ## — меньше, ### — ещё меньше и так до ######.
          </p>
          <ul class="md-help__list">
            <li v-for="item in MD_HELP" :key="item.syntax" class="md-help__row">
              <code class="md-help__syntax">{{ item.syntax }}</code>
              <div class="md-help__result">
                <MarkdownText :text="item.example" class="md-help__example" />
                <span class="md-help__note muted">{{ item.note }}</span>
              </div>
            </li>
          </ul>
        </div>

        <Textarea
          v-if="mdMode === 'edit'"
          id="catalog-review"
          v-model="form.review"
          rows="8"
          auto-resize
          :placeholder="catalog.labels.reviewPlaceholder"
          fluid
        />
        <div v-else class="review-preview">
          <MarkdownText v-if="form.review.trim()" :text="form.review" />
          <p v-else class="muted">Пока пусто — напишите текст во вкладке «Текст».</p>
        </div>

        <small class="field__hint muted">
          Кнопка «?» — полная шпаргалка с примерами, «Предпросмотр» покажет результат.
        </small>
      </div>


      <div class="field field--full switch-row">
        <ToggleSwitch v-model="form.published" input-id="catalog-published" />
        <label for="catalog-published">Опубликовано — видно всем посетителям</label>
      </div>

      <Message v-if="errors.general" severity="error" :closable="false" class="field--full">
        {{ errors.general }}
      </Message>

      <div class="form__footer field--full">
        <Button type="button" label="Отмена" text severity="secondary" @click="visible = false" />
        <Button
          type="submit"
          :label="isEdit ? catalog.form.submitEdit : catalog.form.submitCreate"
          icon="pi pi-check"
          :loading="saving"
        />
      </div>
    </form>
  </Dialog>
</template>



<style scoped src="../styles/catalog-form.css"></style>
