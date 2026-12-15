---
"@portabletext/markdown": patch
---

fix: keep strike-through on a code span next to escaped tildes

A strike-through code span after text ending in `~~` was written without its strike-through. It now keeps it, for example ``a\~\~~~`b`~~``.
