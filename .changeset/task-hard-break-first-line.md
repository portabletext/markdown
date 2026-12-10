---
'@portabletext/markdown': patch
---

fix: keep the checkbox of a task whose text starts with a hard break

A task item whose text begins with a hard break was written as `- [x]   ` followed by the next line, which GitHub reads as a bullet holding the text `[x]`. It is now written `- [x] <!-- -->  ` so it stays a task and reads back with the break and the words after it.
