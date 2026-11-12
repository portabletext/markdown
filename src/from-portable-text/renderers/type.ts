import {isTypedObject} from '@portabletext/schema'
import {isPortableTextBlock, toPlainText} from '@portabletext/toolkit'
import type {PortableTextBlock, TypedObject} from '@portabletext/types'
import {defaultSchema} from '../../default-schema'
import {
  escapeImageAndLinkText,
  escapeImageAndLinkTitle,
  escapeTableCell,
} from '../../escape'
import {markListItemFirstBlock} from '../list-item-first-block'
import {
  isInsideContainer,
  markContainerContent,
  markInsideContainer,
} from '../quote-context'
import {consumeCellParagraph, markCellParagraph} from '../tag-hard-break'
import type {PortableTextTypeRenderer} from '../types'
import {validateLink} from '../validate-link'
import {
  emptyStyledTaskContent,
  emptyTaskContent,
  isEmptyTaskContent,
} from './list-item'
import {wrapInCodeSpan} from './marks'

/**
 * @public
 */
export const DefaultCodeBlockRenderer: PortableTextTypeRenderer<{
  _type: 'code'
  code: string
  language: string | undefined
}> = (options) => {
  if (!isCodeShaped(options.value)) {
    return DefaultUnknownTypeRenderer(options)
  }
  const fence = '`'.repeat(
    Math.max(3, longestClosingFenceRun(options.value.code) + 1),
  )
  return `${fence}${normalizeLanguage(options.value.language)}\n${options.value.code}\n${fence}`
}

/**
 * A code line closes the fence early when it is nothing but a backtick run
 * at least as long as the opening fence (CommonMark allows up to 3 spaces
 * of indent and trailing spaces or tabs). Backtick runs anywhere else in
 * the code can't close it, so they don't widen the fence. Lines split on
 * CommonMark's line endings only: a regex `m` flag would also split on
 * U+2028 and U+2029, which Markdown reads as ordinary characters.
 */
function longestClosingFenceRun(code: string): number {
  let longest = 0
  for (const line of code.split(/\r\n|\r|\n/)) {
    const run = /^ {0,3}(`+)[ \t]*$/.exec(line)?.[1]
    longest = Math.max(longest, run?.length ?? 0)
  }
  return longest
}

function isCodeShaped(value: unknown): value is {code: string} {
  return typeof (value as {code?: unknown} | null)?.code === 'string'
}

/**
 * A fence info string is everything after the opening fence on the same
 * line, so a real `language` can never contain a newline, and the parser
 * only ever produces a string. Junk in this optional field should not send
 * an otherwise valid code block to the fenced-JSON path, so it is treated
 * as absent instead of guarded.
 */
function normalizeLanguage(language: unknown): string {
  if (typeof language !== 'string' || language.includes('\n')) {
    return ''
  }
  if (language === 'json:object') {
    // `json:object` is reserved as the object carrier: a code block
    // emitting it as its info string would re-parse as the embedded
    // object whenever its content happens to be typed JSON, destroying
    // the code block. The language degrades to absent instead.
    return ''
  }
  return language
}

/**
 * @public
 */
export const DefaultHorizontalRuleRenderer: PortableTextTypeRenderer = () => {
  return '---'
}

/**
 * @public
 */
export const DefaultHtmlRenderer: PortableTextTypeRenderer<{
  _type: 'html'
  html: string
}> = (options) => {
  if (!isHtmlShaped(options.value)) {
    return DefaultUnknownTypeRenderer(options)
  }
  return options.value.html
}

function isHtmlShaped(value: unknown): value is {html: string} {
  return typeof (value as {html?: unknown} | null)?.html === 'string'
}

/**
 * @public
 */
export const DefaultImageRenderer: PortableTextTypeRenderer<{
  _type: 'image'
  src: string
  alt: string | undefined
  title: string | undefined
}> = (options) => {
  if (!isImageShaped(options.value) || !validateLink(options.value.src)) {
    // A `src` the parse side rejects would reparse as literal text instead
    // of an image, so it is guarded the same way a malformed shape is
    return DefaultUnknownTypeRenderer(options)
  }
  const alt = escapeImageAndLinkText(options.value.alt ?? '')
  const title = options.value.title
    ? ` "${escapeImageAndLinkTitle(options.value.title)}"`
    : ''
  return `![${alt}](${options.value.src}${title})`
}

function isImageShaped(value: unknown): value is {
  src: string
  alt: string | null | undefined
  title: string | null | undefined
} {
  const image = value as {src?: unknown; alt?: unknown; title?: unknown} | null
  return (
    typeof image?.src === 'string' &&
    // CMS payloads commonly store cleared optional strings as `null`; the
    // render body treats `null` like absent, so the guard must too
    (image.alt == null || typeof image.alt === 'string') &&
    (image.title == null || typeof image.title === 'string')
  )
}

/**
 * A table is table-shaped when everything the renderer dereferences is
 * there: `rows` an array of typed objects with a `cells` array, every cell
 * a typed object whose `value` array holds typed objects (`renderNode`'s
 * input contract). The predicate narrows to exactly what `renderTable`
 * consumes, so the renderer needs no casts. A malformed `table` value
 * (e.g. a consumer's differently-shaped `table` type) falls back to the
 * fenced-JSON path instead of throwing.
 */
function isTableShaped(value: unknown): value is TableShaped {
  const rows = (value as {rows?: unknown} | null)?.rows
  return (
    Array.isArray(rows) &&
    rows.every(
      (row) =>
        isTypedObject(row) &&
        Array.isArray(row['cells']) &&
        row['cells'].every(
          (cell) =>
            isTypedObject(cell) &&
            Array.isArray(cell['value']) &&
            cell['value'].every(isTypedObject),
        ),
    )
  )
}

type TableShaped = {
  headerRows?: unknown
  alignment?: unknown
  rows: Array<{cells: Array<{value: Array<TypedObject>}>}>
}

function isPlainParagraph(block: TypedObject): boolean {
  if (!isPortableTextBlock(block)) {
    return false
  }
  return (
    !block.listItem && (block.style === undefined || block.style === 'normal')
  )
}

/**
 * Renders a Portable Text table block-object back to Markdown.
 *
 * The PT `headerRows` field decides the header. Missing `headerRows` and
 * `headerRows === 0` both render headerless: GFM has no headerless form, so
 * an empty header row is emitted and every row goes in the body (that empty
 * header reads back as `headerRows: 0` via `markdownToPortableText`).
 * `headerRows >= 1` promotes `rows[0]` to the header. GFM allows exactly one
 * header row, so header rows beyond the first flatten into the body, lossy,
 * but the extra rows stay on the Portable Text side.
 *
 * Asymmetric tables (rows of varying cell counts) are widened to match
 * the row with the most cells. Narrower rows are padded with empty cells
 * so a GFM parser doesn't silently drop the extra cells in wider rows.
 *
 * @public
 */
export const DefaultTableRenderer: PortableTextTypeRenderer<{
  _type: 'table'
  headerRows: number | undefined
  alignment: Array<'left' | 'center' | 'right' | null> | undefined
  rows: Array<{
    _key: string
    cells: Array<{
      _key: string
      value: Array<PortableTextBlock>
    }>
  }>
}> = (options) => {
  return renderTableWithSchema(options, defaultSchema)
}

export function renderTableWithSchema(
  options: Parameters<PortableTextTypeRenderer>[0],
  schema: typeof defaultSchema,
): string {
  const {value, renderNode} = options

  if (!isTableShaped(value)) {
    return DefaultUnknownTypeRenderer(options)
  }

  return renderTable(value, renderNode, schema)
}

function renderTable(
  value: TableShaped,
  renderNode: Parameters<PortableTextTypeRenderer>[0]['renderNode'],
  schema: typeof defaultSchema,
): string {
  const rows = value.rows
  // `alignment` is an extension field, not part of the table shape: junk
  // here should not send an otherwise valid table to the fenced-JSON path,
  // so it is normalized away instead of guarded (`{}.at` would throw below).
  const alignment: ReadonlyArray<unknown> | undefined = Array.isArray(
    value.alignment,
  )
    ? value.alignment
    : undefined

  const headerRow = rows.at(0)

  if (!headerRow) {
    return ''
  }

  const getCellText = (cellBlocks: Array<TypedObject>): string => {
    return cellBlocks
      .map((block, index) => {
        const rendererOptions = {
          value: block,
          isInline: false,
          index,
          renderNode,
        }
        if (
          !isPlainParagraph(block) &&
          block._type !== 'image' &&
          (cellBlocks.length > 1 ||
            isPortableTextBlock(block) ||
            schema.blockObjects.some((object) => object.name === block._type))
        ) {
          return DefaultUnknownTypeRenderer({
            ...rendererOptions,
            isInline: true,
          })
        }
        if (isPlainParagraph(block)) {
          markCellParagraph(block)
        }
        let rendered: string
        try {
          rendered = renderNode({
            node: block,
            index,
            isInline: false,
            renderNode,
          })
        } finally {
          consumeCellParagraph(block)
        }
        if (rendered === DefaultUnknownTypeRenderer(rendererOptions)) {
          return DefaultUnknownTypeRenderer({
            ...rendererOptions,
            isInline: true,
          })
        }
        return isPlainParagraph(block) && index < cellBlocks.length - 1
          ? escapeTableCell(rendered, true)
          : rendered
      })
      .join('<br><br>')
      .trim()
  }

  const lines: string[] = []

  // GFM requires every row to have the same number of cells as the header row
  // and the delimiter row. Parsers silently drop excess cells from body rows
  // that are wider than the header, so we widen the table to the widest row
  // and pad narrower rows with empty cells to keep all data visible.
  const columnCount = rows.reduce(
    (max, row) => Math.max(max, row.cells.length),
    0,
  )

  const renderCells = (texts: Array<string>): string => {
    const padded = [...texts]
    while (padded.length < columnCount) {
      padded.push('')
    }
    return `| ${padded.join(' | ')} |`
  }

  const renderRow = (cells: typeof headerRow.cells): string =>
    renderCells(cells.map((cell) => escapeTableCell(getCellText(cell.value))))

  // Delimiter row, sized to the column count. Each cell's colons encode the
  // column's alignment as defined by `value.alignment[columnIndex]`.
  const separators = Array.from({length: columnCount}, (_, index) => {
    const align = alignment?.at(index)
    if (align === 'left') {
      return ' :--- '
    }
    if (align === 'center') {
      return ' :---: '
    }
    if (align === 'right') {
      return ' ---: '
    }
    return ' --- '
  })
  const delimiter = `|${separators.join('|')}|`

  const hasHeader = (Number(value.headerRows) || 0) >= 1

  if (!hasHeader) {
    // Headerless table: emit an empty header row and keep every row in the
    // body.
    lines.push(renderCells([]))
    lines.push(delimiter)
    for (const row of rows) {
      lines.push(renderRow(row.cells))
    }
  } else {
    // `rows[0]` is the header. Header rows beyond the first flatten into the
    // body (GFM has a single header row).
    lines.push(renderRow(headerRow.cells))
    lines.push(delimiter)
    for (let i = 1; i < rows.length; i++) {
      const row = rows.at(i)
      if (row) {
        lines.push(renderRow(row.cells))
      }
    }
  }

  return lines.join('\n')
}

/**
 * @public
 */
export const DefaultCalloutRenderer: PortableTextTypeRenderer<{
  _type: 'callout'
  tone: string
  content: Array<PortableTextBlock>
}> = (options) => {
  if (!isCalloutShaped(options.value)) {
    return DefaultUnknownTypeRenderer(options)
  }
  // GFM reads `[!NOTE]` as an alert marker only on the first line of a
  // top-level block quote. Inside another quote or a list item the marker
  // is literal text and the callout would read back as a quote holding
  // it, so the object carrier takes over below the top level.
  if (isInsideContainer(options)) {
    return DefaultUnknownTypeRenderer(options)
  }
  const {renderNode} = options
  const renderedContent = options.value.content
    .map((block, index) =>
      renderNode(
        markInsideContainer(
          markContainerContent({
            node: toContainerContent(block),
            index,
            isInline: false,
            renderNode,
          }),
        ),
      ),
    )
    .filter((rendered) => rendered !== '')
    .join('\n\n')

  const prefixed = renderedContent
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n')

  return `> [!${options.value.tone.toUpperCase()}]\n${prefixed}`
}

function isCalloutShaped(
  value: unknown,
): value is {tone: string; content: Array<TypedObject>} {
  const callout = value as {tone?: unknown; content?: unknown} | null
  return (
    typeof callout?.tone === 'string' &&
    Array.isArray(callout.content) &&
    callout.content.every(isTypedObject)
  )
}

/**
 * The content block a container renders, with the styles it cannot write
 * reset to `normal`: `blockquote` would quote the text twice, and a
 * heading marker after a list marker reads back as that item's text.
 * Whether the remaining styles survive depends on what the renderers
 * write, which only writing them answers, so a block that keeps its style
 * here is handed to `renderNode` marked as container content and
 * `renderContainerContent` decides from the output.
 */
function toContainerContent<T extends TypedObject>(block: T): T {
  if (!isPortableTextBlock(block)) {
    return block
  }
  return !block.style ||
    block.style === 'blockquote' ||
    block.listItem !== undefined ||
    isEmptyContent(block) ||
    liftsOutOfTheBlock(block)
    ? {...block, style: 'normal'}
    : block
}

/**
 * Whether the block writes nothing but whitespace, so the heading marker
 * would be left standing on a line of its own. `toPlainText` reads span
 * text only, so a child that is not a span counts as content on its own:
 * an inline object renders to an image or a `json:object` code span, both
 * of which the heading marker has something to mark.
 */
function isEmptyContent(block: PortableTextBlock): boolean {
  const children = block.children ?? []
  return (
    children.every((child) => isSpan(child)) && toPlainText(block).trim() === ''
  )
}

/**
 * Whether the reader lifts the block's content out of the block, losing
 * the style. `markdownToPortableText` turns a heading holding one image
 * and nothing else into a bare `image` block object, matching how a
 * paragraph in that shape is read, so `## ![a](a.png)` never comes back as
 * a heading. Writing the marker would be a loss, so the plain paragraph
 * stays. A second child, a span or another object, keeps the block.
 *
 * Only an `image` lifts. The shape is what `DefaultImageRenderer` reads,
 * but the reader lifts what it read as an image, and it reads one from
 * the `![...](...)` that renderer writes for the `image` type alone. A
 * `{_type: 'widget', src}` goes out as a `json:object` code span the
 * reader hands back inside the block, so it keeps its heading.
 */
function liftsOutOfTheBlock(block: PortableTextBlock): boolean {
  const children = block.children ?? []
  const [child] = children
  return (
    children.length === 1 &&
    child !== undefined &&
    child._type === 'image' &&
    isImageShaped(child) &&
    validateLink(child.src)
  )
}

function isSpan(child: TypedObject): child is TypedObject & {text: string} {
  return child._type === 'span'
}

/**
 * Renders a structural blockquote block-object (the `types.blockquote` shape
 * produced by `markdownToPortableText` when a `types.blockquote` matcher is
 * provided) back to Markdown. Each content block is rendered via the
 * recursive renderer pipeline, joined with blank lines, and every line is
 * prefixed with `> ` to form a Markdown blockquote.
 *
 * Distinct from `DefaultBlockquoteRenderer`, which renders flat-path text
 * blocks with `style: 'blockquote'`.
 *
 * @public
 */
export const DefaultBlockquoteObjectRenderer: PortableTextTypeRenderer<{
  _type: 'blockquote'
  content: Array<PortableTextBlock>
}> = ({value, renderNode}) => {
  const renderedContent = value.content
    .map((block, index) =>
      renderNode(
        markInsideContainer(
          markContainerContent({
            node: toContainerContent(block),
            index,
            isInline: false,
            renderNode,
          }),
        ),
      ),
    )
    .filter((rendered) => rendered !== '')
    .join('\n\n')

  return renderedContent
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n')
}

/**
 * Renders a structural list block-object (the `types.list` shape produced by
 * `markdownToPortableText` when a `types.list` matcher is provided) back to
 * Markdown. Items render as `- ` for `kind: 'bullet'`, `1. `/`2. ` for `'number'`,
 * and `- [x] ` / `- [ ] ` for `'task'`. Items can hold any blocks - text blocks,
 * code blocks, callouts, images, and nested lists - and content other than the
 * leading text block is indented to keep it inside the item.
 *
 * @public
 */
export const DefaultListRenderer: PortableTextTypeRenderer<{
  _type: 'list'
  kind: 'bullet' | 'number' | 'task'
  items: Array<{
    _type: 'list-item'
    _key: string
    checked?: boolean
    content: Array<PortableTextBlock | TypedObject>
  }>
}> = ({value, renderNode}) => {
  const renderedItems = value.items.map((item) => {
    // The marker-line mark changes how `renderBlock` plans line-start
    // hazard escaping, so it must be placed before rendering, but which
    // block ends up on the marker line is only knowable after (blocks
    // rendering to '' are dropped at join time). So every text block gets
    // the mark until something renders output; a mark on a dropped empty
    // block is harmless, consumed by its own render. Whether the first
    // surviving block actually takes the marker line is decided at
    // assembly below.
    let markerLineSettled = false

    return item.content.map((block, blockIndex) => {
      const isNestedList = (block as TypedObject)._type === 'list'
      const isTextBlock = !isNestedList && isPortableTextBlock(block)
      if (!markerLineSettled && isTextBlock) {
        markListItemFirstBlock(block)
      }
      const text = renderNode(
        markInsideContainer({
          node: block as TypedObject,
          index: blockIndex,
          isInline: false,
          renderNode,
        }),
      )
      if (text !== '') {
        markerLineSettled = true
      }
      return {isNestedList, isTextBlock, text}
    })
  })

  // A list is "loose" when any item carries multiple non-list-block
  // content entries (a continuation paragraph, a code block, etc).
  // CommonMark uses blank lines between items in loose lists; tight lists
  // pack items together with single newlines. A nested list as a second
  // child of an item does NOT make the list loose, and neither does a
  // block that rendered to nothing, so we ignore both when counting.
  const isLoose = renderedItems.some((renderedBlocks) => {
    const nonNestedBlocks = renderedBlocks.filter(
      (rendered) => !rendered.isNestedList && rendered.text !== '',
    )
    return nonNestedBlocks.length > 1
  })
  const itemSeparator = isLoose ? '\n\n' : '\n'

  const lines = value.items.map((item, itemIndex) => {
    const marker = getListMarker(value.kind, itemIndex, item.checked)
    // Continuation indent matches the marker's width so that subsequent
    // blocks attach to this item under CommonMark's lazy-continuation rule.
    // Bullet `- ` indents to 2; ordered `1. ` indents to 3, `10. ` to 4.
    // Task `- [x] ` is conceptually `- ` + a `[x] ` content prefix at the
    // markdown-it level, so its continuation indent stays at 2.
    const indentWidth = value.kind === 'task' ? 2 : marker.length
    const indent = ' '.repeat(indentWidth)
    const indentLines = (text: string) =>
      text
        .split('\n')
        .map((line) => (line === '' ? '' : `${indent}${line}`))
        .join('\n')

    const nonEmptyBlocks = (renderedItems[itemIndex] ?? []).filter(
      (rendered) => rendered.text !== '',
    )
    // A nested list never shares the marker line: fusing the markers into
    // `- - sub` reparses the same for bullet and number kinds but reads as
    // one doubled marker, and after a task checkbox the nested marker is
    // literal text, destroying the sublist. A task item's marker line only
    // takes a text block for the same reason: everything after `- [x] ` is
    // inline text, so a promoted fence or table would reparse as words.
    const markerLineCandidate = nonEmptyBlocks[0]
    const promoted =
      markerLineCandidate &&
      !markerLineCandidate.isNestedList &&
      (value.kind !== 'task' || markerLineCandidate.isTextBlock)
        ? markerLineCandidate
        : undefined
    const rest = promoted ? nonEmptyBlocks.slice(1) : nonEmptyBlocks
    // Only the promoted block's first line shares the marker line; its
    // later lines (a code fence's body, a table's rows) are ordinary
    // continuation lines that must sit under the item indent, or
    // CommonMark ends the list at the first column-0 line.
    const [promotedFirstLine = '', ...promotedRestLines] = (
      promoted?.text ?? ''
    ).split('\n')
    // A task item that renders nothing but whitespace would lose its
    // checkbox to GFM, which reads `- [x]` and `- [x]   ` alike as a bullet
    // holding the text `[x]`. An empty comment is content that renders as
    // nothing, so the item stays an empty task. An item whose content merely
    // sits below the marker line (a fence, a nested list) still has content
    // and keeps the bare marker.
    // The same holds when the promoted block's first line is only the
    // trailing spaces of a hard break: `- [x]   \n  foo` is a bullet too.
    const markerLineFiller =
      value.kind === 'task' &&
      (nonEmptyBlocks.every((rendered) => isEmptyTaskContent(rendered.text)) ||
        (promoted !== undefined && isEmptyTaskContent(promotedFirstLine)))
        ? emptyTaskContent
        : ''
    // A promoted block that renders to nothing but its own block-style
    // marker is an empty styled task, which needs the comment after the
    // marker to stay one: `- [x] >` alone is a task whose text is `>`.
    // The whole block is the question, not just its marker line: a quoted
    // task whose text starts with a hard break renders its words on a
    // later line, and standing the comment in for the marker line would
    // drop the break and make those words the content's first line.
    const emptyStyledBlock =
      value.kind === 'task' && markerLineFiller === ''
        ? emptyStyledTaskContent(promoted?.text)
        : undefined
    // Trailing whitespace is trimmed from the joined head, reaching only
    // its last line: an empty item's `- ` becomes `-`, while a hard
    // break's trailing spaces on an earlier line survive.
    const head = [
      `${marker}${markerLineFiller}${emptyStyledBlock ?? promotedFirstLine}`,
      ...(emptyStyledBlock === undefined && promotedRestLines.length > 0
        ? [indentLines(promotedRestLines.join('\n'))]
        : []),
    ]
      .join('\n')
      .trimEnd()
    if (rest.length === 0) {
      return head
    }

    const tail = rest
      .map((rendered) => {
        const indented = indentLines(rendered.text)
        // Nested lists hug the previous block (tight list); other content
        // gets a blank line separator (paragraph break).
        return rendered.isNestedList ? `\n${indented}` : `\n\n${indented}`
      })
      .join('')

    return `${head}${tail}`
  })

  return lines.join(itemSeparator)
}

function getListMarker(
  kind: 'bullet' | 'number' | 'task',
  itemIndex: number,
  checked: boolean | undefined,
): string {
  if (kind === 'number') {
    return `${itemIndex + 1}. `
  }
  if (kind === 'task') {
    return checked ? '- [x] ' : '- [ ] '
  }
  return '- '
}

/**
 * @public
 */
export const DefaultUnknownTypeRenderer: PortableTextTypeRenderer = ({
  value,
  isInline,
}) => {
  if (isInline) {
    // Single-line JSON: code spans turn newlines into spaces on
    // reparse, so a pretty-printed payload would still reconstruct but
    // would not survive byte-identically, breaking the fixpoint.
    return `json:object${wrapInCodeSpan(JSON.stringify(value))}`
  }
  return `\`\`\`json:object\n${JSON.stringify(value, null, 2)}\n\`\`\``
}
