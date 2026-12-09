---
"@portabletext/markdown": major
---

feat!: keep inline HTML as text by default

`markdownToPortableText` now defaults `html.inline` to `'text'`, so text that Markdown reads as an inline HTML tag stays in the output. Before, the default `'skip'` removed those tags, which also deleted placeholders like `<input>` from ordinary prose: `Resolved: <input> as <type>` became `Resolved:  as `. Pass `html: {inline: 'skip'}` to keep removing them.
