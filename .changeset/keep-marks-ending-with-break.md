---
"@portabletext/markdown": patch
---

fix: keep bold, italic and strike-through that end with a line break

Bold, italic or strike-through text that ended with a line break lost its formatting and showed its asterisks or tildes as plain text.

- italic `foo` and a line break, then `after`: was `*foo  \n*after`, now `*foo*  \nafter`
- bold `foo` and a line break, then `after`: was `**foo  \n**after`, now `**foo**  \nafter`
- strike-through `foo` and a line break, then `after`: was `~~foo  \n~~after`, now `~~foo~~  \nafter`
- italic `foo` and two line breaks in a list item: was `1. *foo  \n  \n*`, which readers show as a stray bullet, now `1. *foo*  \n  \n`
