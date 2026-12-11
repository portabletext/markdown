---
"@portabletext/markdown": minor
---

fix: write the marks around a `code` span around the code span

`portableTextToMarkdown` dropped every other mark on a `code` span. The marks now wrap the code span:

- `old` with `strike-through` and `code`: was `` `old` ``, now ``~~`old`~~``
- `u` with `underline` and `code`: was `` `u` ``, now ``<u>`u`</u>``
- `a` with `strong` and `code`, then `b` with `code`: was `` `ab` ``, now ``**`a`**`b` ``

Where GFM wouldn't read a `strong`, `em` or `strike-through` mark back, for example between two letters, the mark is dropped as before.

Two code spans with nothing written between them still become one, because Markdown can't keep them apart. That case now reports a new `code-spans-merged` degradation through `onDegradation`.
