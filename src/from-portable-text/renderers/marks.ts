import {uriLooksSafe} from '@portabletext/toolkit'
import type {TypedObject} from '@portabletext/types'
import {escapeImageAndLinkTitle} from '../../escape'
import {EM_CLOSE, EM_OPEN, STRONG_CLOSE, STRONG_OPEN} from '../resolve-emphasis'
import type {PortableTextMarkRenderer} from '../types'

/**
 * Writes `_children_`.
 *
 * Whether `_` can open and close emphasis depends on the characters
 * around the mark, which a mark renderer never sees: `_` does not flank
 * inside a word, so `foo_bar_baz` is literal text. When this renderer and
 * `DefaultStrongRenderer` are both in place, the conversion emits
 * placeholders here and picks `_` or `*` for each mark once the whole
 * line is known (see `resolveEmphasis`), so an intraword `em` comes out
 * as `foo*bar*baz`. Replacing either renderer turns that off and the
 * delimiters this function writes are used as they are.
 *
 * @public
 */
export const DefaultEmRenderer: PortableTextMarkRenderer = ({children}) =>
  `_${children}_`

/**
 * Writes `**children**`, the only spelling of `strong` that flanks inside
 * a word. See `DefaultEmRenderer` for how the conversion picks the
 * delimiters around it.
 *
 * @public
 */
export const DefaultStrongRenderer: PortableTextMarkRenderer = ({children}) =>
  `**${children}**`

/**
 * The delimiter placeholders the conversion substitutes for the default
 * `em` and `strong` renderers while a block's inline text is being built.
 * Not exported from the package: a consumer's own renderer writes its own
 * delimiters and is never rewritten.
 */
export const PlaceholderEmRenderer: PortableTextMarkRenderer = ({children}) =>
  `${EM_OPEN}${children}${EM_CLOSE}`

export const PlaceholderStrongRenderer: PortableTextMarkRenderer = ({
  children,
}) => `${STRONG_OPEN}${children}${STRONG_CLOSE}`

/**
 * Renders a `code` decorator from the raw span text, bypassing the escaped
 * `children`: code content is verbatim, never markdown syntax. The
 * backtick fence is widened past the longest run of backticks already in
 * the text (CommonMark: the fence must be longer than any run it encloses).
 *
 * A space is padded on each side when the content starts or ends with a
 * backtick, so the fence and the content's own backtick never merge into
 * one run, and also when the content starts and ends with a space and
 * isn't all whitespace (`text.trim() !== ''`; an all-space code span has
 * nothing else for CommonMark's strip rule to leave behind, so padding it
 * would only add visible spaces), because CommonMark itself would
 * otherwise strip one such space per side on reparse; the padding
 * pre-compensates for that strip.
 *
 * @public
 */
export const DefaultCodeRenderer: PortableTextMarkRenderer = ({text}) =>
  wrapInCodeSpan(text)

export function wrapInCodeSpan(text: string): string {
  const fence = '`'.repeat(longestBacktickRun(text) + 1)
  const touchesBacktick = text.startsWith('`') || text.endsWith('`')
  const wouldBeStripped =
    text.startsWith(' ') && text.endsWith(' ') && text.trim() !== ''
  const padding = touchesBacktick || wouldBeStripped ? ' ' : ''
  return `${fence}${padding}${text}${padding}${fence}`
}

function longestBacktickRun(text: string): number {
  let longest = 0
  for (const run of text.match(/`+/g) ?? []) {
    longest = Math.max(longest, run.length)
  }
  return longest
}

/**
 * @public
 */
export const DefaultUnderlineRenderer: PortableTextMarkRenderer = ({
  children,
}) => `<u>${children}</u>`

/**
 * @public
 */
export const DefaultStrikeThroughRenderer: PortableTextMarkRenderer = ({
  children,
}) => `~~${children}~~`

interface DefaultLink extends TypedObject {
  _type: 'link'
  href: string
  title: string | undefined
}

/**
 * @public
 */
export const DefaultLinkRenderer: PortableTextMarkRenderer<DefaultLink> = ({
  children,
  value,
}) => {
  const href = value?.href || ''
  const title = value?.title || ''
  const looksSafe = uriLooksSafe(href)

  if (looksSafe) {
    // Check if the URL looks like an HTML injection attempt
    // If it has quotes AND angle brackets, or other suspicious patterns, encode more aggressively
    const looksLikeInjection = /["'][^"']*[<>]|[<>][^<>]*["']/.test(href)

    if (looksLikeInjection) {
      // Encode all special characters that could be used for injection
      const encodedHref = href.replace(/["<>() ]/g, (char) => {
        return `%${char.charCodeAt(0).toString(16).toUpperCase()}`
      })
      return `[${children}](${encodedHref})`
    }

    // For normal URLs, don't encode parentheses - Markdown handles balanced parens fine
    return `[${children}](${href}${title ? ` "${escapeImageAndLinkTitle(title)}"` : ''})`
  }

  // Return children without link when URL is unsafe
  return children
}

/**
 * @public
 */
export const DefaultUnknownMarkRenderer: PortableTextMarkRenderer = ({
  children,
}) => {
  return children
}
