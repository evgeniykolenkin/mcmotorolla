import { transliterate } from './slugify'

/**
 * Поиск по каталогу «на слух».
 *
 * Названия игр и фильмов часто английские, а спрашивают по-русски: «секиро»,
 * «хадес», «скайрим». Поэтому запрос и названия сравниваются в двух видах —
 * как есть и в латинице (та же таблица транслитерации, что у слагов).
 *
 * Уровни совпадения (меньше — выше в выдаче):
 *   1 — прямой текст: название, жанр, вердикт, категория (как было раньше);
 *   2 — латинская форма названия или slug; аббревиатура слов («гта» → gtav);
 *   3 — нечёткое слово: одна буква разницы и та же первая буква
 *       («скайрим» → skayrim ≈ skyrim, «дум» → dum ≈ doom) или вхождение
 *       фонетической формы слова («ка» → kairn, «кибер» → kiberpunk);
 *   4 — вхождение только согласного скелета («панк» → kbrpnk, «майн» →
 *       mnkrft) или однобуквенный скелет в коротком запросе («май» → m).
 */

const MIN_FUZZY_WORD = 2
const MIN_NEAR_WORD = 3
const MIN_ACRONYM_QUERY = 2
const MIN_PHONETIC_FORM = 2
const MIN_PHONETIC_KEY = 2

/** Нижний регистр, ё→е, знаки → пробелы, пробелы схлопнуты. */
export function normalizeSearchText(value = '') {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Нормализованный текст в латинице: «Скайрим» → «skayrim». */
export function latinSearchText(value = '') {
  return transliterate(normalizeSearchText(value))
}

/** Первые буквы слов: «grand theft auto v» → «gtav». */
function buildAcronym(latinText) {
  return latinText
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
}

/**
 * Предвычисленный «стог» для одной записи каталога: транслитерацию,
 * аббревиатуру и фонетические ключи считаем один раз, а не на каждое
 * нажатие клавиши.
 */
export function buildSearchEntry(item = {}) {
  const text = normalizeSearchText(
    [item.title, item.genre, item.verdict, item.category].filter(Boolean).join(' ')
  )
  const latinTitle = latinSearchText(item.title)
  const acronym = buildAcronym(latinTitle)
  const latinWords = latinTitle.split(' ').filter(Boolean)
  // аббревиатура — тоже «слово»: «гта 5» находит grand theft auto v
  const words = acronym ? [...latinWords, acronym] : latinWords

  return {
    text,
    latin: [latinTitle, latinSearchText(item.slug)].filter(Boolean).join(' '),
    acronym,
    words,
    forms: words.map((word) => phoneticForm(word)),
    keys: words.map((word) => phoneticKey(word))
  }
}

/** Убирает удвоенные буквы: «doom» → «dom». */
function collapseRepeats(word) {
  let result = ''
  for (const char of word) {
    if (result[result.length - 1] !== char) result += char
  }
  return result
}

/** Правила английской орфографии для фонетической формы и ключа. */
const PHONETIC_RULES = [
  [/ph/g, 'f'],
  [/ck/g, 'k'],
  [/th/g, 't'],
  [/wh/g, 'v'],
  [/x/g, 'ks'],
  [/[cq]/g, 'k'],
  [/w/g, 'v'],
  [/y/g, 'i']
]

const VOWELS = /[aeiou]/g

/**
 * Фонетическая форма латинского слова: длина та же, гласные на месте,
 * но английская орфография приведена к звучанию. «cairn» → kairn,
 * «cyberpunk» → kiberpunk, «phantom» → fantom, «witcher» → vitkher.
 */
export function phoneticForm(word = '') {
  let form = collapseRepeats(String(word ?? '').toLowerCase())
  for (const [pattern, replacement] of PHONETIC_RULES) {
    form = form.replace(pattern, replacement)
  }
  return form
}

/**
 * Согласный скелет слова: фонетическая форма без гласных.
 * «каирн» и «cairn» → krn; «витчер» и «witcher» → vtkhr;
 * «фантом» и «phantom» → fntm; «иксбокс» и «xbox» → ksbks.
 */
export function phoneticKey(word = '') {
  return phoneticForm(word).replace(VOWELS, '')
}

/** Слова различаются не больше чем на одну букву (замена, вставка, удаление). */
function nearWords(a, b) {
  if (!a || !b || a[0] !== b[0]) return false
  if (Math.abs(a.length - b.length) > 1) return false

  if (a.length === b.length) {
    let mismatches = 0
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) {
        mismatches += 1
        if (mismatches > 1) return false
      }
    }
    return true
  }

  const [long, short] = a.length > b.length ? [a, b] : [b, a]
  let longIndex = 0
  let shortIndex = 0
  let skipped = false

  while (longIndex < long.length && shortIndex < short.length) {
    if (long[longIndex] === short[shortIndex]) {
      longIndex += 1
      shortIndex += 1
      continue
    }
    if (skipped) return false
    skipped = true
    longIndex += 1
  }

  return true
}

/**
 * Нечёткое равенство слов: одна буква разницы. Удвоение букв не в счёт —
 * «дум» (`dum`) и «doom» (`dom` после схлопывания) отличаются одной буквой.
 */
function isNearWord(a, b) {
  if (!a || !b) return false
  if (nearWords(a, b)) return true
  return nearWords(collapseRepeats(a), collapseRepeats(b))
}

/** Тир 3: латинское вхождение, нечёткое слово, фонетическая форма или ключ. */
function hasWordMatch(words, forms, keys, query) {
  const queryForm = phoneticForm(query)
  const queryKey = phoneticKey(query)
  const checkNear = query.length >= MIN_NEAR_WORD
  const checkForm = queryForm.length >= MIN_PHONETIC_FORM
  const checkKey = queryKey.length >= MIN_PHONETIC_KEY

  return words.some((word, index) => {
    // латинское вхождение в любом месте слова: «сек» → sekiro, «рим» → skyrim
    if (word.includes(query)) return true
    // целое слово с точностью до буквы: «дум» ≈ doom, «скайрим» ≈ skyrim
    if (checkNear && isNearWord(word, query)) return true
    // вхождение фонетической формы: «ка» → kairn, «кибер» → kiberpunk
    if (checkForm && forms[index].includes(queryForm)) return true
    // то же слово по согласному скелету: «киберпанк» → kbrpnk = cyberpunk
    return checkKey && keys[index] === queryKey
  })
}

/** Тир 4: только согласный скелет — вхождение или однобуквенный префикс. */
function hasKeyMatch(keys, query) {
  const queryKey = phoneticKey(query)
  if (!queryKey) return false
  if (queryKey.length >= MIN_PHONETIC_KEY) {
    return keys.some((key) => key.includes(queryKey))
  }
  // один согласный в коротком запросе: «май» находит слова на m
  return queryKey.length === 1 && keys.some((key) => key.startsWith(queryKey))
}

/**
 * Уровень совпадения запроса с записью: 1 — прямой текст, 2 — латиница или
 * аббревиатура, 3 — нечёткое слово или фонетическая форма, 4 — только
 * согласный скелет; null — не совпало.
 */
export function searchTier(entry, query) {
  const normalized = normalizeSearchText(query)
  if (!normalized) return null

  if (entry.text.includes(normalized)) return 1

  const latinQuery = latinSearchText(query)
  if (!latinQuery) return null

  if (entry.latin.includes(latinQuery)) return 2
  if (latinQuery.length >= MIN_ACRONYM_QUERY && entry.acronym.includes(latinQuery)) return 2

  const queryWords = latinQuery
    .split(' ')
    .filter((word) => word.length >= MIN_FUZZY_WORD)
  if (!queryWords.length) return null

  const forms = entry.forms ?? entry.words.map((word) => phoneticForm(word))
  const keys = entry.keys ?? entry.words.map((word) => phoneticKey(word))
  if (queryWords.some((word) => hasWordMatch(entry.words, forms, keys, word))) return 3
  if (queryWords.some((word) => hasKeyMatch(keys, word))) return 4

  return null
}
