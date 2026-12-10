---
"@portabletext/markdown": patch
---

fix: read a block-style marker after a task checkbox as the block's style

`portableTextToMarkdown` writes a task list item with a `blockquote` or heading style as `- [x] > foo` or `- [x] # H`, but `markdownToPortableText` read those back as normal tasks whose text was `> foo` or `# H`, so the style was lost and the next write escaped the marker. The marker now sets the block's style, and a styled task round-trips.

A styled task with no text writes its marker followed by an empty HTML comment (`- [x] > <!-- -->`, `- [x] # <!-- -->`) and reads back as an empty styled task. The comment is what tells it apart from a normal task whose text is the marker itself: GitHub renders `- [x] >` as a task whose text is `>`, so the bare marker it used to write came back as text and lost the style. A quoted task whose text starts with a hard break keeps that break instead of taking the empty-task comment in its place.

A heading task read through a declining `types.list` matcher also keeps its `listItem`, `level` and `checked` fields, the way a quoted one already did.

A normal task whose own text starts with a marker is unaffected: the writer escapes it (`- [x] \> foo`), and an escaped marker, or one with no space after it (`- [x] >foo`), stays text.
