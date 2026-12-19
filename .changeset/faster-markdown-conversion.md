---
"@portabletext/markdown": patch
---

fix: converting large Markdown documents to Portable Text is faster

`markdownToPortableText` now draws random bytes for generated keys 128 keys at a time instead of once per key. Converting 1 MiB of Markdown took about 650 ms instead of about 1,550 ms in our measurements; the gain depends on how slow random number generation is on your platform. Generated keys look the same as before, and a custom `keyGenerator` is called exactly as before.
