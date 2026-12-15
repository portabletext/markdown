import {
  isPortableTextToolkitSpan,
  isPortableTextToolkitTextNode,
  spanToPlainText,
  type ToolkitNestedPortableTextSpan,
  type ToolkitTextNode,
} from '@portabletext/toolkit'

type TreeNode = ToolkitNestedPortableTextSpan['children'][number]

const CODE_MARK = 'code'

/** The text a leaf is written as, escapes included; `undefined` if it has none. */
type EscapedText = (node: ToolkitTextNode) => string | undefined

/**
 * What the renderer that will run for a mark node writes around its
 * children, as far as this module can know it:
 *
 * - `code-span`, the library's own `code` renderer, which writes a
 *   backtick fence around verbatim text;
 * - a `MarkSyntax`, another library renderer that writes syntax of its
 *   own;
 * - `nothing`, a library renderer that hands its children straight back,
 *   which is what the default renderers do for an unregistered decorator
 *   or annotation and for a link whose href the link renderer refuses;
 * - `opaque`, a renderer the library did not write, whose output it
 *   therefore cannot predict.
 */
export type MarkOutput = 'code-span' | 'nothing' | 'opaque' | MarkSyntax

/**
 * The syntax a library mark renderer writes around its children: the
 * character it opens with, the character it closes with, and whether GFM
 * reads that syntax as a mark only where its delimiters flank what they
 * wrap. `**`, `_` and `~~` are read that way, an HTML tag and a link are
 * read wherever they are written.
 */
export interface MarkSyntax {
  opens: string
  closes: string
  flanking: boolean
}

type ClassifyMark = (node: ToolkitNestedPortableTextSpan) => MarkOutput

/**
 * Whether anything below `node` renders through a renderer the library
 * did not write. Both passes here rewrite the tree around what the
 * library's own renderers will write, so a mark they cannot predict
 * stops them.
 */
function holdsOpaqueMark(
  node: ToolkitNestedPortableTextSpan,
  classify: ClassifyMark,
): boolean {
  return node.children.some(
    (child) =>
      isPortableTextToolkitSpan(child) &&
      (classify(child) === 'opaque' || holdsOpaqueMark(child, classify)),
  )
}

/**
 * Rewrites `buildMarksTree`'s output so a `code` mark sits innermost,
 * wrapping nothing but text.
 *
 * The toolkit nests marks for HTML-like output, where a `<code>` element
 * can hold other elements and one element can cover several adjacent
 * Portable Text spans. It orders decorators by a fixed preference, which
 * puts `code` outside `strike-through` and `underline`, and it hoists a
 * mark shared by adjacent spans above the marks only some of them carry,
 * which puts `code` outside a neighbouring `strong`, `em` or link.
 * Markdown has neither property: a code span holds verbatim text, so
 * every other mark has to wrap the code span rather than sit inside it,
 * and one code span covering several Portable Text spans leaves nowhere
 * to write the marks that only some of them carry.
 *
 * Leaf identity and leaf order are untouched, so an escaping plan keyed
 * to the leaves still lines up.
 */
export function lowerCodeMarks(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
): Array<TreeNode> {
  return lowerNodes(nodes, classify, escaped, undefined, undefined)
}

/**
 * `before` and `after` are the code points written on either side of
 * `nodes` by whatever encloses them, `undefined` at a line edge. A mark
 * lowered out of a fence has to read as that mark where it lands, and
 * `**`, `_` and `~~` only do so next to the right neighbours.
 */
function lowerNodes(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  before: string | undefined,
  after: string | undefined,
): Array<TreeNode> {
  return nodes.flatMap((node, index): Array<TreeNode> => {
    if (!isPortableTextToolkitSpan(node)) {
      return [node]
    }
    const output = classify(node)
    // An opaque mark writes whatever its renderer says, around children
    // it may not even use, so the nesting it was handed is the only one
    // it was written against: leave it, and everything under it, alone.
    if (output === 'opaque') {
      return [node]
    }
    const nodeBefore =
      writtenBefore(nodes, index, classify, escaped, false) ?? before
    const nodeAfter =
      writtenAfter(nodes, index, classify, escaped, false) ?? after
    if (
      node.markType !== CODE_MARK ||
      output !== 'code-span' ||
      holdsOpaqueMark(node, classify)
    ) {
      const syntax = typeof output === 'object' ? output : undefined
      return [
        {
          ...node,
          children: lowerNodes(
            node.children,
            classify,
            escaped,
            syntax ? edgeCodePoint(syntax.opens, 'last') : nodeBefore,
            syntax ? edgeCodePoint(syntax.closes, 'first') : nodeAfter,
          ),
        },
      ]
    }
    // A code span holding no text has no text to distribute, and every
    // form lowering could give it writes the same bare fence this one
    // does. Leave it as the toolkit built it.
    if (!node.children.some(holdsText)) {
      return [node]
    }
    // Lowering writes a mark the reader would not read back as that mark.
    // Leave the whole code span as the toolkit built it, which is the one
    // form that adds no characters: the code renderer writes the span's
    // text and the mark writes nothing at all.
    if (
      !loweredMarksFlank(
        node.children,
        classify,
        escaped,
        nodeBefore,
        nodeAfter,
      )
    ) {
      return [node]
    }
    return distributeCodeMark(node, node.children, node._key, classify)
  })
}

/**
 * Whether every flanking-syntax mark that lowering `children` out of a
 * code fence would write lands where GFM reads its delimiters as
 * flanking, and so as that mark.
 *
 * Lowering wraps each run of leaves inside the fence in a fence of its
 * own, so inside the code span a mark's neighbour is always a backtick or
 * another mark's delimiter. Only the code span's own neighbours,
 * `before` and `after`, can be text, and only the outermost marks of the
 * span see them.
 */
function loweredMarksFlank(
  children: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  before: string | undefined,
  after: string | undefined,
): boolean {
  return children.every((child, index) => {
    // A mark holding no text writes neither delimiters nor a fence, so
    // lowering writes nothing where it stands and nothing to read back.
    if (!isPortableTextToolkitSpan(child) || !child.children.some(holdsText)) {
      return true
    }
    const output = classify(child)
    const childBefore =
      writtenBefore(children, index, classify, escaped, true) ?? before
    const childAfter =
      writtenAfter(children, index, classify, escaped, true) ?? after
    const syntax = typeof output === 'object' ? output : undefined
    if (
      syntax?.flanking &&
      !(
        delimiterFlanks(childBefore, edgeCodePoint(syntax.opens, 'first')) &&
        delimiterFlanks(childAfter, edgeCodePoint(syntax.closes, 'last'))
      )
    ) {
      return false
    }
    return loweredMarksFlank(
      child.children,
      classify,
      escaped,
      syntax ? edgeCodePoint(syntax.opens, 'last') : childBefore,
      syntax ? edgeCodePoint(syntax.closes, 'first') : childAfter,
    )
  })
}

/**
 * Whether a delimiter run with `neighbour` on its outer side and a
 * backtick fence on its inner side is flanking, and so read as a
 * delimiter.
 *
 * A delimiter run is left-flanking when nothing follows it but
 * non-whitespace, and, where that is punctuation, whitespace or
 * punctuation precedes it; right-flanking is the mirror. A fence starts
 * and ends with a backtick, so the inner side is always punctuation and
 * the outer side decides. The start and the end of a line count as
 * whitespace.
 *
 * `neighbour` matching the delimiter's own character would merge the two
 * into one longer run, which reads as neither delimiter.
 */
function delimiterFlanks(
  neighbour: string | undefined,
  delimiter: string | undefined,
): boolean {
  if (neighbour === undefined) {
    return true
  }
  if (neighbour === delimiter) {
    return false
  }
  return WHITESPACE.test(neighbour) || GFM_PUNCTUATION.test(neighbour)
}

/**
 * The character a `code` fence opens and closes with. Lowering wraps
 * every run of leaves inside a code span in a fence of its own, so a mark
 * lowered with it always has one of these on its inner side.
 */
const CODE_FENCE = '`'

/**
 * Stands in for a code point a renderer the library did not write puts
 * out. It is neither whitespace nor punctuation, so a delimiter next to
 * it is read as not flanking, which is the safe answer when the real
 * character is unknown.
 */
const UNKNOWN_WRITTEN = '\0'

const WHITESPACE = /\s/

/**
 * The characters GFM counts as punctuation when deciding whether a
 * delimiter run flanks: the ASCII punctuation set, and every character in
 * a Unicode `P` (Punctuation) category. The `S` (Symbol) categories are
 * not in it, as GitHub shows: `+~~b~~+` is struck through (`+` is ASCII
 * punctuation) while `\u00a9~~b~~\u00a9` is not.
 */
const GFM_PUNCTUATION = /^(?:[!-/:-@[-`{-~]|\p{P})$/u

/**
 * The last code point written before `nodes[index]`, or `undefined` when
 * nothing before it writes anything.
 *
 * Set `insideCodeSpan` for nodes sitting inside a `code` mark being
 * lowered: there every leaf ends up inside a fence of its own, so it
 * writes a backtick rather than its own text.
 */
function writtenBefore(
  nodes: ReadonlyArray<TreeNode>,
  index: number,
  classify: ClassifyMark,
  escaped: EscapedText,
  insideCodeSpan: boolean,
): string | undefined {
  for (let before = index - 1; before >= 0; before--) {
    const written = writtenBy(
      nodes[before]!,
      classify,
      escaped,
      insideCodeSpan,
      'last',
    )
    if (written !== undefined) {
      return written
    }
  }
  return undefined
}

/** The first code point written after `nodes[index]`, mirroring `writtenBefore`. */
function writtenAfter(
  nodes: ReadonlyArray<TreeNode>,
  index: number,
  classify: ClassifyMark,
  escaped: EscapedText,
  insideCodeSpan: boolean,
): string | undefined {
  for (let after = index + 1; after < nodes.length; after++) {
    const written = writtenBy(
      nodes[after]!,
      classify,
      escaped,
      insideCodeSpan,
      'first',
    )
    if (written !== undefined) {
      return written
    }
  }
  return undefined
}

/**
 * The first or last code point `node` writes, or `undefined` when it
 * writes nothing.
 *
 * A leaf answers from its text as written, escapes included: a
 * backslash escape is part of what sits next to a delimiter, and a
 * leaf's first or last character is not always the raw text's.
 */
function writtenBy(
  node: TreeNode,
  classify: ClassifyMark,
  escaped: EscapedText,
  insideCodeSpan: boolean,
  end: 'first' | 'last',
): string | undefined {
  if (!isPortableTextToolkitSpan(node)) {
    if (!holdsText(node)) {
      return undefined
    }
    if (insideCodeSpan) {
      return CODE_FENCE
    }
    return isPortableTextToolkitTextNode(node)
      ? writtenEdge(escaped(node) ?? node.text, end)
      : // An inline object writes text of its own.
        UNKNOWN_WRITTEN
  }
  if (!node.children.some(holdsText)) {
    // Whatever it would write around nothing is dropped with its text.
    return undefined
  }
  const output = classify(node)
  if (output === 'opaque') {
    return UNKNOWN_WRITTEN
  }
  if (output === 'code-span') {
    return CODE_FENCE
  }
  if (output === 'nothing') {
    return end === 'last'
      ? writtenBefore(
          node.children,
          node.children.length,
          classify,
          escaped,
          insideCodeSpan,
        )
      : writtenAfter(node.children, -1, classify, escaped, insideCodeSpan)
  }
  return edgeCodePoint(end === 'last' ? output.closes : output.opens, end)
}

/**
 * The first or last code point of a leaf's escaped text, as GFM reads it.
 *
 * A backslash escapes only when ASCII punctuation follows it and an even
 * number of backslashes precede it. At the end of the text that is the
 * last two characters; at the start it is the first two. The escaped
 * character is literal punctuation, so a backslash is returned for it:
 * punctuation that is never a delimiter character, which keeps it from
 * merging into a delimiter run. Any other backslash is the written edge itself, and
 * so is an entity reference's `&` or `;`.
 */
function writtenEdge(text: string, end: 'first' | 'last'): string | undefined {
  const point = edgeCodePoint(text, end)
  if (point === undefined) {
    return undefined
  }
  if (end === 'first') {
    return point === '\\' && ASCII_PUNCTUATION.test(text[1] ?? '')
      ? ESCAPED_PUNCTUATION
      : point
  }
  if (!ASCII_PUNCTUATION.test(point)) {
    return point
  }
  let backslashes = 0
  for (let i = text.length - 2; i >= 0 && text[i] === '\\'; i--) {
    backslashes++
  }
  return backslashes % 2 === 1 ? ESCAPED_PUNCTUATION : point
}

const ASCII_PUNCTUATION = /^[!-/:-@[-`{-~]$/

/**
 * Stands in for a character written as a backslash escape: literal ASCII
 * punctuation, which flanks like any punctuation but is never the
 * delimiter character, so it cannot join a delimiter run.
 */
const ESCAPED_PUNCTUATION = '\\'

/** The first or last full code point of `text`, surrogate pair included. */
function edgeCodePoint(
  text: string,
  end: 'first' | 'last',
): string | undefined {
  const points = Array.from(text)
  return end === 'last' ? points.at(-1) : points[0]
}

/**
 * Pushes one `code` wrapper down through `children`: every other mark
 * node holding text keeps its place and gets the `code` wrapper inside it
 * instead, while each run of leaves between those nodes gets a wrapper of
 * its own. A run is not split on a `'\n'` leaf, so a code span holding a
 * hard break still writes as one code span.
 *
 * A mark node holding no text splits nothing and gets no wrapper: it
 * wrapped a stretch of the code span that writes nothing, so the fences
 * and delimiters lowering it would produce are the only thing anyone
 * would read. Its own delimiters go (`unwrapTextlessMarks`), and a run
 * left with no text of its own is written without a wrapper.
 *
 * `spanKey` is the `_key` the wrappers made here carry, so a degradation
 * reported against one still names a real span: the toolkit puts the
 * first covered span's `_key` on a wrapper covering several, and a
 * wrapper lowered inside another mark node holds exactly that node's own
 * span, whose `_key` the node carries.
 */
function distributeCodeMark(
  codeNode: ToolkitNestedPortableTextSpan,
  children: ReadonlyArray<TreeNode>,
  spanKey: string | undefined,
  classify: ClassifyMark,
): Array<TreeNode> {
  const lowered: Array<TreeNode> = []
  let run: Array<TreeNode> = []

  const flushRun = () => {
    if (run.length === 0) {
      return
    }
    lowered.push(
      ...(run.some(holdsText)
        ? [{...codeNode, _key: spanKey, children: run}]
        : run),
    )
    run = []
  }

  for (const child of children) {
    if (isPortableTextToolkitSpan(child)) {
      if (!child.children.some(holdsText)) {
        run.push(...unwrapTextlessMarks([child], classify))
        continue
      }
      flushRun()
      lowered.push({
        ...child,
        children: distributeCodeMark(
          codeNode,
          child.children,
          child._key ?? spanKey,
          classify,
        ),
      })
      continue
    }
    run.push(child)
  }
  flushRun()

  return lowered
}

/** Whether `node` holds any text that gets written. */
function holdsText(node: TreeNode): boolean {
  if (isPortableTextToolkitSpan(node)) {
    return node.children.some(holdsText)
  }
  if (isPortableTextToolkitTextNode(node)) {
    return node.text !== ''
  }
  // An inline object writes text of its own.
  return true
}

/**
 * Drops the mark nodes that would write delimiters around nothing,
 * keeping their children in their place. A mark node whose renderer
 * writes nothing is kept instead of dropped, so that renderer still runs
 * and still reports the decorator or annotation it drops.
 *
 * Only ever called on nodes holding no text, where a renderer the library
 * did not write cannot be reached: `lowerCodeMarks` leaves a code span
 * holding one of those alone.
 */
function unwrapTextlessMarks(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
): Array<TreeNode> {
  return nodes.flatMap((node): Array<TreeNode> => {
    if (!isPortableTextToolkitSpan(node)) {
      return [node]
    }
    const children = unwrapTextlessMarks(node.children, classify)
    return classify(node) === 'nothing' ? [{...node, children}] : children
  })
}

/**
 * A run of code spans that would be written with nothing between them,
 * and so cannot be written apart.
 */
export interface TouchingCodeSpanRun {
  /** The first code span of the run, which writes the whole run's text. */
  target: ToolkitNestedPortableTextSpan
  /** That whole text, every following span of the run included. */
  text: string
  /** The rest of the run, in order, whose text the target takes over. */
  absorbed: Array<ToolkitNestedPortableTextSpan>
}

/**
 * Finds every run of two or more code spans that the marks around them
 * cannot keep apart.
 *
 * Markdown reads two touching code spans as a single code span holding
 * the backticks between them (`` `a``b` `` is one span of the text
 * ``a``b``), and widening either fence only moves the boundary, so a run
 * like this has no valid form that writes its spans apart. Writing the
 * run as one code span is the closest valid form: the text survives, the
 * boundary between the spans does not.
 *
 * Two code spans touch when everything between them writes nothing:
 * empty text, and marks whose renderer hands its children straight back,
 * which is what the default renderers do for an unregistered decorator
 * or annotation and for a link whose href the link renderer refuses.
 * `classify` answers, for one mark node, which of those a renderer is.
 *
 * Only spans the library's own `code` renderer writes can be merged, and
 * only across marks it wrote itself. A renderer it did not write may put
 * out anything at all, including nothing, so neither the fences it would
 * merge nor the gap it would merge them across is knowable here; such a
 * mark ends the run instead, leaving that stretch rendered the way it
 * would have been without this pass.
 */
export function findTouchingCodeSpans(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
): Array<TouchingCodeSpanRun> {
  const runs: Array<Array<ToolkitNestedPortableTextSpan>> = []
  let currentRun: Array<ToolkitNestedPortableTextSpan> | undefined
  let separated = true

  const visit = (children: ReadonlyArray<TreeNode>): void => {
    for (const child of children) {
      if (isPortableTextToolkitSpan(child)) {
        const output = classify(child)
        if (child.markType === CODE_MARK && output === 'code-span') {
          if (separated || !currentRun) {
            currentRun = []
            runs.push(currentRun)
          }
          currentRun.push(child)
          separated = false
          continue
        }
        if (output === 'opaque') {
          // Unknowable output on either side of unknowable children.
          separated = true
          continue
        }
        // A mark's delimiters land on both sides of what it wraps, so
        // they separate the code span before it from the first one
        // inside it, and the last one inside from whatever follows.
        const separates = output !== 'nothing'
        separated ||= separates
        visit(child.children)
        separated ||= separates
        continue
      }
      if (isPortableTextToolkitTextNode(child)) {
        separated ||= child.text !== ''
        continue
      }
      // An inline object writes text of its own.
      separated = true
    }
  }
  visit(nodes)

  return runs
    .filter((run) => run.length > 1)
    .map(([target, ...absorbed]) => ({
      target: target!,
      text: [target!, ...absorbed].map(spanToPlainText).join(''),
      absorbed,
    }))
}
