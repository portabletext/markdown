---
"@portabletext/markdown": patch
---

fix: keep a list item that starts with a heading as one block

`- # Title` was read as an empty list item followed by a heading outside the list, and written back as `- ` plus `# Title`. It is now one list item with the heading style, and it is written back as `- # Title`.

A checkbox after the heading marker, `- # [x] Title`, is now read as heading text rather than as a task marker, the way GitHub reads it.

A `types.list` matcher that declines now gives that item the same block as the flat path, heading style and list fields included, instead of a heading outside the list.
