---
"@portabletext/markdown": patch
---

fix: escape a single `~` so GitHub doesn't show the text as strikethrough

Text such as `x~y~z` was written unchanged, and GitHub shows `~y~` as strikethrough. A `~` in plain text is now written as `\~`. A single `~` inside a web address, such as `www.example.com/~user`, stays as it is, so the link still points at the same address:

- `x~y~z`: was `x~y~z`, now `x\~y\~z`
- `www.example.com/~user`: unchanged
