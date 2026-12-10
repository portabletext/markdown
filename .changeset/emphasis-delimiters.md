---
"@portabletext/markdown": minor
---

fix: choose the em and strong delimiters from the surrounding characters

`portableTextToMarkdown` always wrote `em` as `_bar_` and `strong` as `**bar**`, but `_` does not open or close emphasis inside a word, so an `em` between two word characters came out as `foo_bar_baz` and read back as plain text. Such an `em` is now written `foo*bar*baz`, which GitHub and `markdownToPortableText` both read as emphasis. An `em` that already worked, next to whitespace or at the edge of a block, keeps its `_`, so existing output does not change.

Where the characters around a mark leave no delimiter that can open or close at all, such as a `strong` reading `.y` right after `x`, the mark is written in its usual spelling and reported through `onDegradation` as the new `emphasis-unreadable` type. The delimiters are still in the text, but Markdown reads them literally, and the report says so instead of the loss passing silently.

`em` and `strong` nested over the same text now write `x***y***z` rather than `x**_y_**z`, which reparsed as literal `**` around an emphasized `y`.

Both the `em` and the `strong` renderer have to be the built-in ones for the delimiters to be chosen this way. Replacing either one keeps that renderer's output exactly as it writes it.
