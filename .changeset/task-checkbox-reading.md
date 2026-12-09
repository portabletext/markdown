---
"@portabletext/markdown": patch
---

fix: read a task checkbox the way GitHub does

`markdownToPortableText` read a checkbox anywhere in a list item, so `- - [x] foo` put the checkbox on the outer item, a `[x]` opening a later block in an item became that item's checkbox, and `- > [x] foo` made the item a task instead of a bullet holding a quote. A checkbox is now read only at the start of the paragraph that directly opens an item, as GitHub reads it. A list inside a quote still reads its own checkbox, so `> - [x] foo` is a task.

The whitespace after the marker may now be a tab or any Unicode space, not just a space: `- [ ]\tfoo` and a marker followed by a nonbreaking space are both tasks. A space or a tab is dropped from the item's text as before, and any other separator is kept, so a nonbreaking space after the marker stays at the start of the task's text. Whitespace that ends the line is not a separator, so `- [x] ` and `- [x]\t` stay bullets whose text is `[x]`.

A marker alone on an item's first line, with an indented block under it, now reads as a task holding that block: `- [x]` followed by `  - sub` is a checked task whose content is the nested list, and the same holds for a quote or a code fence. A bare `- [x]` with nothing after it, with a lazy continuation line under it, or separated from the next block by a blank line, stays a bullet whose text is `[x]`.

A marker whose text is also a link reference label is no longer a checkbox. With `[x]: https://example.com` in the document, `- [x] foo` is a bullet whose text is the link `x` followed by ` foo`, as GitHub reads it. The label is matched case-insensitively, so `[X]: ...` does the same.
