import type {PortableTextListItemRenderer} from '../types'

/**
 * What a task item with no content of its own puts after its checkbox. GFM
 * needs whitespace and then content after `[ ]` for the item to be a task,
 * so a bare `- [ ] ` reads back as a bullet holding the text `[ ]`; an empty
 * comment is content that renders as nothing.
 */
export const emptyTaskContent = '<!-- -->'

/**
 * Whether a task item's rendered content leaves nothing after the checkbox.
 * Markdown whitespace is not content, so `- [x]   ` and a lone hard break's
 * `- [x]   \n` read back as a bullet holding the text `[x]` just like a bare
 * `- [x]` does, and all three need the filler. A tab is whitespace here for
 * the same reason, while an escape (`&#9;`) or a non-breaking space is
 * content that renders as itself.
 */
export function isEmptyTaskContent(content: string | undefined): boolean {
  return /^[ \t\n\r]*$/.test(content ?? '')
}

/**
 * A task item that renders to nothing but a block-style marker: the reader
 * reads `> ` or `#{1,6} ` after a checkbox as the block's style, so this is
 * an empty task carrying one. Returns the content that keeps it empty, or
 * `undefined` when the item has content of its own.
 *
 * The marker alone will not do. GitHub renders `- [x] >` as a task whose
 * text is `>`, which is what a normal task holding that text is written as
 * (escaped, `- [x] \>`), so the empty-task comment goes after the marker to
 * tell the two apart. An escaped marker never matches here, and neither
 * does a run of seven hashes, both of which stay the item's text.
 *
 * The whole block has to render to nothing, not just its marker line. A
 * quoted block carries its `>` on every line, so a later line holding
 * words is content of its own, and the comment standing in for the marker
 * line would drop the hard break before them.
 */
export function emptyStyledTaskContent(
  content: string | undefined,
): string | undefined {
  const [markerLine = '', ...restLines] = (content ?? '').split('\n')
  const marker = markerLine.match(/^(>|#{1,6})[ \t]*$/)?.[1]

  if (marker === undefined) {
    return undefined
  }

  // A quoted block repeats its `>` on every line, so a later line of one
  // is empty when nothing but that `>` is on it.
  const restContent =
    marker === '>'
      ? restLines.map((line) => line.replace(/^>/, '')).join('\n')
      : restLines.join('\n')

  return isEmptyTaskContent(restContent)
    ? `${marker} ${emptyTaskContent}`
    : undefined
}

/**
 * @public
 */
export const DefaultListItemRenderer: PortableTextListItemRenderer = ({
  children,
  value,
  listIndex,
  listDepth,
}) => {
  const listStyle = value.listItem || 'bullet'
  const depth = listDepth ?? (value.level || 1) - 1
  const indent = '   '.repeat(depth)

  if (listStyle === 'number') {
    const marker = `${listIndex ?? 1}. `
    return `${indent}${marker}${indentContinuation(children, indent + ' '.repeat(marker.length), value.style === 'blockquote')}`
  }

  if (listStyle === 'task') {
    const checked =
      'checked' in value && typeof value.checked === 'boolean'
        ? value.checked
        : false
    const marker = checked ? '[x]' : '[ ]'
    // Only the marker line decides: `- [x]   \n  foo` is a bullet holding
    // `[x]` on GitHub, so a task whose first line is only a hard break's
    // trailing spaces needs the filler before it.
    const body = indentContinuation(
      value.style === 'blockquote' ? unquoteContinuation(children) : children,
      `${indent}  `,
      value.style === 'blockquote',
    )
    const content =
      emptyStyledTaskContent(children) ??
      (isEmptyTaskContent(children)
        ? emptyTaskContent
        : isEmptyTaskContent(body?.split('\n')[0])
          ? `${emptyTaskContent}${body}`
          : body)
    return `${indent}- ${marker} ${content}`
  }

  return `${indent}- ${indentContinuation(children, `${indent}  `, value.style === 'blockquote')}`
}

/**
 * In a quoted item every line after the first starts with `>`, which opens a
 * new blockquote outside the list unless it sits at the item's content column.
 * Other items rely on lazy continuation and are left as they are.
 */
function indentContinuation(
  children: string | undefined,
  contentIndent: string,
  quoted: boolean,
): string | undefined {
  if (!quoted || children === undefined) {
    return children
  }
  return children
    .split('\n')
    .map((line, index) =>
      index === 0 || line === '' ? line : `${contentIndent}${line}`,
    )
    .join('\n')
}

/**
 * GFM has no quoted task: the writer puts the style's `> ` after the checkbox,
 * where it is text in the task's paragraph. A `>` at the start of a later line
 * would open a real blockquote, so later lines go without it and stay lines
 * of the same paragraph. A line left blank would end the paragraph, so an
 * empty line before more text is written as a backslash break instead. Blank
 * lines at the end have nothing to hold in the paragraph and are dropped.
 */
function unquoteContinuation(children: string | undefined): string | undefined {
  if (children === undefined) {
    return undefined
  }
  const lines = children
    .split('\n')
    .map((line, index) => (index === 0 ? line : line.replace(/^> ?/, '')))
  while (lines.length > 1 && isBlankLine(lines.at(-1))) {
    lines.pop()
  }
  return lines
    .map((line, index) => (index > 0 && isBlankLine(line) ? '\\' : line))
    .join('\n')
    .replace(/[ \t]+$/, '')
}

/**
 * Markdown counts only spaces and tabs as blank, so a line holding a
 * non-breaking space is text.
 */
function isBlankLine(line: string | undefined): boolean {
  return /^[ \t]*$/.test(line ?? '')
}

/**
 * @public
 */
export const DefaultUnknownListItemRenderer: PortableTextListItemRenderer = ({
  children,
}) => {
  return `- ${children}\n`
}
