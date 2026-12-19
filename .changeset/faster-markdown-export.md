---
"@portabletext/markdown": patch
---

fix: converting Portable Text to Markdown is faster

`portableTextToMarkdown` spends less time on long documents. The Markdown it writes is unchanged.
