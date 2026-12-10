import type {TypedObject} from '@portabletext/types'
import {
  canCloseDelimiter,
  canOpenDelimiter,
  codePointAt,
  codePointBefore,
} from './flanking'

/**
 * Placeholders the default `em` and `strong` renderers write instead of
 * their delimiters, so the delimiter characters can be chosen once the
 * whole line is known. A delimiter's neighbors decide whether CommonMark
 * lets it open or close (spec 6.2), and a mark renderer only ever sees
 * its own children, never what sits on either side of them.
 *
 * They are control characters, which no Markdown construct can produce,
 * and every one of them is replaced before the rendered block leaves
 * `resolveEmphasis`. Text carrying one of them literally would be
 * indistinguishable from a placeholder, so the scan below verifies that
 * what it found is exactly what the renderers emitted and falls back to
 * the unconditional `_`/`**` spelling when it isn't.
 */
export const EM_OPEN = '\u0011'
export const EM_CLOSE = '\u0012'
export const STRONG_OPEN = '\u0013'
export const STRONG_CLOSE = '\u0014'

/** The spelling a mark's two delimiters are written with. */
type Spelling = '_' | '*' | '**'

const DEFAULT_SPELLING = {em: '_', strong: '**'} as const

/**
 * `em` can be written `_` or `*`, and only `*` flanks inside a word. A
 * `strong` has no such choice: `__` is restricted exactly where `_` is,
 * so `**` is both the default and the only candidate.
 */
const SPELLINGS: Record<EmphasisKind, ReadonlyArray<Spelling>> = {
  em: ['_', '*'],
  strong: ['**'],
}

type EmphasisKind = 'em' | 'strong'

/**
 * One rendered `em` or `strong`, in the order the opening placeholders
 * appear in the rendered text. `node` is the marks-tree span the
 * degradation report names when the mark turns out to be unwritable.
 */
export interface EmphasisMark {
  node: TypedObject
  kind: EmphasisKind
  /** The decorator name this mark was registered under, for the report. */
  markType: string
}

interface Slot {
  /** Index into the mark list this delimiter belongs to. */
  mark: number
  role: 'open' | 'close'
  /** Index of the placeholder in the rendered text. */
  at: number
}

export interface ResolvedEmphasis {
  text: string
  /** Marks whose delimiters cannot open or close where they landed. */
  unwritable: Array<EmphasisMark>
}

/**
 * Replaces every delimiter placeholder in a rendered block's inline text
 * with the delimiter characters CommonMark reads there.
 *
 * Each mark starts at its established spelling (`_`, `**`), which keeps
 * output that already round-trips byte-identical. When a delimiter cannot
 * open or close against its neighbors, one `em` at a time is respelled
 * with `*`, keeping the respelling that leaves fewest marks unreadable.
 * An `em` written `*` next to a `**` merges into a single `***` run, which
 * is how an intraword `em` inside a `strong` becomes readable at all, so a
 * respelling can fix a `strong` as well as the `em` it is applied to.
 *
 * Whatever is left over is written in its default spelling and returned in
 * `unwritable`: the delimiters are still there, as literal text, but the
 * surrounding characters leave no delimiter that CommonMark would pair.
 */
export function resolveEmphasis(
  text: string,
  marks: ReadonlyArray<EmphasisMark>,
): ResolvedEmphasis {
  if (marks.length === 0) {
    return {text: stripPlaceholders(text), unwritable: []}
  }

  const slots = scanSlots(text, marks)
  if (slots === undefined) {
    return {text: stripPlaceholders(text), unwritable: []}
  }

  const spellings: Array<Spelling> = marks.map(
    (mark) => DEFAULT_SPELLING[mark.kind],
  )
  let unsatisfied = findUnsatisfied(text, slots, spellings)

  // Each mark is respelled at most once, so the search cannot run longer
  // than the mark count, and every round either strictly improves the
  // result or stops.
  while (unsatisfied.size > 0) {
    let best: {mark: number; unsatisfied: Set<number>} | undefined
    for (let mark = 0; mark < marks.length; mark++) {
      const alternative = SPELLINGS[marks[mark]!.kind][1]
      if (alternative === undefined || spellings[mark] === alternative) {
        continue
      }
      const candidate = [...spellings]
      candidate[mark] = alternative
      const result = findUnsatisfied(text, slots, candidate)
      if (
        result.size < unsatisfied.size &&
        (best === undefined || result.size < best.unsatisfied.size)
      ) {
        best = {mark, unsatisfied: result}
      }
    }
    if (best === undefined) {
      break
    }
    spellings[best.mark] = SPELLINGS[marks[best.mark]!.kind][1]!
    unsatisfied = best.unsatisfied
  }

  // A mark that stays unreadable is written the way it always was, so the
  // delimiters a reader sees in the text are the familiar ones.
  for (const mark of unsatisfied) {
    spellings[mark] = DEFAULT_SPELLING[marks[mark]!.kind]
  }

  return {
    text: substitute(text, slots, spellings).text,
    unwritable: [...unsatisfied].sort((a, b) => a - b).map((i) => marks[i]!),
  }
}

/**
 * Pairs the placeholders in `text` with `marks`. Returns `undefined` when
 * what is in the text is not what the renderers emitted - a custom
 * renderer that dropped, duplicated or reordered its children, or a span
 * whose own text carries one of the placeholder characters - in which
 * case no choice can be trusted and the default spelling stands.
 */
function scanSlots(
  text: string,
  marks: ReadonlyArray<EmphasisMark>,
): Array<Slot> | undefined {
  const slots: Array<Slot> = []
  const open: Array<number> = []
  let next = 0

  for (let index = 0; index < text.length; index++) {
    const char = text[index]!
    if (char < EM_OPEN || char > STRONG_CLOSE) {
      continue
    }
    const isOpen = char === EM_OPEN || char === STRONG_OPEN
    const kind: EmphasisKind =
      char === EM_OPEN || char === EM_CLOSE ? 'em' : 'strong'

    if (isOpen) {
      if (marks[next]?.kind !== kind) {
        return undefined
      }
      slots.push({mark: next, role: 'open', at: index})
      open.push(next)
      next++
      continue
    }

    const mark = open.pop()
    if (mark === undefined || marks[mark]!.kind !== kind) {
      return undefined
    }
    slots.push({mark, role: 'close', at: index})
  }

  return open.length === 0 && next === marks.length ? slots : undefined
}

/**
 * The marks whose opening delimiter cannot open, or whose closing
 * delimiter cannot close, once `spellings` is written out.
 */
function findUnsatisfied(
  text: string,
  slots: ReadonlyArray<Slot>,
  spellings: ReadonlyArray<Spelling>,
): Set<number> {
  const {text: candidate, positions} = substitute(text, slots, spellings)
  const isDelimiter = markDelimiterCharacters(candidate)
  const unsatisfied = new Set<number>()
  const runByMark = new Map<number, Array<{start: number; end: number}>>()

  slots.forEach((slot, index) => {
    const at = positions[index]!
    const char = spellings[slot.mark]![0] as '*' | '_'
    const run = delimiterRun(candidate, isDelimiter, at, char)
    const before = codePointBefore(candidate, run.start)
    const after = codePointAt(candidate, run.end)
    const usable =
      (slot.role === 'open'
        ? canOpenDelimiter(char, before, after)
        : canCloseDelimiter(char, before, after)) &&
      !blockedByStrikethrough(char, before, after)
    if (!usable) {
      unsatisfied.add(slot.mark)
    }
    runByMark.set(slot.mark, [...(runByMark.get(slot.mark) ?? []), run])
  })

  // A mark with no text between its delimiters has them land in one run,
  // and a run never pairs with itself however well it flanks: `x__y` is
  // literal text, not an empty `em`.
  for (const [mark, runs] of runByMark) {
    const [open, close] = runs
    if (open && close && open.start === close.start && open.end === close.end) {
      unsatisfied.add(mark)
    }
  }

  return unsatisfied
}

/**
 * GFM's strikethrough extension consumes a `~` run before the emphasis
 * pass runs, and a `_` run touching one is left unparsed even though
 * CommonMark's flanking rules alone would pair it: GitHub renders
 * `~~a~~_b_` with the underscores literal, but `~~a~~*b*` with the `em`.
 * A `*` run is unaffected, so this only ever pushes an `em` towards the
 * spelling that does work.
 */
function blockedByStrikethrough(
  char: '*' | '_',
  before: string | undefined,
  after: string | undefined,
): boolean {
  return char === '_' && (before === '~' || after === '~')
}

/** Writes `spellings` into `text` and reports where each slot landed. */
function substitute(
  text: string,
  slots: ReadonlyArray<Slot>,
  spellings: ReadonlyArray<Spelling>,
): {text: string; positions: Array<number>} {
  const positions: Array<number> = []
  let out = ''
  let read = 0

  slots.forEach((slot) => {
    out += text.slice(read, slot.at)
    positions.push(out.length)
    out += spellings[slot.mark]
    read = slot.at + 1
  })
  out += text.slice(read)

  return {text: out, positions}
}

/**
 * Which `*`/`_` characters in the rendered text are delimiter characters
 * at all. A backslash-escaped one is a literal, so it neither joins a run
 * nor splits one; it counts as an ordinary punctuation neighbor, the same
 * way CommonMark reads it.
 */
function markDelimiterCharacters(text: string): Array<boolean> {
  const isDelimiter = new Array<boolean>(text.length).fill(false)
  let escaped = false

  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '*' || char === '_') {
      isDelimiter[index] = true
    }
  }

  return isDelimiter
}

/**
 * The maximal run of `char` around `at`, the unit CommonMark's flanking
 * rules apply to: adjacent delimiters of the same character - two marks
 * meeting, or a literal the text brought along - are one run, and the
 * run's neighbors, not the individual delimiter's, decide whether it can
 * open or close.
 */
function delimiterRun(
  text: string,
  isDelimiter: ReadonlyArray<boolean>,
  at: number,
  char: '*' | '_',
): {start: number; end: number} {
  let start = at
  while (start > 0 && isDelimiter[start - 1] && text[start - 1] === char) {
    start--
  }
  let end = at
  while (end < text.length && isDelimiter[end] && text[end] === char) {
    end++
  }
  return {start, end}
}

/** The unconditional spelling, for text no choice can be trusted over. */
function stripPlaceholders(text: string): string {
  let out = ''
  for (const char of text) {
    if (char === EM_OPEN || char === EM_CLOSE) {
      out += '_'
    } else if (char === STRONG_OPEN || char === STRONG_CLOSE) {
      out += '**'
    } else {
      out += char
    }
  }
  return out
}
