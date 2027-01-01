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
 * wrap. `*`, `**`, `_` and `~~` are read that way, an HTML tag and a link are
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
 * Moves each line break that ends a bold, italic or strike-through mark
 * to just after that mark, so the mark closes before the break.
 *
 * A closing `*`, `**` or `~~` right after a line ending is not
 * right-flanking, so a reader shows it as literal characters: `*foo  \n*`
 * is not italic `foo`. Written as `*foo*  \n`, it is.
 *
 * Only a break that ends a written line moves (`breaksEndLines`); a tag
 * break such as `<br>` is not a line ending and reads fine inside a mark.
 * A break moves out through marks whose syntax is flanking, and through
 * marks that write nothing, and stops at everything else: a link or an
 * underline closes with a break inside it just as well, and a code span
 * or a renderer the library did not write is not looked into. A flanking
 * mark left with nothing to write is dropped.
 *
 * Leaves are only moved, never rebuilt, so an escaping plan keyed to the
 * leaves still lines up.
 */
export function moveTrailingBreaksOutOfMarks(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  breaksEndLines: boolean,
): Array<TreeNode> {
  if (!breaksEndLines) {
    return [...nodes]
  }
  return nodes.flatMap((node): Array<TreeNode> => {
    if (!isPortableTextToolkitSpan(node)) {
      return [node]
    }
    const output = classify(node)
    if (output === 'code-span' || output === 'opaque') {
      return [node]
    }
    const children = moveTrailingBreaksOutOfMarks(
      node.children,
      classify,
      breaksEndLines,
    )
    const transparent =
      output === 'nothing' || (typeof output === 'object' && output.flanking)
    if (!transparent) {
      return [{...node, children}]
    }
    // What writes nothing after the break, such as the empty text leaves
    // the toolkit leaves around it or a mark around no text that writes
    // no syntax, doesn't separate the break from the mark's end.
    let end = children.length
    while (
      end > 0 &&
      children
        .slice(end - 1, end)
        .every(
          (child) => isEmptyOrBreak(child) || writesNothing(child, classify),
        )
    ) {
      end--
    }
    const tail = children.slice(end)
    if (!tail.some(isBreak)) {
      return [{...node, children}]
    }
    const rest = children.slice(0, end)
    // A flanking mark left around no text would write its delimiters
    // around nothing, so it goes, along with the empty flanking marks it
    // held; any other mark it held stays, so its renderer still runs.
    if (output !== 'nothing' && !rest.some(holdsText)) {
      return [
        ...unwrapEmptyFlankingMarks(rest, classify),
        ...unwrapEmptyFlankingMarks(tail, classify),
      ]
    }
    return [
      {...node, children: rest},
      ...unwrapEmptyFlankingMarks(tail, classify),
    ]
  })
}

function isBreak(node: TreeNode): boolean {
  return isPortableTextToolkitTextNode(node) && node.text === '\n'
}

/**
 * Whether a mark node writes nothing at all: it holds no text, and it and
 * every mark below it either write no syntax of their own or write
 * flanking syntax, which `unwrapEmptyFlankingMarks` drops around nothing.
 */
function writesNothing(node: TreeNode, classify: ClassifyMark): boolean {
  if (!isPortableTextToolkitSpan(node)) {
    return isPortableTextToolkitTextNode(node) && node.text === ''
  }
  const output = classify(node)
  return (
    (output === 'nothing' || (typeof output === 'object' && output.flanking)) &&
    node.children.every((child) => writesNothing(child, classify))
  )
}

/**
 * Drops the flanking marks that hold no text, keeping their children in
 * their place, so their delimiters aren't written around nothing. Every
 * other mark stays, so its renderer still runs and still reports what it
 * drops.
 */
function unwrapEmptyFlankingMarks(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
): Array<TreeNode> {
  return nodes.flatMap((node): Array<TreeNode> => {
    if (!isPortableTextToolkitSpan(node)) {
      return [node]
    }
    const children = unwrapEmptyFlankingMarks(node.children, classify)
    const output = classify(node)
    return typeof output === 'object' && output.flanking && !holdsText(node)
      ? children
      : [{...node, children}]
  })
}

function isEmptyOrBreak(node: TreeNode): boolean {
  return (
    isBreak(node) || (isPortableTextToolkitTextNode(node) && node.text === '')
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
 * A code span whose lowered marks would write a delimiter run the reader
 * would not read as that mark, even after `encodeDelimiterNeighbours`
 * has done what it can, is left as the toolkit built it, which is the one
 * form that adds no characters: the code renderer writes the span's text
 * and the marks write nothing at all. Lowering one code span changes what
 * is written beside another, so every code span is lowered first and the
 * ones that don't read are put back until the rest all read.
 *
 * Leaf identity and leaf order are untouched, so an escaping plan keyed
 * to the leaves still lines up.
 */
export function lowerCodeMarks(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  hardBreak: string,
): Array<TreeNode> {
  const kept = new Set<ToolkitNestedPortableTextSpan>()
  for (;;) {
    const loweredFrom = new Map<TreeNode, ToolkitNestedPortableTextSpan>()
    const lowered = lowerNodes(nodes, classify, kept, loweredFrom)
    const unread = planDelimiters(
      lowered,
      classify,
      escaped,
      hardBreak,
    ).unreadMarks
    const toKeep = new Set<ToolkitNestedPortableTextSpan>()
    for (const mark of unread) {
      const codeSpan = loweredFrom.get(mark)
      if (codeSpan) {
        toKeep.add(codeSpan)
      }
    }
    if (toKeep.size === 0) {
      return lowered
    }
    for (const codeSpan of toKeep) {
      kept.add(codeSpan)
    }
  }
}

/**
 * Lowers every code span below `nodes` but the ones in `kept`, recording
 * in `loweredFrom` which code span each mark node lowering made came out
 * of.
 */
function lowerNodes(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  kept: ReadonlySet<ToolkitNestedPortableTextSpan>,
  loweredFrom: Map<TreeNode, ToolkitNestedPortableTextSpan>,
): Array<TreeNode> {
  return nodes.flatMap((node): Array<TreeNode> => {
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
    if (
      node.markType !== CODE_MARK ||
      output !== 'code-span' ||
      holdsOpaqueMark(node, classify)
    ) {
      return [
        {
          ...node,
          children: lowerNodes(node.children, classify, kept, loweredFrom),
        },
      ]
    }
    // A code span holding no text has no text to distribute, and every
    // form lowering could give it writes the same bare fence this one
    // does. Leave it as the toolkit built it.
    if (!node.children.some(holdsText) || kept.has(node)) {
      return [node]
    }
    return distributeCodeMark(
      node,
      node.children,
      node._key,
      classify,
      loweredFrom,
    )
  })
}

/**
 * The text each leaf is written as once the characters beside `*`
 * delimiter runs are encoded where they need to be, for every leaf that
 * changes.
 *
 * GitHub and the package's own reader (markdown-it) read a `*` run as
 * an em or strong delimiter only when it flanks what it wraps, judged on
 * the characters written on either side of the whole run, so `**a *b***`
 * and `*a***b**` read as the marks they were written for while `x**.y**`
 * and `x* y*z` don't. Where a run doesn't flank, the leaf text beside it
 * is written as a numeric character reference: a reference reads as the
 * character it stands for, while its `&` and `;` count as punctuation for
 * flanking, so `x**.y**` becomes `&#x78;**.y**` and `x* y*z` becomes
 * `&#x78;*&#x20;y*z`.
 *
 * Only leaf text is encoded, one whole written token at a time (a
 * backslash escape or a reference already written counts as one token,
 * and needs no encoding of its own). Syntax, a code span's fence and
 * whatever a renderer the library did not write puts out are never
 * touched, so a run that only those could fix is left as it is.
 */
export function encodeDelimiterNeighbours(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  hardBreak: string,
): DelimiterEncoding {
  const {encodedLeaves, backslashBreaks, underscoredMarks} = planDelimiters(
    nodes,
    classify,
    escaped,
    hardBreak,
  )
  return {encodedLeaves, backslashBreaks, underscoredMarks}
}

/** What `encodeDelimiterNeighbours` changes. */
export interface DelimiterEncoding {
  /** The text of every leaf an encoding changes. */
  encodedLeaves: Map<ToolkitTextNode, string>
  /**
   * Hard breaks to write as a backslash break: a `*` run alone at the
   * start of a line, followed by `'  \n'`, reads as an empty bullet list
   * item, and followed by a backslash break it doesn't.
   */
  backslashBreaks: Set<ToolkitTextNode>
  /**
   * The `em` marks to write with `_`: the ones with a delimiter directly
   * against a `**` delimiter. Written as `*` there, the two would be one
   * run of three or more `*`, and the readers pair those by a rule that
   * doesn't always give the em and the strong back (`***a**b**c***`).
   */
  underscoredMarks: Set<ToolkitNestedPortableTextSpan>
}

/**
 * One thing written to the line, as a delimiter run's neighbour sees it:
 * a token of a leaf's text, a character of a mark's syntax, or a stretch
 * of output that is never edited (a code span's fence, a hard break, an
 * inline object, a renderer the library did not write).
 */
interface Written {
  /** The code point a delimiter run after this one sees. */
  first: string
  /** The code point a delimiter run before this one sees. */
  last: string
  /**
   * `*` or `~` when this is one bare delimiter character, which joins
   * the characters like it on either side into one run.
   */
  delimiter: string | undefined
  /** Set for a token of leaf text: the leaf, and the token's index in it. */
  leaf: {node: ToolkitTextNode; token: number} | undefined
  /** The written text, for a token of leaf text. */
  text?: string
  /** Set for a hard break. */
  hardBreak?: ToolkitTextNode
  /** Set for a delimiter character a mark's syntax writes. */
  syntax:
    | {mark: ToolkitNestedPortableTextSpan; opens: boolean; holdsText: boolean}
    | undefined
}

interface DelimiterPlan extends DelimiterEncoding {
  /** Marks with a delimiter run that doesn't read even after encoding. */
  unreadMarks: Set<ToolkitNestedPortableTextSpan>
}

/**
 * The break the library's own hard-break renderer writes, the only one
 * written as a backslash break in its place.
 */
const DEFAULT_HARD_BREAK = '  \n'

/**
 * Plans the encodings with every `em` that touches a `**` written as `_`,
 * then writes the ones whose `_` can't be made to open or close back as
 * `*`, until every `_` that is left reads.
 */
function planDelimiters(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  hardBreak: string,
): DelimiterPlan {
  const underscored = underscoredEms(nodes, classify, escaped, hardBreak)
  for (;;) {
    const plan = planWith(nodes, classify, escaped, hardBreak, underscored)
    const unreadEms = [...plan.unreadMarks].filter((mark) =>
      underscored.has(mark),
    )
    if (unreadEms.length === 0) {
      return plan
    }
    for (const mark of unreadEms) {
      underscored.delete(mark)
    }
  }
}

function planWith(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  hardBreak: string,
  underscoredMarks: Set<ToolkitNestedPortableTextSpan>,
): DelimiterPlan {
  const {written, tokensByLeaf} = writtenLine(
    nodes,
    classify,
    escaped,
    hardBreak,
    underscoredMarks,
  )
  // How each leaf token is rewritten: a numeric character reference, or
  // a backslash escape for a bare `*` or `_` (`escapedPunctuation`).
  const encoded = new Map<number, 'reference' | 'backslash'>()

  // A bare `*` the escaper left in a leaf (it judged it against the
  // plain text, where it didn't flank) joins the delimiter run a mark's
  // syntax writes next to it, and changes which delimiters pair up.
  // Written as `\*` it stays the leaf's own character.
  for (const run of delimiterRuns(written)) {
    if (run.delimiter === '~') {
      continue
    }
    for (let index = run.start; index < run.end; index++) {
      const item = written[index]!
      if (item.leaf) {
        encoded.set(index, 'backslash')
        written[index] = {...item, first: '\\', delimiter: undefined}
      }
    }
  }

  // The same holds for a bare `*` or `_` between other syntax (`~~*~~`),
  // where it flanks on both sides and can pair with a mark's delimiter of
  // the same character further along the line.
  const syntaxCharacters = new Set(
    written.filter((item) => item.syntax).map((item) => item.delimiter),
  )
  for (const run of delimiterRuns(written, true)) {
    if (!syntaxCharacters.has(run.delimiter)) {
      continue
    }
    for (let index = run.start; index < run.end; index++) {
      const item = written[index]!
      if (item.leaf && !encoded.has(index)) {
        encoded.set(index, 'backslash')
        written[index] = {...item, first: '\\', delimiter: undefined}
      }
    }
  }

  const runs = delimiterRuns(written)
  const unread = new Set<DelimiterRun>()

  // A `*` run at the start of a line, after at most three spaces,
  // followed by whitespace is a bullet list marker, which `_` never was.
  // Whitespace leaf text there is encoded; a hard break there is written
  // as a backslash break.
  const backslashBreaks = new Set<ToolkitTextNode>()
  for (const run of runs) {
    const next = written[run.end]
    if (
      run.delimiter !== '*' ||
      !startsLine(written, run.start) ||
      next === undefined
    ) {
      continue
    }
    if (next.leaf && WHITESPACE.test(next.first)) {
      encoded.set(run.end, 'reference')
    } else if (next.hardBreak && hardBreak === DEFAULT_HARD_BREAK) {
      backslashBreaks.add(next.hardBreak)
    }
  }

  // A run's neighbours are the only written items whose encoding can
  // change whether it reads, so encoding one re-judges the runs beside it.
  const runsBeside = new Map<number, Array<DelimiterRun>>()
  for (const run of runs) {
    for (const index of [run.start - 1, run.end]) {
      runsBeside.set(index, [...(runsBeside.get(index) ?? []), run])
    }
  }
  const queue = [...runs]
  for (let next = 0; next < queue.length; next++) {
    const run = queue[next]!
    const encodings = judgeRun(run, written, encoded)
    if (encodings === undefined) {
      unread.add(run)
      continue
    }
    unread.delete(run)
    for (const index of encodings) {
      encoded.set(index, 'reference')
      queue.push(...(runsBeside.get(index) ?? []).filter((r) => r !== run))
    }
  }

  // The escaper judged a bare `*` or `_` against the plain text around
  // it; a reference written beside it is punctuation, which can make it
  // flank where it didn't (`&#x78;*&#x20;* b*` reads `* b*` as closing
  // the em early). Escaped, it is literal whatever is beside it.
  for (const [index, encoding] of [...encoded]) {
    if (encoding !== 'reference') {
      continue
    }
    for (const beside of [index - 1, index + 1]) {
      const item = written[beside]
      if (
        item?.leaf &&
        !encoded.has(beside) &&
        (item.text === '*' || item.text === '_')
      ) {
        encoded.set(beside, 'backslash')
      }
    }
  }

  const encodedLeaves = new Map<ToolkitTextNode, string>()
  for (const [index, encoding] of encoded) {
    const leaf = written[index]!.leaf!
    const tokens = tokensByLeaf.get(leaf.node)!
    const token = tokens[leaf.token]!
    if (encoding === 'backslash') {
      tokens[leaf.token] = `\\${token}`
    } else {
      // A literal backslash written just before the reference would
      // escape its `&`, so it gets a backslash of its own.
      const previous = written[index - 1]
      const guard =
        !encoded.has(index - 1) && isBareBackslash(previous) ? '\\' : ''
      tokens[leaf.token] = guard + numericReference(token)
    }
    encodedLeaves.set(leaf.node, tokens.join(''))
  }

  const unreadMarks = new Set<ToolkitNestedPortableTextSpan>()
  for (const run of unread) {
    for (let index = run.start; index < run.end; index++) {
      const syntax = written[index]!.syntax
      if (syntax) {
        unreadMarks.add(syntax.mark)
      }
    }
  }
  return {encodedLeaves, backslashBreaks, underscoredMarks, unreadMarks}
}

/**
 * The `em` marks with a delimiter directly against a `**` delimiter,
 * judged on the line written with every em as `*`.
 */
function underscoredEms(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  hardBreak: string,
): Set<ToolkitNestedPortableTextSpan> {
  const {written} = writtenLine(nodes, classify, escaped, hardBreak, new Set())
  const underscored = new Set<ToolkitNestedPortableTextSpan>()
  const isStrongStar = (item: Written | undefined) => {
    const output = item?.syntax ? classify(item.syntax.mark) : undefined
    return (
      item?.delimiter === '*' &&
      typeof output === 'object' &&
      output.opens === '**'
    )
  }
  written.forEach((item, index) => {
    if (
      item.delimiter === '*' &&
      item.syntax &&
      isEmSyntax(classify(item.syntax.mark)) &&
      (isStrongStar(written[index - 1]) || isStrongStar(written[index + 1]))
    ) {
      underscored.add(item.syntax.mark)
    }
  })
  return underscored
}

function isEmSyntax(output: MarkOutput): boolean {
  return typeof output === 'object' && output.opens === '*'
}

/**
 * Everything `nodes` write, in order, as `renderNode` will write it.
 */
function writtenLine(
  nodes: ReadonlyArray<TreeNode>,
  classify: ClassifyMark,
  escaped: EscapedText,
  hardBreak: string,
  underscored: ReadonlySet<ToolkitNestedPortableTextSpan>,
): {
  written: Array<Written>
  tokensByLeaf: Map<ToolkitTextNode, Array<string>>
} {
  const written: Array<Written> = []
  const tokensByLeaf = new Map<ToolkitTextNode, Array<string>>()

  const fixed = (first: string, last = first) =>
    written.push({
      first,
      last,
      delimiter: undefined,
      leaf: undefined,
      syntax: undefined,
    })

  const syntax = (
    text: string,
    output: MarkSyntax,
    mark: ToolkitNestedPortableTextSpan,
    opens: boolean,
  ) => {
    if (!output.flanking) {
      fixed(edgeCodePoint(text, 'first')!, edgeCodePoint(text, 'last')!)
      return
    }
    const holdsTextBelow = mark.children.some(holdsText)
    for (const char of underscored.has(mark) ? '_' : text) {
      written.push({
        first: char,
        last: char,
        delimiter: DELIMITER_CHARACTERS.has(char) ? char : undefined,
        leaf: undefined,
        syntax: {mark, opens, holdsText: holdsTextBelow},
      })
    }
  }

  const visit = (node: TreeNode): void => {
    if (isPortableTextToolkitSpan(node)) {
      const output = classify(node)
      if (output === 'opaque') {
        fixed(UNKNOWN_WRITTEN)
        return
      }
      if (output === 'code-span') {
        fixed(CODE_FENCE)
        return
      }
      if (output === 'nothing') {
        node.children.forEach(visit)
        return
      }
      syntax(output.opens, output, node, true)
      node.children.forEach(visit)
      syntax(output.closes, output, node, false)
      return
    }
    if (!isPortableTextToolkitTextNode(node)) {
      // An inline object writes text of its own.
      fixed(UNKNOWN_WRITTEN)
      return
    }
    if (node.text === '') {
      return
    }
    if (node.text === '\n') {
      written.push({
        first: edgeCodePoint(hardBreak, 'first') ?? '\n',
        last: edgeCodePoint(hardBreak, 'last') ?? '\n',
        delimiter: undefined,
        leaf: undefined,
        syntax: undefined,
        hardBreak: node,
      })
      return
    }
    const tokens = writtenTokens(escaped(node) ?? node.text)
    tokensByLeaf.set(node, tokens)
    tokens.forEach((token, index) => {
      // Every delimiter is one UTF-16 unit, so length === 1 is enough for
      // the membership test below. It is not a code point count.
      const plain = token.length === 1
      written.push({
        first: edgeCodePoint(token, 'first')!,
        last: edgeCodePoint(token, 'last')!,
        delimiter: plain && DELIMITER_CHARACTERS.has(token) ? token : undefined,
        leaf: {node, token: index},
        text: token,
        syntax: undefined,
      })
    })
  }
  nodes.forEach(visit)

  return {written, tokensByLeaf}
}

/**
 * The delimiter characters whose runs this module judges: `*`, which
 * the em and strong renderers write, and `~`, which the strike-through
 * renderer writes.
 */
const DELIMITER_CHARACTERS = new Set(['*', '_', '~'])

/**
 * Splits a leaf's written text into the tokens a reader sees: a
 * backslash escape, a character reference, or one code point.
 */
function writtenTokens(text: string): Array<string> {
  const tokens: Array<string> = []
  let index = 0
  while (index < text.length) {
    CHARACTER_REFERENCE.lastIndex = index
    const codePoint = String.fromCodePoint(text.codePointAt(index)!)
    const token =
      (text[index] === '\\' && ASCII_PUNCTUATION.test(text[index + 1] ?? '')
        ? text.slice(index, index + 2)
        : CHARACTER_REFERENCE.exec(text)?.[0]) ?? codePoint
    tokens.push(token)
    index += token.length
  }
  return tokens
}

const CHARACTER_REFERENCE =
  /&(?:#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z][a-zA-Z0-9]{1,31});/y

/**
 * Whether `item` is a backslash written bare in leaf text, which escapes
 * whatever punctuation is written right after it.
 */
function isBareBackslash(item: Written | undefined): boolean {
  return item?.leaf !== undefined && item.text === '\\'
}

/**
 * Whether only up to three spaces stand between the start of the line
 * and the item at `index`, where CommonMark still reads a list marker.
 */
function startsLine(written: Array<Written>, index: number): boolean {
  for (let spaces = 0; spaces <= 3; spaces++) {
    const previous = written[index - 1 - spaces]
    if (previous === undefined || previous.last === '\n') {
      return true
    }
    if (previous.leaf === undefined || previous.text !== ' ') {
      return false
    }
  }
  return false
}

function numericReference(token: string): string {
  return `&#x${token.codePointAt(0)!.toString(16).toUpperCase()};`
}

/** A maximal run of one delimiter character, `written[start]` to `written[end - 1]`. */
interface DelimiterRun {
  start: number
  end: number
  delimiter: string
}

/** Every run that holds a delimiter some mark's syntax writes. */
function delimiterRuns(
  written: ReadonlyArray<Written>,
  leavesOnly = false,
): Array<DelimiterRun> {
  const runs: Array<DelimiterRun> = []
  let index = 0
  while (index < written.length) {
    const delimiter = written[index]!.delimiter
    if (delimiter === undefined) {
      index++
      continue
    }
    let end = index
    while (written[end]?.delimiter === delimiter) {
      end++
    }
    const slice = written.slice(index, end)
    if (
      leavesOnly
        ? slice.every((item) => item.leaf)
        : slice.some((item) => item.syntax)
    ) {
      runs.push({start: index, end, delimiter})
    }
    index = end
  }
  return runs
}

/**
 * Whether `run` reads as the delimiters its syntax wrote, given what is
 * encoded so far: the further items to encode if it can be made to read
 * (none if it reads already), `undefined` if it can't.
 *
 * A run that has to open a mark must be left-flanking and one that has
 * to close a mark right-flanking (CommonMark 0.31.2 section 6.2), under
 * both readers' definitions of punctuation (`READERS`). Only a `*` run
 * is ever made to read by encoding: where the inner neighbour is
 * whitespace it is encoded, and where a word character stands outside
 * punctuation the word character is. A `~` run is only judged: the
 * strike-through it writes is read as written or not at all.
 */
function judgeRun(
  run: DelimiterRun,
  written: ReadonlyArray<Written>,
  encoded: ReadonlyMap<number, 'reference' | 'backslash'>,
): Array<number> | undefined {
  const items = written.slice(run.start, run.end)
  const delimiters = items.filter((item) => item.syntax?.holdsText)
  const opens = delimiters.some((item) => item.syntax!.opens)
  const closes = delimiters.some((item) => !item.syntax!.opens)
  if (!opens && !closes) {
    return []
  }
  // Leaf text that joins the run changes its length, and so which
  // delimiters pair up; GitHub reads a `~` run longer than two as no
  // strike-through at all.
  if (
    items.some((item) => item.leaf) ||
    (run.delimiter === '~' && items.length !== 2)
  ) {
    return undefined
  }

  const before = run.start - 1
  const after = run.end
  const encodings: Array<number> = []
  const isEncoded = (index: number) =>
    encoded.has(index) || encodings.includes(index)
  const neighbour = (index: number, side: 'first' | 'last') => {
    if (encoded.get(index) === 'reference' || encodings.includes(index)) {
      return side === 'first' ? '&' : ';'
    }
    return written[index]?.[side]
  }

  for (;;) {
    const previous = neighbour(before, 'last')
    const next = neighbour(after, 'first')
    // A literal backslash right before the run escapes its first `*`.
    const escapesRun = !isEncoded(before) && isBareBackslash(written[before])
    const underscore = run.delimiter === '_'
    const opensFail =
      opens &&
      !READERS.every(
        (r) =>
          isLeftFlanking(previous, next, r) &&
          (!underscore || !isRightFlanking(previous, next, r) || r(previous)),
      )
    const closesFail =
      closes &&
      !READERS.every(
        (r) =>
          isRightFlanking(previous, next, r) &&
          (!underscore || !isLeftFlanking(previous, next, r) || r(next)),
      )
    if (!escapesRun && !opensFail && !closesFail) {
      return encodings
    }
    const target = escapesRun
      ? before
      : opensFail && isWhitespace(next)
        ? after
        : closesFail && isWhitespace(previous)
          ? before
          : opensFail
            ? before
            : after
    if (run.delimiter === '~' || !written[target]?.leaf || isEncoded(target)) {
      return undefined
    }
    encodings.push(target)
  }
}

/**
 * The two readers a delimiter has to read in: GitHub, which counts
 * ASCII punctuation and Unicode `P` (Punctuation) as punctuation, and
 * markdown-it, which counts Unicode `S` (Symbol) too. GitHub reads
 * `a*©b*` as em and markdown-it doesn't, so a run flanks here only if it
 * flanks for both.
 */
const READERS = [GFM_PUNCTUATION_TEST, MARKDOWN_IT_PUNCTUATION_TEST]

function isLeftFlanking(
  previous: string | undefined,
  next: string | undefined,
  isPunctuation: (char: string | undefined) => boolean,
): boolean {
  return (
    !isWhitespace(next) &&
    (!isPunctuation(next) || isWhitespace(previous) || isPunctuation(previous))
  )
}

function isRightFlanking(
  previous: string | undefined,
  next: string | undefined,
  isPunctuation: (char: string | undefined) => boolean,
): boolean {
  return (
    !isWhitespace(previous) &&
    (!isPunctuation(previous) || isWhitespace(next) || isPunctuation(next))
  )
}

/** The start and the end of a line count as whitespace. */
function isWhitespace(char: string | undefined): boolean {
  return char === undefined || WHITESPACE.test(char)
}

/**
 * The character a `code` fence opens and closes with.
 */
const CODE_FENCE = '`'

/**
 * Stands in for a code point a renderer the library did not write puts
 * out. It is neither whitespace nor punctuation, so a delimiter next to
 * it is read as not flanking, which is the safe answer when the real
 * character is unknown.
 */
const UNKNOWN_WRITTEN = '\0'

/**
 * Whitespace for both readers. JavaScript's `\s` covers each reader's
 * own set, and a character only one of them counts is safer treated as
 * whitespace: it gets encoded where it would stop a delimiter reading.
 */
const WHITESPACE = /\s/

/**
 * The characters GFM counts as punctuation when deciding whether a
 * delimiter run flanks: the ASCII punctuation set, and every character in
 * a Unicode `P` (Punctuation) category. The `S` (Symbol) categories are
 * not in it, as GitHub shows: `a~~.b~~` is not struck through (`.` is
 * punctuation beside a letter) while `a~~©b~~` is, and `a*©b*`
 * is em.
 */
const GFM_PUNCTUATION = /^(?:[!-/:-@[-`{-~]|\p{P})$/u

/**
 * markdown-it's punctuation: GFM's, and the Unicode `S` (Symbol)
 * categories as well, so it leaves `a*©b*` as plain text.
 */
const MARKDOWN_IT_PUNCTUATION = /^(?:[!-/:-@[-`{-~]|\p{P}|\p{S})$/u

function GFM_PUNCTUATION_TEST(char: string | undefined): boolean {
  return char !== undefined && GFM_PUNCTUATION.test(char)
}

function MARKDOWN_IT_PUNCTUATION_TEST(char: string | undefined): boolean {
  return char !== undefined && MARKDOWN_IT_PUNCTUATION.test(char)
}

const ASCII_PUNCTUATION = /^[!-/:-@[-`{-~]$/

/** The first or last full code point of `text`, surrogate pair included. */
function edgeCodePoint(
  text: string,
  end: 'first' | 'last',
): string | undefined {
  if (text.length === 0) {
    return undefined
  }
  if (end === 'first') {
    return String.fromCodePoint(text.codePointAt(0)!)
  }
  let index = text.length - 1
  const last = text.charCodeAt(index)
  if (last >= 0xdc00 && last <= 0xdfff && index > 0) {
    const previous = text.charCodeAt(index - 1)
    if (previous >= 0xd800 && previous <= 0xdbff) {
      index--
    }
  }
  return String.fromCodePoint(text.codePointAt(index)!)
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
  loweredFrom: Map<TreeNode, ToolkitNestedPortableTextSpan>,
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
      const mark = {
        ...child,
        children: distributeCodeMark(
          codeNode,
          child.children,
          child._key ?? spanKey,
          classify,
          loweredFrom,
        ),
      }
      loweredFrom.set(mark, codeNode)
      lowered.push(mark)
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
