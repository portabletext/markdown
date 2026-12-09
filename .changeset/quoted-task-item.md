---
"@portabletext/markdown": patch
---
fix: write a quoted task item's checkbox after the quote marker

`portableTextToMarkdown` wrote a task item in the blockquote style as `- [x] > foo`, which reads back as a plain task item with the text `> foo`. It now writes `- > [x] foo`, so both the quote and the checkbox survive a round trip.
