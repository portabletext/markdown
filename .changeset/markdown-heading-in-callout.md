---
'@portabletext/markdown': patch
---

fix: keep heading styles inside callouts and structured blockquotes

`portableTextToMarkdown` now renders a heading inside a callout or a `types.blockquote` object as a heading:

```ts
portableTextToMarkdown(markdownToPortableText('> [!NOTE]\n> # Heading'))
// Previously returned: '> [!NOTE]\n> Heading'
```

Other styles inside these containers now render the way they do at the root. A `block` renderer you pass for a custom style runs there too, and a style with no renderer goes to `unknownBlockStyle`, which by default reports a `style-fallback` to `onDegradation`. Content in the `blockquote` style, list items and blocks whose text is only whitespace still render as plain paragraphs inside these containers, and so does a block whose only child is an inline `image`, which `markdownToPortableText` reads back as a standalone image block rather than a styled block holding one. A block whose content needs a second line keeps the plain paragraph as well, since the style's marker would only reach the first of them.

A callout nested inside another callout, a `types.blockquote` object or a list item is now written as the `json:object` fence rather than `> [!TYPE]`. GFM reads an alert marker only on the first line of a block quote nothing else encloses, so the nested marker was literal text: `> [!NOTE]\n> > [!TIP]\n> > Tip` read back as a quote holding the text `[!TIP] Tip` and the inner callout was lost. The fence reads back as the same callout, so nested callouts now round-trip.
