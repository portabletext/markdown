---
"@portabletext/markdown": patch
---

fix: write a task item with no text as `- [ ] <!-- -->` so it reads back as a task

`portableTextToMarkdown` wrote a task item with no text as `- [x] `, which GitHub and `markdownToPortableText` both read as a plain bullet holding the text `[x]`: GFM needs whitespace and then content after the checkbox. Such a task now writes an empty HTML comment as that content, which GitHub renders as an empty task, and `markdownToPortableText` reads `- [ ] <!-- -->` and `- [x] <!-- -->` back as a task with no text, under every `html.inline` setting. A task whose text is only spaces or a single hard break counts as having no text, since GFM reads `- [x]   ` the same way it reads `- [x]`. A comment with text in it, such as `- [ ] <!-- note -->`, is unaffected.
