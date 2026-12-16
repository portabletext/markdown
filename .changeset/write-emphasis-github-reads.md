---
"@portabletext/markdown": patch
---

fix: write emphasis GitHub reads as emphasis

Italic or bold text next to a letter, punctuation, a space or another mark was sometimes written so Markdown readers showed the asterisks or underscores instead of the formatting. It is now written so GitHub and other CommonMark readers show the formatting. To get there, the writer sometimes writes the character beside an asterisk as a character reference, such as `&#x61;` for `a`. Readers show the plain character, and converting the Markdown back gives the same text and marks. Italic is now written with `*` instead of `_`, except where it touches bold, so most italic output changes:

- an `a` followed by italic `(b)` and a `c`: was `a_(b)_c`, now `&#x61;*(b)*&#x63;`
- an `a` followed by bold `.b`: was `a**.b**`, now `&#x61;**.b**`
- italic `a ` followed by bold `b`: was `_a _**b**`, now `_a&#x20;_**b**`
