---
"@portabletext/markdown": patch
---
fix: keep every line of a quoted list item in the item

A quoted list item with a line break was written with its second line at the start of the line, as `- > foo  \n> bar`. That line read back as a separate blockquote outside the list. Every line of a quoted list item is now written at the item's indentation, as `- > foo  \n  > bar`, so the item reads back unchanged. A quoted task item keeps its later lines without the `>`, as `- [x] > foo  \n  bar`, so they stay in the task's text.
