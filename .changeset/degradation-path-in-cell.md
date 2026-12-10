---
"@portabletext/markdown": patch
---

fix: point a degradation's `path` at the cell that held the offending span

When two cells of one table row each held a span with the same `_key`, a degradation reported from the second cell carried the first cell's `path`. A degradation now addresses the span inside the cell that produced it. A keyless span, which has nothing for the conversion to address it by, now reports the path of the text block that held it instead of only the top-level block's position.
