---
"@portabletext/markdown": patch
---

fix: keep a list item that starts with a quote as one block

`markdownToPortableText` turned `- > Quoted` into an empty list item followed by a quoted one, so each round trip through `portableTextToMarkdown` added another empty `- ` line. The quote now becomes the list item itself, and converting the output again gives the same Markdown.
