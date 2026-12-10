import {
  buildMarksTree,
  isPortableTextBlock,
  isPortableTextListItemBlock,
  isPortableTextToolkitSpan,
  isPortableTextToolkitTextNode,
  spanToPlainText,
  toPlainText,
  type ToolkitNestedPortableTextSpan,
  type ToolkitTextNode,
} from '@portabletext/toolkit'
import type {
  PortableTextBlock,
  PortableTextListItemBlock,
  PortableTextMarkDefinition,
  PortableTextSpan,
  TypedObject,
} from '@portabletext/types'
import {serializeDegradationMessage} from './degradation-messages'
import {
  truncateSnippet,
  type SerializeDegradationLoss,
  type SerializeDegradationType,
} from './degradation-report'
import {planLeafEscaping} from './escape-plain-text'
import {
  consumeListItemFirstBlock,
  markListItemFirstBlock,
} from './list-item-first-block'
import {DefaultHardBreakRenderer} from './renderers/hard-break'
import {DefaultUnknownListItemRenderer} from './renderers/list-item'
import {
  DefaultEmRenderer,
  DefaultStrongRenderer,
  DefaultUnknownMarkRenderer,
  PlaceholderEmRenderer,
  PlaceholderStrongRenderer,
} from './renderers/marks'
import {
  DefaultH1Renderer,
  DefaultH2Renderer,
  DefaultUnknownStyleRenderer,
} from './renderers/style'
import {
  EM_OPEN,
  resolveEmphasis,
  STRONG_OPEN,
  type EmphasisMark,
} from './resolve-emphasis'
import {consumeCellParagraph, tagHardBreak} from './tag-hard-break'
import type {PortableTextRenderers, RenderNode, Serializable} from './types'

type ReportDegradation = (
  entry: SerializeDegradationLoss & {
    message: string
    snippet: string | undefined
    node: object
    owner: object
  },
) => void

/**
 * With default breaks, ATX heading text stays on one Markdown line, so
 * the whole line shares the heading's block-marker protection.
 */
const HEADING_STYLES = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

const SETEXT_UNDERLINES = new Map([
  [DefaultH1Renderer, '==='],
  [DefaultH2Renderer, '---'],
])

export const createRenderNode = (
  renderers: PortableTextRenderers,
  listIndexMap: Map<string, number>,
  listDepthMap: Map<string, number>,
  reportDegradation: ReportDegradation | undefined,
  candidateForms = false,
): RenderNode => {
  // Keyed by the actual `@text` node objects `buildMarksTree` produces, not
  // by render order: a custom type/mark renderer can call `renderNode` with
  // a synthetic node of its own mid-block (eg to render a placeholder), and
  // that call must not shift which escaped string a later real leaf gets.
  // A synthetic node was never planned, so it's absent from the map and
  // renders its own raw text.
  const escapedTextByNode = new WeakMap<ToolkitTextNode, string>()

  // A `'  \n'` break right after an empty line leaves a whitespace-only
  // line, which Markdown reads as a blank line ending the paragraph. A
  // backslash break keeps the line non-blank.
  const backslashBreakNodes = new WeakSet<ToolkitTextNode>()

  // `renderListItem` renders a styled item through a copy of the block
  // (with `listItem` stripped, to avoid recursing back into itself), so a
  // degradation reported on that copy could not be re-found in the input
  // tree by reference. The alias maps the copy back to the input node.
  const reportedNodeAliases = new WeakMap<TypedObject, TypedObject>()

  // Computed once per document render: a custom `hardBreak` can render to
  // something with no newline of its own (eg `() => '<br />'`), in which
  // case a `\n` inside a span's text is not a real line boundary in the
  // rendered output, and `planLeafEscaping` needs to know that up front.
  const hardBreakOutputHasNewline = renderers.hardBreak().includes('\n')

  let currentTagBreak: 'heading' | 'cell' | undefined

  // Both default renderers have to be in place for the delimiters to be
  // chosen from context: a consumer's own `em` or `strong` renderer writes
  // whatever it writes, and rewriting the other half around it would pair
  // delimiters the two renderers never agreed on.
  const resolvesEmphasis =
    renderers.marks['em'] === DefaultEmRenderer &&
    renderers.marks['strong'] === DefaultStrongRenderer

  // The `em`/`strong` marks rendered into the block currently being built,
  // in the order their opening placeholders appear in its text, or
  // `undefined` outside such a block (and whenever the delimiters are not
  // being chosen at all).
  let emphasisMarks: Array<EmphasisMark> | undefined

  // The text block whose children are being rendered, so a mark
  // degradation can name the block that held the span: a marks-tree
  // `@span` wrapper keeps only the span's `_key`, which sibling table
  // cells may reuse.
  let currentTextBlock: TypedObject | undefined

  // Shared by `renderBlock` and `renderListItem`, whatever the block's
  // style: both flatten `node.children` into the same text/mark tree and
  // need it escaped and keyed before rendering it.
  function renderBlockChildren(
    node: PortableTextBlock | PortableTextListItemBlock,
    isHeading: boolean,
    isListItem = false,
  ): string {
    const chunks = planLeafEscaping(node.children ?? [], node.markDefs ?? [], {
      isHeading,
      isListItem,
      hardBreakIsTag: currentTagBreak !== undefined,
      hardBreakOutputHasNewline:
        currentTagBreak === undefined && hardBreakOutputHasNewline,
    })
    const tree = buildMarksTree(node)
    assignEscapedText(tree, chunks)

    const enclosingTextBlock = currentTextBlock
    const enclosingEmphasisMarks = emphasisMarks
    currentTextBlock = reportedNodeAliases.get(node) ?? node
    emphasisMarks = resolvesEmphasis ? [] : undefined
    const rendered = tree
      .map((child, i) =>
        renderNode({node: child, isInline: true, index: i, renderNode}),
      )
      .join('')
    const collected = emphasisMarks
    currentTextBlock = enclosingTextBlock
    emphasisMarks = enclosingEmphasisMarks

    if (collected === undefined) {
      return rendered
    }

    // The flanking rules read a line at a time, and only the default hard
    // break puts the two sides of a `\n` on separate lines. A custom one
    // that renders no newline (or a `<br>` in a heading or a cell) leaves
    // them on one line, which is also what the escaper assumed.
    const {text, unwritable} = resolveLineByLine(rendered, collected)
    for (const mark of unwritable) {
      reportDegradation?.({
        type: 'emphasis-unreadable',
        decorator: mark.markType,
        message: serializeDegradationMessage['emphasis-unreadable'](
          mark.markType,
        ),
        snippet: truncateSnippet(spanToPlainText(mark.node as never)),
        node: mark.node,
        owner: currentTextBlock ?? mark.node,
      })
    }
    return text
  }

  /**
   * Resolves each rendered line's delimiters against that line's own
   * neighbors. A mark split across a hard break has a delimiter on each
   * line and is reported once if either of them is unreadable.
   */
  function resolveLineByLine(
    rendered: string,
    marks: ReadonlyArray<EmphasisMark>,
  ): {text: string; unwritable: Array<EmphasisMark>} {
    const lines = rendered.split('\n')
    if (lines.length === 1) {
      return resolveEmphasis(rendered, marks)
    }

    // A mark's placeholders are handed to the line they sit on, and a mark
    // spanning a break is resolved on each of those lines: an unpaired
    // delimiter still has to be readable where it is, and CommonMark pairs
    // it across the break the way it pairs one within a line.
    const resolved: Array<string> = []
    const unwritable: Array<EmphasisMark> = []
    let consumed = 0
    for (const line of lines) {
      const lineMarks: Array<EmphasisMark> = []
      for (const char of line) {
        if (char === EM_OPEN || char === STRONG_OPEN) {
          lineMarks.push(marks[consumed++]!)
        }
      }
      const result = resolveEmphasis(line, lineMarks)
      resolved.push(result.text)
      for (const mark of result.unwritable) {
        if (!unwritable.includes(mark)) {
          unwritable.push(mark)
        }
      }
    }
    return {text: resolved.join('\n'), unwritable}
  }

  // Walks the tree in the same left-to-right, opaque-object-skipping order
  // `planLeafEscaping` used to produce `chunks`, so each `@text` leaf gets
  // keyed to the chunk planned for it.
  function assignEscapedText(
    nodes: ReadonlyArray<
      ToolkitNestedPortableTextSpan | ToolkitTextNode | TypedObject
    >,
    chunks: ReadonlyArray<string>,
  ): void {
    let pointer = 0
    let isFirstLine = true
    let lineIsEmpty = true

    const visit = (
      node: ToolkitNestedPortableTextSpan | ToolkitTextNode | TypedObject,
    ) => {
      if (isPortableTextToolkitTextNode(node)) {
        if (node.text === '\n') {
          if (candidateForms && lineIsEmpty && !isFirstLine) {
            backslashBreakNodes.add(node)
          }
          isFirstLine = false
          lineIsEmpty = true
          return
        }
        const escaped = chunks[pointer]
        if (escaped !== undefined) {
          escapedTextByNode.set(node, escaped)
        }
        pointer++
        if (node.text !== '') {
          lineIsEmpty = false
        }
        return
      }

      if (isPortableTextToolkitSpan(node)) {
        node.children.forEach(visit)
        return
      }

      lineIsEmpty = false
    }

    nodes.forEach(visit)
  }

  function renderNode<N extends TypedObject>(options: Serializable<N>): string {
    const {node, index, isInline} = options

    if (isPortableTextListItemBlock(node)) {
      return renderListItem(node, index)
    }

    if (isPortableTextToolkitSpan(node)) {
      return renderSpan(node)
    }

    if (isPortableTextBlock(node)) {
      return renderBlock(node, index, isInline, consumeListItemFirstBlock(node))
    }

    if (isPortableTextToolkitTextNode(node)) {
      return renderText(node)
    }

    return renderCustomBlock(node, index, isInline)
  }

  function renderListItem(
    node: PortableTextListItemBlock<
      PortableTextMarkDefinition,
      PortableTextSpan
    >,
    index: number,
  ): string {
    const renderer = renderers.listItem
    const handler =
      typeof renderer === 'function' ? renderer : renderer[node.listItem]
    const itemHandler = handler || renderers.unknownListItem

    if (
      !handler &&
      renderers.unknownListItem === DefaultUnknownListItemRenderer
    ) {
      reportDegradation?.({
        type: 'list-item-fallback',
        listItem: node.listItem,
        message: serializeDegradationMessage['list-item-fallback'](
          node.listItem,
        ),
        snippet: truncateSnippet(toPlainText(node)),
        node,
        owner: node,
      })
    }

    let children: string

    if (node.style && node.style !== 'normal') {
      // Wrap any other style in whatever the block component says to use.
      // `renderNode` would recurse straight back into `renderListItem` if
      // `blockNode` still carried `listItem`, so it's stripped from the
      // copy; `markListItemFirstBlock` restores the list-item context
      // (line-start hazard escaping, the GFM checkbox prefix) onto that
      // same copy so `renderBlock` picks it up via `consumeListItemFirstBlock`.
      const {listItem: _listItem, ...blockNode} = node
      reportedNodeAliases.set(blockNode, node)
      markListItemFirstBlock(blockNode)
      children = renderNode({
        node: blockNode,
        index,
        isInline: false,
        renderNode,
      })
      // Strip trailing newlines from block styles - list item component handles spacing
      children = children.replace(/\n+$/, '')
    } else {
      children = renderBlockChildren(node, false, true)
    }

    return itemHandler({
      value: node,
      index,
      listIndex: node._key ? listIndexMap.get(node._key) : undefined,
      listDepth: node._key ? listDepthMap.get(node._key) : undefined,
      isInline: false,
      renderNode,
      children,
    })
  }

  function renderSpan(node: ToolkitNestedPortableTextSpan): string {
    const {markDef, markType, markKey} = node
    const resolvedMark = renderers.marks[markType]
    const span = resolvedMark || renderers.unknownMark

    if (!resolvedMark && renderers.unknownMark === DefaultUnknownMarkRenderer) {
      const type: SerializeDegradationType = markDef
        ? 'annotation-dropped'
        : 'decorator-dropped'
      reportDegradation?.({
        ...(markDef
          ? {type: 'annotation-dropped', markDefinition: markDef}
          : {type: 'decorator-dropped', decorator: markType}),
        message: serializeDegradationMessage[type](markType),
        snippet: truncateSnippet(spanToPlainText(node)),
        node,
        owner: currentTextBlock ?? node,
      })
    }

    // Recorded before the children render, so the list runs in the order
    // the opening placeholders appear: this mark's own opener precedes
    // every placeholder its children produce.
    const emphasisKind =
      emphasisMarks === undefined || markDef
        ? undefined
        : span === DefaultEmRenderer
          ? 'em'
          : span === DefaultStrongRenderer
            ? 'strong'
            : undefined
    if (emphasisKind !== undefined) {
      emphasisMarks?.push({node, kind: emphasisKind, markType})
    }

    const children = node.children.map((child, childIndex) =>
      renderNode({node: child, index: childIndex, isInline: true, renderNode}),
    )

    return (
      emphasisKind === 'em'
        ? PlaceholderEmRenderer
        : emphasisKind === 'strong'
          ? PlaceholderStrongRenderer
          : span
    )({
      text: spanToPlainText(node),
      value: markDef,
      markType,
      markKey,
      renderNode,
      children: children.join(''),
    })
  }

  function renderBlock(
    node: PortableTextBlock,
    index: number,
    isInline: boolean,
    isListItem: boolean,
  ): string {
    const style = node.style || 'normal'
    const handler =
      typeof renderers.block === 'function'
        ? renderers.block
        : renderers.block[style]
    // A setext heading's lines are ordinary paragraph lines, so every line,
    // the first included, gets the full line-start escaping.
    const setextUnderline =
      candidateForms &&
      !isInline &&
      !isListItem &&
      handler !== undefined &&
      toPlainText(node).includes('\n')
        ? SETEXT_UNDERLINES.get(handler)
        : undefined
    const cell = consumeCellParagraph(node)
    const enclosingTagBreak = currentTagBreak
    currentTagBreak =
      renderers.hardBreak === DefaultHardBreakRenderer &&
      (cell || (HEADING_STYLES.has(style) && setextUnderline === undefined))
        ? cell
          ? 'cell'
          : 'heading'
        : undefined
    let children: string
    try {
      children = renderBlockChildren(
        node,
        HEADING_STYLES.has(style) && setextUnderline === undefined,
        isListItem,
      )
    } finally {
      currentTagBreak = enclosingTagBreak
    }
    const block = handler || renderers.unknownBlockStyle

    if (
      !handler &&
      renderers.unknownBlockStyle === DefaultUnknownStyleRenderer
    ) {
      reportDegradation?.({
        type: 'style-fallback',
        style,
        message: serializeDegradationMessage['style-fallback'](style),
        snippet: truncateSnippet(toPlainText(node)),
        node: reportedNodeAliases.get(node) ?? node,
        owner: reportedNodeAliases.get(node) ?? node,
      })
    }

    if (setextUnderline !== undefined) {
      return `${children}\n${setextUnderline}`
    }

    return block({index, isInline, children, value: node, renderNode})
  }

  function renderText(node: ToolkitTextNode): string {
    if (node.text === '\n') {
      if (currentTagBreak !== undefined) {
        return tagHardBreak(currentTagBreak === 'cell')
      }
      return backslashBreakNodes.has(node) ? '\\\n' : renderers.hardBreak()
    }

    return escapedTextByNode.get(node) ?? node.text
  }

  function renderCustomBlock(
    value: TypedObject,
    index: number,
    isInline: boolean,
  ): string {
    const component = renderers.types[value._type] ?? renderers.unknownType

    return component({
      value,
      isInline,
      index,
      renderNode,
    })
  }

  return renderNode
}
