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
    return `${indent}${listIndex ?? 1}. ${children}`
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
    const content = isEmptyTaskContent(children)
      ? emptyTaskContent
      : isEmptyTaskContent(children?.split('\n')[0])
        ? `${emptyTaskContent}${children}`
        : children
    return `${indent}- ${marker} ${content}`
  }

  return `${indent}- ${children}`
}

/**
 * @public
 */
export const DefaultUnknownListItemRenderer: PortableTextListItemRenderer = ({
  children,
}) => {
  return `- ${children}\n`
}
