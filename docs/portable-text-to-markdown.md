# `portableTextToMarkdown`

[← Back to README](../README.md)

```ts
import {portableTextToMarkdown} from '@portabletext/markdown'

const markdown = portableTextToMarkdown([
  {
    _type: 'block',
    _key: 'k9f2x1',
    style: 'h1',
    children: [{_type: 'span', _key: 's1a2b3', text: 'Hello World', marks: []}],
    markDefs: [],
  },
  {
    _type: 'block',
    _key: 'm3n4p5',
    style: 'normal',
    children: [
      {_type: 'span', _key: 's2c3d4', text: 'This is ', marks: []},
      {_type: 'span', _key: 's3e4f5', text: 'bold', marks: ['strong']},
      {_type: 'span', _key: 's4g5h6', text: ' and ', marks: []},
      {_type: 'span', _key: 's5i6j7', text: 'italic', marks: ['em']},
      {_type: 'span', _key: 's6k7l8', text: ' text with a ', marks: []},
      {_type: 'span', _key: 's7m8n9', text: 'link', marks: ['a1b2c3']},
      {_type: 'span', _key: 's8o9p0', text: '.', marks: []},
    ],
    markDefs: [{_type: 'link', _key: 'a1b2c3', href: 'https://example.com'}],
  },
  {
    _type: 'block',
    _key: 'q1r2s3',
    style: 'normal',
    listItem: 'bullet',
    level: 1,
    children: [{_type: 'span', _key: 's9q0r1', text: 'First item', marks: []}],
    markDefs: [],
  },
  {
    _type: 'block',
    _key: 't4u5v6',
    style: 'normal',
    listItem: 'bullet',
    level: 1,
    children: [{_type: 'span', _key: 's0s1t2', text: 'Second item', marks: []}],
    markDefs: [],
  },
])
```

<!-- prettier-ignore -->
```md
# Hello World

This is **bold** and *italic* text with a [link](https://example.com).

- First item
- Second item
```

The conversion is driven by **Renderers**: functions that render Portable Text elements to Markdown strings. The library includes default renderers for common types; provide your own for custom block types.

## Default renderers

| Group               | Renderer          | Renders                           | Output                   |
| ------------------- | ----------------- | --------------------------------- | ------------------------ |
| `types`             | `callout`         | `callout` block objects           | `> [!TYPE]\n> content`   |
|                     | `code`            | `code` block objects              | Fenced code block        |
|                     | `horizontal-rule` | `horizontal-rule` block objects   | `---`                    |
|                     | `html`            | `html` block objects              | Raw HTML                 |
|                     | `image`           | `image` block/inline objects      | `![alt](src "title")`    |
|                     | `table`           | `table` block objects             | Markdown table           |
| `block`             | `normal`          | Paragraphs                        | `{children}`             |
|                     | `h1`–`h6`         | Headings                          | `# `–`###### `           |
|                     | `blockquote`      | Blockquotes                       | `> {children}`           |
| `marks`             | `strong`          | Bold text                         | `**{children}**`         |
|                     | `em`              | Italic text                       | `*{children}*`           |
|                     | `code`            | Inline code                       | `` `{children}` ``       |
|                     | `underline`       | Underlined text                   | `<u>{children}</u>`      |
|                     | `strike-through`  | Strikethrough                     | `~~{children}~~`         |
|                     | `link`            | Links                             | `[{children}](url)`      |
| `listItem`          |                   | List items (bullet, number, task) | `- `, `1. `, or `- [x] ` |
| `hardBreak`         |                   | Line breaks within blocks         | `  \n` (two spaces)      |
| `blockSpacing`      |                   | Spacing between blocks            | `\n\n`, `\n`, `\n>\n`    |
| `unknownType`       |                   | Unknown block types               | JSON code block          |
| `unknownBlockStyle` |                   | Unknown block styles              | `{children}`             |
| `unknownListItem`   |                   | Unknown list item types           | `- {children}`           |
| `unknownMark`       |                   | Unknown marks                     | `{children}`             |

Where an `em` shares an edge with `strong`, the default `em` renderer's output is written with `_` instead of `*` (`**a _b_**`, not `**a *b***`), because GitHub reads a run of three or more `*` by a rule that can pair them the wrong way round.

Unknown types render as JSON code blocks by default; unknown styles, list items, and marks pass through their children.

The default type renderers are collision-safe: because the serializer dispatches on the `_type` name alone, `code`, `html`, `image`, `callout`, and `table` fall back to the `unknownType` renderer (a JSON code block) when a value doesn't match the shape their renderer expects (say, your own differently-shaped `code` type); `horizontal-rule` has no shape to check and always renders `---`. `image` also falls back when `src` is a string a Markdown parser would refuse (a `javascript:`/`vbscript:`/`file:` URI, or a `data:` URI outside `png`/`gif`/`jpeg`/`webp`), so the value survives as a `json:object` fence instead of reparsing as literal text. Register your own `types.<name>` renderer to override how any of them serialize, or to handle a same-named type of a different shape.

> **Note:** There's no standard Markdown syntax for underline, so the `underline` renderer writes HTML `<u>` tags. `markdownToPortableText` reads a bare `<u>`/`</u>` pair back as the `underline` decorator, so underline round-trips.

## Configuring renderers

Provide custom renderers to control how Portable Text renders to Markdown.

**Custom type renderers:** Render custom block types (objects in the blocks array). A custom renderer under a default's name (see [Default renderers](#default-renderers)) replaces that default:

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  types: {
    // Render a custom "chart" block object
    chart: ({value}) => `![${value.title}](${value.imageUrl})`,
  },
})
```

**Custom block styles:** Override how block styles render:

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  block: {
    // Use ATX-style heading with closing hashes
    h1: ({children}) => `# ${children} #`,
    // Use HTML for blockquotes
    blockquote: ({children}) => `<blockquote>${children}</blockquote>`,
  },
})
```

**Built-in type renderers:** the library exports every built-in type renderer, in case you want to compose one into a different renderer or reuse it under a different type name. Two of them are exported but not registered by default: `DefaultBlockquoteObjectRenderer` and `DefaultListRenderer` render the structural container shapes (`types.blockquote`/`types.list` on the parser side) and stay opt-in, since the parser only produces those shapes when a matcher is registered for them:

```ts nocheck
import {
  DefaultBlockquoteObjectRenderer,
  DefaultListRenderer,
  portableTextToMarkdown,
} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  types: {
    blockquote: DefaultBlockquoteObjectRenderer,
    list: DefaultListRenderer,
  },
})
```

| Renderer                          | Expected value                                         | Output                 |
| --------------------------------- | ------------------------------------------------------ | ---------------------- |
| `DefaultBlockquoteObjectRenderer` | `{content: PortableTextBlock[]}`                       | `> content`            |
| `DefaultCalloutRenderer`          | `{tone: string, content: PortableTextBlock[]}`         | `> [!TYPE]\n> content` |
| `DefaultCodeBlockRenderer`        | `{code: string, language?: string}`                    | ` ```lang\ncode\n``` ` |
| `DefaultHorizontalRuleRenderer`   | (no fields required)                                   | `---`                  |
| `DefaultHtmlRenderer`             | `{html: string}`                                       | Raw HTML               |
| `DefaultImageRenderer`            | `{src: string, alt?: string, title?: string}`          | `![alt](src "title")`  |
| `DefaultListRenderer`             | `{kind: 'bullet' \| 'number' \| 'task', items: [...]}` | Markdown list          |
| `DefaultTableRenderer`            | `{rows: [...], headerRows?: number}`                   | Markdown table         |

## What renderers receive

One question decides which text field a renderer reads: **are you wrapping markdown, or emitting something else?** `children` is markdown: nested marks are rendered and literal punctuation is backslash-escaped, so it embeds in markdown output as-is (`` `**${children}**` ``). `text` is source: the raw span text exactly as stored, for renderers that emit their own delimiters or non-markdown output (code fences, HTML tags), where escapes would appear literally. The built-in `code` decorator renderer reads `text`; every other built-in reads `children`.

**Block renderers** (`block.*`):

- `value` – the block object
- `children` – rendered content of the block, as markdown (escaped)
- `index` – position in the blocks array

**Mark renderers** (`marks.*`):

- `value` – the mark definition (for annotations like links)
- `children` – the rendered marked content, as markdown (escaped)
- `text` – the raw text content (unescaped, no nested mark rendering)
- `markType` – the mark type name
- `markKey` – the mark's key (for annotations)

**Type renderers** (`types.*`):

- `value` – the typed object
- `index` – position in the blocks array
- `isInline` – whether it appears inline or as a block

Use `isInline` to handle block vs inline objects differently:

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  types: {
    image: ({value, isInline}) => {
      if (isInline) {
        // Skip inline images entirely by returning empty string
        return ''
      }
      // Render block images as full Markdown
      return `![${value.alt || ''}](${value.src})`
    },
  },
})
```

Return an empty string to skip rendering an element entirely.

**List item renderer** (`listItem`):

- `value` – the list item block
- `children` – rendered content
- `listIndex` – position in the list (for numbered lists)

## Handling unknown types

The library provides fallback renderers for unknown content:

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  // Called for block types not in `types`
  unknownType: ({value}) => `<!-- Unknown type: ${value._type} -->`,

  // Called for block styles not in `block`
  unknownBlockStyle: ({value, children}) => children ?? '',

  // Called for list item types not in `listItem`
  unknownListItem: ({children}) => `- ${children}`,

  // Called for marks not in `marks`
  unknownMark: ({children}) => children,
})
```

By default, unknown types render as `json:object` fences or tagged code spans that round-trip (see [Round-trip behavior](./round-trip.md)), and unknown marks/styles pass through their children unchanged.

## Gating default renderers on a schema

Going to convert the markdown back with `markdownToPortableText`? Pass the same `schema` to both, and nothing the schema can't rebuild becomes markdown that gets destroyed on the way back: undeclared types travel as `json:object` fences that reparse to the same value.

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'
import {compileSchema, defineSchema} from '@portabletext/schema'

const schema = compileSchema(
  defineSchema({
    blockObjects: [
      {
        name: 'code',
        fields: [
          {name: 'code', type: 'string'},
          {name: 'language', type: 'string'},
        ],
      },
    ],
  }),
)

portableTextToMarkdown(blocks, {schema})
```

A default renderer (`callout`, `code`, `horizontal-rule`, `html`, `image`, `table`) runs only when the schema declares that type at the position the node appears in: `blockObjects` for a block, `inlineObjects` for an inline object. An `image` declared in only one of the two still falls back to `unknownType` at the other position.

The gate reads type names, never field values: declaring a type doesn't validate anything, and a value's fields play no part in which renderer runs. Fields matter on the parse side instead: `markdownToPortableText` filters a construct down to its declared fields, so declare each type with the fields its values carry, or the markdown forms this gate lets through come back rebuilt without them.

An undeclared type falls back to `unknownType`, whose default output is the same `json:object` fence or tagged code span described above, so it round-trips at block and inline positions. Renderers you register in `types` bypass the gate entirely, whether or not the schema declares them.

A `callout` is the one default renderer whose output depends on where the node sits. GFM reads `[!NOTE]` as an alert marker only on the first line of a block quote nothing else encloses, so a callout inside another callout, a `types.blockquote` object or a list item is written as the `json:object` fence instead of `> [!TYPE]`. The fence reads back as the same callout, while a nested `> [!TYPE]` would read back as a quote holding the literal text `[!TYPE]`.

In a table cell, a plain paragraph and an image are written as Markdown. A plain paragraph has the `normal` style and is not a list item. Other blocks in a cell are written as the one-line `json:object` tagged code span holding the whole block, including nested content and keys. Blocks in a cell are separated by `<br><br>`. A cell with one plain paragraph, only an image or only an unknown object is written exactly as before. Any other block in a cell is written as JSON, and custom renderers in `types`, `block`, `listItem` and `unknownType` are not called for it. An image in a cell still uses `types.image`.

Without a `schema`, every default renderer stays active.

## Hard breaks

Customize how a hard break (a `\n` inside a span's text) renders:

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  // Render as HTML break instead of Markdown hard break
  hardBreak: () => '<br />\n',
  // Or render as plain newline (no trailing spaces):
  // hardBreak: () => '\n',
})
```

## Block spacing

By default, blocks are separated by double newlines (`\n\n`), with special handling for list items (single newline) and consecutive blockquotes. Customize with `blockSpacing`. It replaces the default renderer, and returning `undefined` separates the two blocks with `\n\n`, not with the default spacing. To keep the default spacing for the cases you don't handle, delegate to `DefaultBlockSpacingRenderer`:

```ts nocheck
import {
  DefaultBlockSpacingRenderer,
  portableTextToMarkdown,
} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  blockSpacing: ({current, next}) => {
    // Double newline between list items instead of single
    if (isListItem(current) && isListItem(next)) {
      return '\n\n'
    }
    return DefaultBlockSpacingRenderer({current, next})
  },
})

function isListItem(node: object) {
  return 'listItem' in node && typeof node.listItem === 'string'
}
```

## Reporting degradation

An annotation or decorator with no mark renderer drops to plain text, a block style with no renderer falls back to a normal paragraph, and a list-item kind with no renderer falls back to a plain bullet item: each degrades rather than throwing. `onDegradation` observes those losses, called once, after the whole document has been walked, only when at least one construct degraded, with a report object holding every `SerializeDegradation` in encounter order and a canonical grouped `message`. Left unset, the conversion stays silent and returns the lossiest representation it can build. Enforce against lossy output by throwing your own error from inside that callback. The throw propagates out of `portableTextToMarkdown`.

```ts nocheck
import {portableTextToMarkdown} from '@portabletext/markdown'

portableTextToMarkdown(blocks, {
  onDegradation: ({degradations, message}) => {
    // degradations: every SerializeDegradation, in encounter order
    // message: the same degradations grouped, snippeted, and sorted by block
    logger.warn(message)
  },
})
```

Each `SerializeDegradation` carries `type` (`annotation-dropped`, `decorator-dropped`, `style-fallback`, `list-item-fallback`, or `code-spans-merged`), a human-readable `message`, `path`, and `snippet` (the offending text, truncated to 40 characters) when there's a specific piece of text to quote. `path` addresses the node the loss occurred on, from the top-level `blocks` array down: an array position is `{_key: node._key}` when the node has a `_key`, the numeric index otherwise, and an object property is its field name. A degradation inside a table cell carries the full path down to the offending node, not just the table's own position. `path` is best-effort: it names the deepest node the conversion can re-find, stopping at an enclosing node when it can't reach the node itself. A keyless nested span leaves nothing to search by, so its path stops at the text block that held it, and a node a custom renderer cloned before rendering it leaves just the top-level segment. Match on `type`, not `message`: the type is the stable contract, the message can change between releases, and the set of `type` values itself grows in minor releases, so compare against the values you handle rather than switching exhaustively.

Providing your own renderer for the affected construct (a custom `unknownMark`, `unknownBlockStyle`, or `unknownListItem`, or a `listItem` map covering every kind the document uses) suppresses the report for that construct: `onDegradation` only fires for fallbacks the library's own default renderers produced. `list-item-fallback` never fires under the default configuration, since the default `listItem` renderer already covers every kind. It only fires behind a consumer-supplied partial `listItem` map.

`code-spans-merged` is the one type that isn't about a missing renderer. Markdown reads two touching code spans as a single code span holding the backticks between them, so two `code` spans with nothing written between them have no Markdown form that keeps them apart. They're written as one code span, which keeps the text and loses the boundary. Marks that write syntax of their own (`strong`, `em`, `strike-through`, `underline`, a link) keep the code spans they wrap apart when they hold text and the syntax can be written where it lands, so this only fires when what sits between the two spans writes nothing: empty text, a mark holding nothing but empty text, a mark whose renderer passes its children straight through, or a `strong`, `em` or `strike-through` mark whose `*`, `**`, `_` or `~~` the surrounding text would stop GFM from reading as that mark (see [Round-trip behavior](./round-trip.md)). Both the merge and the report are limited to the library's own mark renderers: a mark you registered a renderer for writes whatever that renderer returns, which can't be known without running it, so it ends the run instead and the code spans around it are written as they always were.

`applyMarkdownEdit`'s `serialize` option doesn't accept `onDegradation`: it serializes `storedPortableText` only for internal alignment, never `editedMarkdown` itself, so there's nothing there for a caller to observe losses in.
