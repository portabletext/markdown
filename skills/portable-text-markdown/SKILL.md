---
name: portable-text-markdown
description: Converting between Portable Text and Markdown with @portabletext/markdown. Load it before turning Markdown into Portable Text, rendering Portable Text as Markdown, letting an agent or a user edit a stored Portable Text value as Markdown, mapping Markdown onto a custom schema (renamed styles, custom block types, Sanity schemas), detecting what a conversion lost, handling custom objects that Markdown has no syntax for, or pasting Markdown into the Portable Text Editor. It names the function to use for each intent and the rules agents get wrong.
---

# Building with Portable Text and Markdown

`@portabletext/markdown` has three functions. `markdownToPortableText` parses Markdown into blocks, `portableTextToMarkdown` renders blocks as Markdown, and `applyMarkdownEdit` takes a stored value plus an edited Markdown version of it and returns the new value with the stored `_key`s kept. A compiled schema from `@portabletext/schema` decides what the parser may build: anything the schema doesn't declare degrades to a lossier shape instead of throwing, and stays silent unless you pass `onDegradation`. Custom objects that Markdown has no syntax for travel as `json:object` fences and come back unchanged. Before you write a Markdown serializer, a regex over the Markdown, or a "parse and replace the whole value" save, find your intent in the table below.

## Decision table

| Intent                                                                             | Mechanism                                                                                                                   | What agents do wrong                                                                                        |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Import Markdown as new content                                                     | `markdownToPortableText(markdown, {schema})`                                                                                | Leaving out `schema`, so the output uses the default schema's types instead of yours                        |
| Show, export or send a value as Markdown (to an LLM, a file, a diff)               | `portableTextToMarkdown(blocks, {schema})`                                                                                  | A hand-written serializer, or `toPlainText`, which drops structure                                          |
| Save an edit someone made to the Markdown of a stored value                        | `applyMarkdownEdit(stored, editedMarkdown, {schema})`                                                                       | `markdownToPortableText(editedMarkdown)` and replacing the value, which mints new keys for every text block |
| Your schema names things differently (`'heading 1'` for `#`, `'todo'`)             | Matchers: `block`, `listItem`, `marks` and `types` options on `markdownToPortableText`, plus a renderer for the way back    | Renaming styles in the output afterwards, or adding the name only on one side                               |
| Render a custom block type as Markdown                                             | `types: {myType: ({value}) => ...}` on `portableTextToMarkdown`                                                             | Pre-processing the blocks into fake text blocks                                                             |
| A Sanity schema                                                                    | `sanitySchemaToPortableTextSchema` from `@portabletext/sanity-bridge`, then pass the result as `schema`                     | Writing a second `defineSchema` by hand that drifts from the Sanity one                                     |
| Know what a conversion lost, or refuse lossy input                                 | `onDegradation` on either converter; throw from it to refuse                                                                | Assuming the library logs or throws on loss. It does neither by default                                     |
| Know whether an edit lost content or added objects the schema disallows            | `onReconciliation` on `applyMarkdownEdit`: `hiddenLosses`, `markdownLosses`, `undeclaredObjects`                            | Passing `serialize.onDegradation`, which the type doesn't accept, or checking only `markdownLosses`         |
| Keep an agent from changing certain custom objects                                 | Compare those objects in the result with the stored ones by `_key` before saving                                            | Trusting the `json:object` fence to be read-only. It is editable text like everything else                  |
| Paste Markdown into the Portable Text Editor                                       | A Behavior on `deserialize.data` that calls `markdownToPortableText` with the editor's schema and key generator             | An `onPaste` handler, or calling `markdownToPortableText` without `snapshot.context.schema`                 |
| Structural lists or blockquotes (`list` with `items`, `blockquote` with `content`) | `types.list` or `types.blockquote` matcher, and `DefaultListRenderer` or `DefaultBlockquoteObjectRenderer` for the way back | Expecting them by default. Without the matcher, lists and blockquotes parse to flat text blocks             |

Everything is exported from the package root, `@portabletext/markdown`. Schemas come from `@portabletext/schema` (`compileSchema(defineSchema({...}))`).

## Pick the function

- New content with no stored counterpart: `markdownToPortableText`.
- Output for something that reads Markdown: `portableTextToMarkdown`.
- A stored value went out as Markdown, was edited, and is coming back: `applyMarkdownEdit`. This includes an LLM rewriting a document, a user editing in a Markdown textarea, and a translation flow. Keys carry comment anchors, history and patches, and a plain parse regenerates every text block key.

```ts
import {applyMarkdownEdit, portableTextToMarkdown} from '@portabletext/markdown'
import type {PortableTextBlock} from '@portabletext/schema'

const stored: Array<PortableTextBlock> = [
  {
    _type: 'block',
    _key: 'k0',
    style: 'normal',
    children: [{_type: 'span', text: 'Foo', marks: []}],
    markDefs: [],
  },
  {
    _type: 'block',
    _key: 'k1',
    style: 'normal',
    children: [{_type: 'span', text: 'Bar', marks: []}],
    markDefs: [],
  },
  {
    _type: 'block',
    _key: 'k2',
    style: 'normal',
    children: [{_type: 'span', text: 'Baz', marks: []}],
    markDefs: [],
  },
]

const markdown = portableTextToMarkdown(stored)
// Foo
//
// Bar
//
// Baz

// An agent bolds "Bar" and adds a list
const edited = applyMarkdownEdit(
  stored,
  `Foo

**Bar**

- Qux
- Quux

Baz`,
)
edited.map((block) => block._key)
// ['k0', 'k1', <new>, <new>, 'k2']
// markdownToPortableText would give all five blocks new keys
```

- `applyMarkdownEdit` returns a value, not patches, and never mutates its inputs. Diff the result against `stored` yourself if you need patches.
- Reconcile against the exact value that produced the Markdown. It does not merge concurrent edits. Before writing, check the stored value is unchanged, and if it changed, serialize the current value and redo the edit.
- Pass the same `serialize` options that produced the Markdown, and one top-level `schema` for both directions. The options are `{schema, deserialize, serialize, onReconciliation}`, where `deserialize` takes the parser's options without `schema`, and `serialize` takes the renderer's options without `schema` and `onDegradation`.

## Schema and matchers

The parser only outputs types the schema declares. Without `schema`, it uses a default schema with `normal`, `h1`–`h6` and `blockquote` styles, `bullet`, `number` and `task` lists, the `strong`, `em`, `code`, `strike-through` and `underline` decorators, a `link` annotation, and `code`, `image`, `horizontal-rule`, `html`, `table` and `callout` block objects, and an inline `image` object. Pass your own schema whenever the output is going into a real document.

A matcher maps one Markdown construct onto a schema type, and returns `undefined` to decline. The default matchers look for the default names, so a schema with other names needs matchers.

```ts
import {
  DefaultH1Renderer,
  markdownToPortableText,
  portableTextToMarkdown,
} from '@portabletext/markdown'
import {compileSchema, defineSchema} from '@portabletext/schema'

const schema = compileSchema(
  defineSchema({
    styles: [{name: 'normal'}, {name: 'heading 1'}],
    decorators: [{name: 'em'}],
  }),
)

const blocks = markdownToPortableText('# Title\n\nSome _text_', {
  schema,
  block: {
    h1: ({context}) =>
      context.schema.styles.find((style) => style.name === 'heading 1')?.name,
  },
})

// The way back needs a renderer for the custom style name, or the heading
// comes out as a plain paragraph.
const markdown = portableTextToMarkdown(blocks, {
  schema,
  block: {'heading 1': DefaultH1Renderer},
})
```

- Matcher groups: `block` (`normal`, `h1`–`h6`, `blockquote`), `listItem` (`bullet`, `number`, `task`), `marks` (`strong`, `em`, `code`, `strikeThrough`, `underline`, `link`) and `types` (`code`, `horizontalRule`, `image`, `html`, `callout`, `table`, plus the opt-in `blockquote` and `list`). Style, list and decorator matchers return a name. Annotation and object matchers return the object, with `_key: context.keyGenerator()`.
- Declare each block object with the fields its values carry. The parser keeps only declared fields, so `{name: 'code'}` without a `code` field gets no code blocks.
- Pass the same `schema` to `portableTextToMarkdown`. It then renders a type through its default renderer only when the schema declares that type at that position, and writes everything else as a `json:object` fence that parses back unchanged.
- Custom names on the parse side need custom renderers on the render side (`block`, `listItem`, `marks`, `types`). The built-in renderers are exported (`DefaultH1Renderer`, `DefaultStrongRenderer`, `DefaultCodeBlockRenderer` and so on) so you can register them under your names.

## Custom objects and `json:object`

A block object with no renderer, for example a `productTeaser`, renders as a fenced code block tagged `json:object` holding the object as JSON. An inline object renders as a code span tagged the same way. The parser reads both back into the same object, `_key` included. This is how custom content survives a Markdown round trip, and how an agent can see and edit it.

- A fence is ordinary text to whoever edits the Markdown. An agent can change, delete, duplicate or invent objects through it. Guard the objects that matter: compare them before and after by `_key` (see [references/edit-loop.md](references/edit-loop.md)).
- A payload whose `_type` the schema doesn't declare is kept as written and reported as `object-type-undeclared`, so the result can hold types your schema rejects. Check `onDegradation` or `undeclaredObjects` before saving.
- A fence whose body isn't a JSON object with a string `_type` stays a code block and reports `object-carrier-invalid`.
- Don't write `json:object` as the language of a real code block. It's reserved and is dropped on serialization.

## Reporting losses

Both converters degrade instead of throwing: an undeclared heading becomes a paragraph, an undeclared decorator drops to plain text, a table without a `table` type flattens. `onDegradation` is called once, after the whole conversion, only when something degraded, with `{degradations, message}`. Throw from it to refuse lossy output.

```ts
import {markdownToPortableText} from '@portabletext/markdown'
import {compileSchema, defineSchema} from '@portabletext/schema'

const schema = compileSchema(defineSchema({styles: [{name: 'normal'}]}))

export function importStrict(markdown: string) {
  return markdownToPortableText(markdown, {
    schema,
    onDegradation: ({degradations, message}) => {
      const lossy = degradations.filter(
        (degradation) => degradation.type !== 'inline-html-dropped',
      )
      if (lossy.length > 0) {
        throw new Error(message)
      }
    },
  })
}
```

- Branch on `type`, never on `message`. Messages change between releases, and new `type` values arrive in minor releases, so compare against the types you handle instead of switching exhaustively.
- `Degradation` (parse side) has `type`, `message`, and optional `line` and `snippet`. `SerializeDegradation` (render side) has `type`, `message`, `path` and optional `snippet`.
- On the render side, providing your own renderer for a construct (`unknownMark`, `unknownBlockStyle`, `unknownListItem`) silences its report.

For `applyMarkdownEdit`, use `onReconciliation`. Its report always carries three lists: `hiddenLosses` (stored content the Markdown never showed that is missing from the result), `markdownLosses` (what the edited Markdown said that the result doesn't hold) and `undeclaredObjects` (objects the edit added whose type the schema doesn't declare). Refuse or retry the save when any list holds something that matters. The full edit loop, with the `json:object` guard and the concurrency check, is in [references/edit-loop.md](references/edit-loop.md).

## Round trips

- The first Markdown → Portable Text → Markdown pass normalizes the Markdown (`*em*` becomes `_em_`, autolinks become inline links, soft-wrapped lines join). The normalized Markdown then round-trips byte for byte, with a few named exceptions.
- Keys don't round-trip through a plain parse: text block keys are regenerated and adjacent spans with the same marks merge. Use `applyMarkdownEdit` to keep them. `json:object` payloads keep their `_key`.
- What survives the parse depends on the schema, so pass the same `schema` to both directions.
- A `\n` in span text renders as a hard break and parses back as `\n`.

Details and exceptions: [Round-trip behavior](https://github.com/portabletext/markdown/blob/main/docs/round-trip.md).

## Paste into the Portable Text Editor

Write a Behavior on `deserialize.data` that narrows on `event.mimeType`, calls `markdownToPortableText(event.data, {schema: snapshot.context.schema, keyGenerator: snapshot.context.keyGenerator})` in the guard, and raises `deserialization.success` with the blocks. Passing the editor's schema keeps the pasted blocks inside what the editor allows, and its key generator keeps keys in the editor's format. The full example and the rules for paste Behaviors are in the [Portable Text Editor skill](https://github.com/portabletext/editor/blob/main/skills/portable-text-editor/SKILL.md#paste).

## Rules agents get wrong

- Don't save `markdownToPortableText(editedMarkdown)` over a stored value. Use `applyMarkdownEdit`.
- Don't call `portableTextToMarkdown` and `markdownToPortableText` with different schemas, or with a schema on one side only.
- Don't expect an error or a log on loss. Pass `onDegradation` or `onReconciliation`.
- Don't treat a `json:object` fence as protected. Check custom objects before saving an agent's edit.
- Don't rely on `basis` in `preservedKeys`, or on two calls with the same input keeping the same keys. Near internal time caps both can vary. Within one call, `valueChanged`, the keys and the paths describe the returned value.
- Don't apply an edit to a value that changed after the Markdown was produced. Serialize again and redo the edit.
- Don't override `blockSpacing` without delegating to `DefaultBlockSpacingRenderer` for the cases you don't handle. Returning `undefined` gives `\n\n`, not the default spacing.

## References

- [references/edit-loop.md](references/edit-loop.md): an agent edit loop with `applyMarkdownEdit`: the reconciliation report, guarding custom objects, and concurrent writes.
- Package docs: [`markdownToPortableText`](https://github.com/portabletext/markdown/blob/main/docs/markdown-to-portable-text.md), [`portableTextToMarkdown`](https://github.com/portabletext/markdown/blob/main/docs/portable-text-to-markdown.md), [`applyMarkdownEdit`](https://github.com/portabletext/markdown/blob/main/docs/apply-markdown-edit.md), [Round-trip behavior](https://github.com/portabletext/markdown/blob/main/docs/round-trip.md).
