import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'

/**
 * Чек-листы: «- [ ] пункт» и «- [x] пункт».
 * markdown-it такого не умеет, поэтому подменяем маркер на span-квадратик
 * до рендера. Классы стилизуются в base.css (.md-task).
 */
function taskListPlugin(mdInstance) {
  mdInstance.core.ruler.after('inline', 'task-list', (state) => {
    const tokens = state.tokens

    for (let index = 2; index < tokens.length; index += 1) {
      const inline = tokens[index]
      if (inline.type !== 'inline') continue
      if (tokens[index - 1].type !== 'paragraph_open') continue
      if (tokens[index - 2].type !== 'list_item_open') continue

      const children = inline.children
      if (!children?.length || children[0].type !== 'text') continue

      const match = /^\[([ xX])\]\s+/.exec(children[0].content)
      if (!match) continue

      children[0].content = children[0].content.slice(match[0].length)

      const marker = new state.Token('html_inline', '', 0)
      const done = match[1].toLowerCase() === 'x'
      marker.content = `<span class="md-task${done ? ' md-task--done' : ''}"></span>`
      children.unshift(marker)
    }
  })
}

/**
 * Подчёркивание: ++текст++.
 * Закрывающие «++» не считаются разметкой, если сразу за ними идёт слово
 * или плюс — поэтому «C++» и «A++B++C» остаются обычным текстом.
 */
function underlinePlugin(mdInstance) {
  mdInstance.inline.ruler.before('emphasis', 'underline', (state, silent) => {
    const { src, pos } = state
    if (src.charCodeAt(pos) !== 0x2b || src.charCodeAt(pos + 1) !== 0x2b) return false

    let end = pos + 2
    while (end < src.length - 1) {
      if (src.charCodeAt(end) === 0x2b && src.charCodeAt(end + 1) === 0x2b) break
      end += 1
    }
    if (end >= src.length - 1) return false

    const content = src.slice(pos + 2, end)
    if (!content.trim() || /^\s|\s$/.test(content)) return false

    // За «++» не должно идти слово или ещё один плюс: иначе это «C++» / «a++b»
    if (/[0-9A-Za-zА-Яа-яЁё_+]/.test(src.charAt(end + 2))) return false

    if (!silent) {
      const inner = state.md.parseInline(content, state.env)[0]
      state.push('u_open', 'u', 1)
      for (const child of inner?.children ?? []) {
        child.level = 0
        state.tokens.push(child)
      }
      state.push('u_close', 'u', -1)
    }

    state.pos = end + 2
    return true
  })
}

/**
 * Символы, на которых останавливается встроенное правило text из markdown-it 15.
 * Сюда добавлен «|» (124), чтобы inline-правило ниже могло распознавать ||спойлер||.
 * Это копия isTerminatorChar из markdown-it; при обновлении библиотеки список
 * нужно сверить с node_modules/markdown-it/dist/markdown-it.mjs.
 */
const TEXT_TERMINATORS = new Set([
  10, 33, 35, 36, 37, 38, 42, 43, 45, 58, 60, 61, 62, 64, 91, 92, 93, 94,
  95, 96, 123, 124, 125, 126
])

function textWithSpoiler(state, silent) {
  let pos = state.pos

  while (pos < state.posMax && !TEXT_TERMINATORS.has(state.src.charCodeAt(pos))) {
    pos += 1
  }
  if (pos === state.pos) return false

  if (!silent) state.pending += state.src.slice(state.pos, pos)
  state.pos = pos
  return true
}

/** Нечётное число обратных слэшей перед символом = символ экранирован. */
function isEscaped(src, pos) {
  let backslashes = 0

  for (let index = pos - 1; index >= 0 && src.charCodeAt(index) === 0x5c; index -= 1) {
    backslashes += 1
  }
  return backslashes % 2 === 1
}

/**
 * Спойлер: ||текст||.
 *
 * Внутри работает обычная строчная разметка: ||**жирный** и [ссылка](…)||.
 * HTML рендерится как span.md-spoiler; клик/таймер живут в MarkdownText.vue.
 *
 * Без замены text-rule правило не срабатывало бы: markdown-it не считает «|»
 * терминатором и встроенный text съедал бы || вместе с текстом.
 */
function spoilerPlugin(mdInstance) {
  mdInstance.inline.ruler.at('text', textWithSpoiler)

  mdInstance.inline.ruler.before('emphasis', 'spoiler', (state, silent) => {
    const { src, pos, posMax } = state
    if (src.charCodeAt(pos) !== 0x7c || src.charCodeAt(pos + 1) !== 0x7c) return false
    if (isEscaped(src, pos)) return false

    let end = pos + 2
    while (end < posMax - 1) {
      if (
        src.charCodeAt(end) === 0x7c &&
        src.charCodeAt(end + 1) === 0x7c &&
        !isEscaped(src, end)
      ) {
        break
      }
      end += 1
    }
    if (end >= posMax - 1) return false

    const content = src.slice(pos + 2, end)
    if (!content.trim()) return false

    if (!silent) {
      const open = state.push('spoiler_open', 'span', 1)
      open.attrSet('class', 'md-spoiler')
      open.attrSet('role', 'button')
      open.attrSet('tabindex', '0')
      open.attrSet('aria-expanded', 'false')
      open.attrSet('title', 'Показать спойлер')

      const inner = state.md.parseInline(content, state.env)[0]
      for (const child of inner?.children ?? []) {
        child.level = 0
        state.tokens.push(child)
      }

      state.push('spoiler_close', 'span', -1)
    }

    state.pos = end + 2
    return true
  })
}

/**
 * Markdown для отзывов «Как проходил».
 *
 * html: false — сырой HTML в тексте не исполняется (markdown-it его экранирует),
 * DOMPurify — вторая страховка перед v-html.
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: false
})
  .use(taskListPlugin)
  .use(underlinePlugin)
  .use(spoilerPlugin)

const renderToken = (tokens, index, options, _env, self) => self.renderToken(tokens, index, options)
const defaultLinkOpen = md.renderer.rules.link_open || renderToken

// Внешние ссылки открываются в новой вкладке
md.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const href = tokens[index].attrGet('href') ?? ''

  if (/^https?:\/\//i.test(href)) {
    tokens[index].attrSet('target', '_blank')
    tokens[index].attrSet('rel', 'noopener noreferrer')
  }

  return defaultLinkOpen(tokens, index, options, env, self)
}

const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'strong',
    'b',
    'em',
    'i',
    's',
    'del',
    'u',
    'span',
    'ul',
    'ol',
    'li',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'blockquote',
    'code',
    'pre',
    'a',
    'hr'
  ],
  ALLOWED_ATTR: ['href', 'title', 'target', 'rel', 'class', 'role', 'tabindex', 'aria-expanded']
}

/** Markdown → безопасный HTML (для v-html). */
export function renderMarkdown(text = '') {
  if (!text) return ''
  return DOMPurify.sanitize(md.render(String(text)), PURIFY_CONFIG)
}
