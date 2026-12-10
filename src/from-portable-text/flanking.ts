/**
 * CommonMark's left/right-flanking rules (spec 6.2) and the `*`/`_`
 * open/close restrictions built on top of them, shared by the two places
 * that need them: the plain-text escaper, which neutralizes `*`/`_` runs
 * in a span's own text, and the emphasis renderer, which picks the
 * delimiter a decorator is written with.
 */

/**
 * markdown-it's own emphasis-flanking rule classifies a delimiter's
 * neighbor as punctuation using Unicode's `P` (Punctuation) and `S`
 * (Symbol) categories, not just ASCII: an emoji, an em dash, or a CJK
 * character flanks a `*`/`_` run exactly like an ASCII punctuation
 * character does, so testing ASCII alone would misjudge a delimiter next
 * to non-ASCII text. Matched against one full code point at a time (a
 * surrogate pair for an astral character like an emoji), never a lone
 * UTF-16 code unit, which the category classes never match.
 */
const UNICODE_PUNCTUATION_OR_SYMBOL = /^(?:\p{P}|\p{S})$/u

/**
 * `undefined` stands for the start or the end of the line, which
 * CommonMark treats as whitespace for flanking purposes.
 */
function isWhitespace(char: string | undefined): boolean {
  return char === undefined || /\s/.test(char)
}

function isPunctuation(char: string | undefined): boolean {
  return char !== undefined && UNICODE_PUNCTUATION_OR_SYMBOL.test(char)
}

/**
 * The full code point sitting immediately before `index`: two UTF-16 code
 * units for an astral character (eg an emoji) whose low surrogate lands at
 * `index - 1`, one otherwise.
 */
export function codePointBefore(
  text: string,
  index: number,
): string | undefined {
  if (index <= 0) {
    return undefined
  }
  if (
    index >= 2 &&
    isLowSurrogate(text[index - 1]) &&
    isHighSurrogate(text[index - 2])
  ) {
    return text.slice(index - 2, index)
  }
  return text[index - 1]
}

/**
 * The full code point sitting immediately at `index`: two UTF-16 code units
 * for an astral character whose high surrogate lands at `index`, one
 * otherwise.
 */
export function codePointAt(text: string, index: number): string | undefined {
  if (index >= text.length) {
    return undefined
  }
  if (isHighSurrogate(text[index]) && isLowSurrogate(text[index + 1])) {
    return text.slice(index, index + 2)
  }
  return text[index]
}

function isHighSurrogate(char: string | undefined): boolean {
  if (char === undefined) {
    return false
  }
  const code = char.charCodeAt(0)
  return code >= 0xd800 && code <= 0xdbff
}

function isLowSurrogate(char: string | undefined): boolean {
  if (char === undefined) {
    return false
  }
  const code = char.charCodeAt(0)
  return code >= 0xdc00 && code <= 0xdfff
}

function isLeftFlanking(
  before: string | undefined,
  after: string | undefined,
): boolean {
  if (isWhitespace(after)) {
    return false
  }
  return !isPunctuation(after) || isWhitespace(before) || isPunctuation(before)
}

function isRightFlanking(
  before: string | undefined,
  after: string | undefined,
): boolean {
  if (isWhitespace(before)) {
    return false
  }
  return !isPunctuation(before) || isWhitespace(after) || isPunctuation(after)
}

/**
 * Whether a run of `char` with these neighbors can open emphasis. A `_`
 * run that is both left- and right-flanking only opens when punctuation
 * precedes it, which is why `_` cannot open inside a word while `*` can.
 */
export function canOpenDelimiter(
  char: '*' | '_',
  before: string | undefined,
  after: string | undefined,
): boolean {
  const leftFlanking = isLeftFlanking(before, after)
  if (char === '*') {
    return leftFlanking
  }
  return (
    leftFlanking && (!isRightFlanking(before, after) || isPunctuation(before))
  )
}

/**
 * Whether a run of `char` with these neighbors can close emphasis, the
 * mirror of `canOpenDelimiter`.
 */
export function canCloseDelimiter(
  char: '*' | '_',
  before: string | undefined,
  after: string | undefined,
): boolean {
  const rightFlanking = isRightFlanking(before, after)
  if (char === '*') {
    return rightFlanking
  }
  return (
    rightFlanking && (!isLeftFlanking(before, after) || isPunctuation(after))
  )
}
