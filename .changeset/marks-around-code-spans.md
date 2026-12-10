---
"@portabletext/markdown": minor
---

fix: keep the other marks on a `code` span

`portableTextToMarkdown` dropped every other mark on a `code` span. They now wrap the code span:

- Strike-through code: ``~~`old`~~`` (was `` `old` ``)
- Underlined code: ``<u>`u`</u>`` (was `` `u` ``)
- Bold code next to plain code: ``**`a`**`b` `` (was `` `ab` ``)

Where GFM wouldn't read `strong`, `em` or `strike-through` back, for example between two letters, the mark is still dropped.

Two code spans with nothing written between them still become one, because Markdown can't keep them apart. That case now reports a new `code-spans-merged` degradation through `onDegradation`.
