import {
  buildMarksTree,
  isPortableTextBlock,
  isPortableTextListItemBlock,
  isPortableTextToolkitSpan,
  isPortableTextToolkitTextNode,
  spanToPlainText,
  toPlainText,
  uriLooksSafe,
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
import {
  encodeDelimiterNeighbours,
  findTouchingCodeSpans,
  lowerCodeMarks,
  moveTrailingBreaksOutOfMarks,
  type MarkOutput,
  type MarkSyntax,
} from './code-spans'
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
import {
  isContainerContent,
  isInsideContainer,
  markInsideContainer,
} from './quote-context'
import {DefaultHardBreakRenderer} from './renderers/hard-break'
import {DefaultUnknownListItemRenderer} from './renderers/list-item'
import {
  DefaultCodeRenderer,
  DefaultEmRenderer,
  DefaultLinkRenderer,
  DefaultStrikeThroughRenderer,
  DefaultStrongRenderer,
  DefaultUnderlineRenderer,
  DefaultUnknownMarkRenderer,
} from './renderers/marks'
import {
  DefaultH1Renderer,
  DefaultH2Renderer,
  DefaultUnknownStyleRenderer,
} from './renderers/style'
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

/**
 * Every mark renderer the library ships that writes syntax of its own
 * around its children, mapped to that syntax. A renderer outside this
 * map, `code`, the link renderer and the pass-through fallback aside, is
 * a consumer's, and what it writes cannot be known without running it.
 *
 * `*`, `**` and `~~` are delimiter runs GFM reads as a mark only where
 * they flank what they wrap; `<u>` is an HTML tag, read wherever it is
 * written.
 */
const LIBRARY_MARK_SYNTAX: ReadonlyMap<unknown, MarkSyntax> = new Map([
  [DefaultEmRenderer, {opens: '*', closes: '*', flanking: true}],
  [DefaultStrongRenderer, {opens: '**', closes: '**', flanking: true}],
  [DefaultStrikeThroughRenderer, {opens: '~~', closes: '~~', flanking: true}],
  [DefaultUnderlineRenderer, {opens: '<u>', closes: '</u>', flanking: false}],
])

const SETEXT_UNDERLINES = new Map([
  [DefaultH1Renderer, '==='],
  [DefaultH2Renderer, '---'],
])

export const createRenderNode = (
  renderers: PortableTextRenderers,
  listIndexMap: Map<string, number>,
  listDepthMap: Map<string, number>,
  reportLoss: ReportDegradation | undefined,
  candidateForms = false,
): RenderNode => {
  // A container's content block is rendered twice when its own style
  // turned out not to fit (see `renderContainerContent`), and the second,
  // kept rendering must not report again what the first already reported.
  // The first is the reporting one: it is the one that saw the block's own
  // style, so a style with no renderer is reported as lost whichever
  // rendering reaches the output.
  let suppressLosses = false
  const reportDegradation: ReportDegradation | undefined = reportLoss
    ? (entry) => {
        if (!suppressLosses) {
          reportLoss(entry)
        }
      }
    : undefined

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

  // The `em` marks written with `_` because one of their delimiters sits
  // against a `**`; every other em is written with `*`.
  const underscoredEms = new WeakSet<ToolkitNestedPortableTextSpan>()

  // `renderListItem` renders a styled item through a copy of the block
  // (with `listItem` stripped, to avoid recursing back into itself), so a
  // degradation reported on that copy could not be re-found in the input
  // tree by reference. The alias maps the copy back to the input node.
  const reportedNodeAliases = new WeakMap<TypedObject, TypedObject>()

  // A code span that took over a touching code span's text, mapped to
  // the whole run's text: `spanToPlainText` on the node alone would
  // report only its own share, and moving the absorbed leaves under it
  // would break the escaping plan keyed to them.
  const mergedCodeSpanText = new WeakMap<
    ToolkitNestedPortableTextSpan,
    string
  >()

  // Code spans whose text another code span writes, so they render to
  // nothing themselves.
  const absorbedCodeSpans = new WeakSet<ToolkitNestedPortableTextSpan>()

  // Computed once per document render: a custom `hardBreak` can render to
  // something with no newline of its own (eg `() => '<br />'`), in which
  // case a `\n` inside a span's text is not a real line boundary in the
  // rendered output, and `planLeafEscaping` needs to know that up front.
  const hardBreakOutput = renderers.hardBreak()
  const hardBreakOutputHasNewline = hardBreakOutput.includes('\n')
  // A mark's closing delimiter written right after the break follows a
  // line ending only when the break's output ends with one.
  const hardBreakEndsLine = hardBreakOutput.endsWith('\n')

  let currentTagBreak: 'heading' | 'cell' | undefined

  // Whether the walk is below a content-prefixing container. Scoped to
  // this closure, so it belongs to one `portableTextToMarkdown` call the
  // way `backslashBreakNodes` does: a renderer that starts its own
  // conversion mid-render gets its own `createRenderNode`, and so its own
  // flag. `renderNode` opens the scope when a call's arguments carry the
  // container mark, and restores it after, so a container nested in
  // another leaves the outer one's scope standing.
  let insideContainer = false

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
    currentTextBlock = reportedNodeAliases.get(node) ?? node
    // Both transforms move and re-parent leaves, never rebuild them, so
    // the escaping planned above (keyed by leaf identity) still lines up.
    const escapedText = (leaf: ToolkitTextNode) => escapedTextByNode.get(leaf)
    const hardBreak =
      currentTagBreak === undefined
        ? hardBreakOutput
        : tagHardBreak(currentTagBreak === 'cell')
    const children = lowerCodeMarks(
      moveTrailingBreaksOutOfMarks(
        tree,
        classifyMark,
        currentTagBreak === undefined && hardBreakEndsLine,
      ),
      classifyMark,
      escapedText,
      hardBreak,
    )
    const {encodedLeaves, backslashBreaks, underscoredMarks} =
      encodeDelimiterNeighbours(children, classifyMark, escapedText, hardBreak)
    for (const [leaf, text] of encodedLeaves) {
      escapedTextByNode.set(leaf, text)
    }
    for (const leaf of backslashBreaks) {
      backslashBreakNodes.add(leaf)
    }
    for (const mark of underscoredMarks) {
      underscoredEms.add(mark)
    }
    for (const run of findTouchingCodeSpans(children, classifyMark)) {
      mergedCodeSpanText.set(run.target, run.text)
      for (const absorbed of run.absorbed) {
        absorbedCodeSpans.add(absorbed)
        reportDegradation?.({
          type: 'code-spans-merged',
          message: serializeDegradationMessage['code-spans-merged'](),
          snippet: truncateSnippet(run.text),
          node: absorbed,
          owner: currentTextBlock ?? absorbed,
        })
      }
    }
    const rendered = children
      .map((child, i) =>
        renderNode({node: child, isInline: true, index: i, renderNode}),
      )
      .join('')
    currentTextBlock = enclosingTextBlock
    return rendered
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
    // A container marks the arguments it renders its content with, so the
    // mark survives a custom renderer that wraps `renderNode` and forwards
    // its arguments. Everything rendered below that content is inside the
    // container too, so the mark opens a scope rather than applying to the
    // one call: a callout reached through a text block's inline object is
    // as enclosed as one reached directly.
    if (!isInsideContainer(options)) {
      return dispatch(options)
    }
    const enclosing = insideContainer
    insideContainer = true
    try {
      return dispatch(options)
    } finally {
      insideContainer = enclosing
    }
  }

  function dispatch<N extends TypedObject>(options: Serializable<N>): string {
    const {node, index, isInline} = options

    if (isPortableTextListItemBlock(node)) {
      return renderListItem(node, index)
    }

    if (isPortableTextToolkitSpan(node)) {
      return renderSpan(node)
    }

    if (isPortableTextBlock(node)) {
      const isListItemFirstBlock = consumeListItemFirstBlock(node)
      return isContainerContent(options)
        ? renderContainerContent(node, index, isInline, isListItemFirstBlock)
        : renderBlock(node, index, isInline, isListItemFirstBlock)
    }

    if (isPortableTextToolkitTextNode(node)) {
      return renderText(node)
    }

    return renderCustomBlock(node, index, isInline)
  }

  /**
   * A container prefixes every line of the content it holds, and a block
   * style's marker only reaches the line it opens, so the style survives
   * exactly when the renderers kept the block on one line. What they write
   * is the only thing that answers that: which fields a renderer reads is
   * its own business (a `link` markDef's `title`, an inline object's
   * fields, or no field at all), so the block is written with its style
   * and the output decides. A second line would carry the container's
   * prefix without the style's marker, which is how a `# foo` whose text
   * ran on came back split in two, so the block is written again as the
   * plain paragraph the root wrote before the style was kept at all.
   *
   * A one-line rendering needs no closer look: the container prefixes it
   * once, and GFM strips exactly that prefix again, so the line is read in
   * the block context it was written for, the one the root writes into.
   *
   * CommonMark ends a line at a `\r` as well as a `\n`, while the
   * container splits on `\n` alone, so a bare `\r` would hand the reader
   * an unprefixed line and counts as a break here too.
   */
  function renderContainerContent(
    node: PortableTextBlock,
    index: number,
    isInline: boolean,
    isListItem: boolean,
  ): string {
    const rendered = renderBlock(node, index, isInline, isListItem)
    if (!/[\r\n]/.test(rendered)) {
      return rendered
    }
    const enclosingSuppression = suppressLosses
    suppressLosses = true
    try {
      return renderBlock(
        {...node, style: 'normal'},
        index,
        isInline,
        isListItem,
      )
    } finally {
      suppressLosses = enclosingSuppression
    }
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

  /**
   * What the renderer that will run for `node` writes around its
   * children, by identity of the renderer itself. Only the library's own
   * renderers are classified: what any other renderer writes, and
   * whether it writes its children at all, is unknowable without running
   * it, and running it is not an option (rendering reports degradations,
   * and a nested code span's output would be counted before its run is
   * settled). Probing with a placeholder would not answer the question
   * either: a renderer that returns its `text` and one that returns its
   * `children` are indistinguishable when both are handed the same
   * placeholder, yet only the second leaves the code spans around it
   * touching.
   */
  function classifyMark(node: ToolkitNestedPortableTextSpan): MarkOutput {
    const renderer = renderers.marks[node.markType] ?? renderers.unknownMark
    if (renderer === DefaultCodeRenderer) {
      return 'code-span'
    }
    if (renderer === DefaultUnknownMarkRenderer) {
      return 'nothing'
    }
    if (renderer === DefaultLinkRenderer) {
      // The link renderer hands its children back unwrapped when it
      // refuses the href, and writes `[...](...)` otherwise. Read the
      // href exactly as that renderer reads it. A link is read wherever
      // it is written, so its syntax needs no flanking.
      return uriLooksSafe(
        (node.markDef as {href?: string} | undefined)?.href || '',
      )
        ? {opens: '[', closes: ')', flanking: false}
        : 'nothing'
    }
    return LIBRARY_MARK_SYNTAX.get(renderer) ?? 'opaque'
  }

  function renderSpan(node: ToolkitNestedPortableTextSpan): string {
    if (absorbedCodeSpans.has(node)) {
      return ''
    }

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

    const children = node.children.map((child, childIndex) =>
      renderNode({node: child, index: childIndex, isInline: true, renderNode}),
    )

    if (underscoredEms.has(node) && span === DefaultEmRenderer) {
      return `_${children.join('')}_`
    }

    return span({
      text: mergedCodeSpanText.get(node) ?? spanToPlainText(node),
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
    const options = {
      value,
      isInline,
      index,
      renderNode,
    }

    return component(insideContainer ? markInsideContainer(options) : options)
  }

  return renderNode
}
