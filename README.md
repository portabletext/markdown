# `@portabletext/markdown`

> Convert Portable Text to Markdown and back again

## Installation

```bash
npm install @portabletext/markdown
```

## Quick start

**Markdown → Portable Text**

```ts
import {markdownToPortableText} from '@portabletext/markdown'

const blocks = markdownToPortableText('# Hello **world**')
```

```json
[
  {
    "_type": "block",
    "_key": "f4s8k2",
    "style": "h1",
    "children": [
      {"_type": "span", "_key": "a9c3x1", "text": "Hello ", "marks": []},
      {"_type": "span", "_key": "b7d2m5", "text": "world", "marks": ["strong"]}
    ],
    "markDefs": []
  }
]
```

**Portable Text → Markdown**

```ts
import {portableTextToMarkdown} from '@portabletext/markdown'

const markdown = portableTextToMarkdown([
  {
    _type: 'block',
    _key: 'f4s8k2',
    style: 'h1',
    children: [
      {_type: 'span', _key: 'a9c3x1', text: 'Hello ', marks: []},
      {_type: 'span', _key: 'b7d2m5', text: 'world', marks: ['strong']},
    ],
    markDefs: [],
  },
])
```

```md
# Hello **world**
```

**Edit through Markdown without losing keys**

```ts nocheck
import {applyMarkdownEdit, portableTextToMarkdown} from '@portabletext/markdown'

// `stored` has three paragraphs, "Foo", "Bar" and "Baz", keyed 'k0', 'k1' and 'k2'
const markdown = portableTextToMarkdown(stored)
// Foo
//
// Bar
//
// Baz

// Bold "Bar" and add a list
const editedMarkdown = `Foo

**Bar**

- Qux
- Quux

Baz`

const edited = applyMarkdownEdit(stored, editedMarkdown)
edited.map((block) => block._key)
// ['k0', 'k1', <new>, <new>, 'k2']
// markdownToPortableText(editedMarkdown) would give all five blocks new keys
```

## Supported features

| Feature                               | Markdown → Portable Text                            | Portable Text → Markdown |
| ------------------------------------- | --------------------------------------------------- | ------------------------ |
| Headings (h1–h6)                      | ✅                                                  | ✅                       |
| Paragraphs                            | ✅                                                  | ✅                       |
| Bold                                  | ✅                                                  | ✅                       |
| Italic                                | ✅                                                  | ✅                       |
| Inline code                           | ✅                                                  | ✅                       |
| Strikethrough                         | ✅                                                  | ✅                       |
| Links                                 | ✅                                                  | ✅                       |
| Blockquotes                           | ✅                                                  | ✅                       |
| Ordered lists                         | ✅                                                  | ✅                       |
| Unordered lists                       | ✅                                                  | ✅                       |
| Task lists                            | ✅                                                  | ✅                       |
| Nested lists                          | ✅                                                  | ✅                       |
| Code blocks                           | ✅                                                  | ✅                       |
| Horizontal rules                      | ✅                                                  | ✅                       |
| Images                                | ✅                                                  | ✅                       |
| Tables                                | ✅                                                  | ✅                       |
| HTML blocks                           | ✅                                                  | ✅                       |
| Callouts                              | ✅                                                  | ✅                       |
| Underline (`<u>`)                     | ✅                                                  | ✅                       |
| Hard breaks                           | ✅                                                  | ✅                       |
| Inline images                         | ✅                                                  | ✅                       |
| Custom objects (`json:object` fences) | ✅                                                  | ✅                       |
| Inline HTML                           | Skipped, or kept as text with `html.inline: 'text'` | ❌                       |
| Footnotes                             | ❌                                                  | ❌                       |
| Front matter                          | ❌                                                  | ❌                       |

## Round-trip behavior

Converting Markdown to Portable Text and back isn't a lossless mirror. The first Markdown → Portable Text → Markdown pass normalizes the Markdown to one canonical spelling, and that normalized Markdown then round-trips byte-for-byte, with a few named exceptions. Identity does not round-trip: parsing mints fresh `_key`s for text blocks, which [`applyMarkdownEdit`](https://github.com/portabletext/markdown/blob/main/docs/apply-markdown-edit.md) restores after an edit.

See [Round-trip behavior](https://github.com/portabletext/markdown/blob/main/docs/round-trip.md) for the full list of guarantees and exceptions.

## Documentation

<!-- The schema and matcher tables in docs/markdown-to-portable-text.md
     and the supported-features table above have condensed twins on the
     docs site
     (apps/docs/src/content/docs/conversion/markdown-to-portable-text.mdx).
     Keep them in sync: a claim corrected in one place is stale in the
     other. docs/round-trip.md, and the summary of it above, follow
     apps/docs/src/content/docs/conversion/markdown-round-tripping.mdx,
     which is canonical; keep them in sync the same way. -->

- [`markdownToPortableText`](https://github.com/portabletext/markdown/blob/main/docs/markdown-to-portable-text.md): converts a Markdown string to Portable Text. Covers schema configuration, matchers that map Markdown constructs onto your schema's types, and reporting what the schema can't represent.
- [`portableTextToMarkdown`](https://github.com/portabletext/markdown/blob/main/docs/portable-text-to-markdown.md): converts Portable Text to a Markdown string. Covers the default renderers, custom renderers, schema gating, and reporting what has no Markdown form.
- [`applyMarkdownEdit`](https://github.com/portabletext/markdown/blob/main/docs/apply-markdown-edit.md): converts edited Markdown back to Portable Text while keeping the stored `_key`s an editor would have kept. Covers which keys survive, what gets restored, and the reconciliation report.
- [Round-trip behavior](https://github.com/portabletext/markdown/blob/main/docs/round-trip.md): what survives a Markdown → Portable Text → Markdown round trip, what gets normalized, and the named exceptions.
- [Agent skill](https://github.com/portabletext/markdown/blob/main/skills/portable-text-markdown/SKILL.md): for coding agents building with this package. Names the function to use for each intent and the rules agents get wrong. Install it with `npx skills add portabletext/markdown`.

## License

MIT © [Sanity.io](https://www.sanity.io/)
