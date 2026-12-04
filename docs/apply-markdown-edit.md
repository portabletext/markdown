# `applyMarkdownEdit`

[← Back to README](../README.md)

Parsing markdown mints fresh `_key`s for text blocks (see [Round-trip behavior](./round-trip.md)), so converting a document to markdown, editing one word, and converting back returns what looks like a full rewrite: comment anchors detach, history churns, and granular patching is impossible. `applyMarkdownEdit` converts edited markdown back to Portable Text and restores stored `_key`s the way the same edit in an editor would have kept them:

```ts
import {applyMarkdownEdit, portableTextToMarkdown} from '@portabletext/markdown'

const stored = [
  {
    _type: 'block',
    _key: 'b1',
    style: 'normal',
    children: [{_type: 'span', _key: 's1', text: 'Ships tomorow.', marks: []}],
    markDefs: [],
  },
]

const markdown = portableTextToMarkdown(stored)
// markdown === 'Ships tomorow.'; an agent (or anything else) fixes the typo
const edited = applyMarkdownEdit(stored, 'Ships tomorrow.')
```

`edited`:

```json
[
  {
    "_type": "block",
    "_key": "b1",
    "style": "normal",
    "children": [
      {"_type": "span", "_key": "s1", "text": "Ships tomorrow.", "marks": []}
    ],
    "markDefs": []
  }
]
```

Keys follow the edit the way they would in an editor, and when the evidence is unclear, a block gets a fresh key rather than a wrong one. The result is a value, not patches; output keys are always unique among siblings; the inputs are never mutated.

## What keeps its key

- Unchanged and moved blocks. Repeated content pairs in order.
- A block rewritten in place, like typing over it. Style changes count as rewrites, and an edited table cell keeps the whole table's keys.
- A split keeps the key on the first non-empty fragment, like pressing enter; a merge keeps the first block's key, like pressing backspace. A soft-wrap join is a merge.
- A typo fix lands as a text change on the same span, and editing a link's URL keeps its annotation key. Two identical annotations in one block (the same link twice, say) pair in order, like any repeated content.
- A `json:object` payload keeps the `_key` it carries, unless the payload matches stored content, which keeps the stored key: editing markdown cannot re-key existing content.
- A `json:object` payload without a `_key`, or with an empty or non-string one, gets a generated key, unless it matches stored content, which keeps the stored key.

## What gets restored

Markdown cannot carry everything a block stores, so an adopted block gets back what the edit could not have touched:

- A field the dialect cannot express, like a text block's `alignment`, including a whole custom object-array field the dialect drops. A field markdown does express, like `language` on a code block, follows the edit.
- A custom style, list kind, or decorator markdown has no syntax for.
- An empty or whitespace-only paragraph, which has no markdown form at all (blank lines are the block separator): it is restored next to its surviving neighbor, and deleted along with that neighbor if the neighbor goes. This covers top-level blocks; an empty paragraph nested inside a table cell or callout content is not restored. An empty heading or list item has a visible markdown form (`## `, `- `) and round-trips like any other block.
- A block the edit did not touch comes back exactly as stored, span structure and unmappable marks included: an adjacent pair of spans that only differ by a decorator markdown has no syntax for keeps its split rather than merging into the one span a plain parse would produce.

## When keys reset

- Ambiguity: when an insertion or deletion makes a match unclear, a block keeps its key only on clear evidence; everything else gets a new key, and short blocks near the change are the usual casualties.
- Indistinguishable edits: replacing a block with unrelated content in the same position keeps its key (the end state is identical to a rewrite), and a whole-document rewrite that keeps the block count pairs blocks in order. That last one is deliberate: a translation keeps every anchor by position, which is the behavior translate flows need. The cost is that a reorder-plus-edit with balanced counts mispairs the same way, block-level and sibling-level alike.
- Caps: on very large ambiguous edits, evidence gathering is size- and time-capped and degrades to fresh keys rather than waiting, so near the caps, which keys survive can vary with machine speed.
- Refusal: a stored value that cannot survive its own serialize→parse round trip resets the whole document to the plain conversion, every key fresh except the ones `json:object` payloads carry.

## Options

The options bag mirrors the two converters, plus a top-level `schema`: `deserialize` takes the rest of `markdownToPortableText`'s options and `serialize` takes the rest of `portableTextToMarkdown`'s. `schema` is taken once and governs both directions, because restoring keys depends on the two serializations agreeing. Pass the same `serialize` options that produced the markdown that was edited. The `deserialize` options apply to the stored value as well as the edited markdown, with two exceptions: new keys come from `deserialize.keyGenerator` (or the built-in generator), and `onDegradation` reports only on the edited markdown.

## Observing reconciliation

Pass `onReconciliation` to see what happened to every key. The callback fires exactly once per call, synchronously, right before the function returns:

```ts nocheck
import {applyMarkdownEdit} from '@portabletext/markdown'

applyMarkdownEdit(stored, editedMarkdown, {
  onReconciliation: (report) => {
    if (report.keyMatching === 'skipped') {
      // report.reason is 'round-trip-mismatch' (the stored value cannot
      // survive its own serialize→parse round trip) or
      // 'document-too-large'. The returned value is the plain
      // conversion, every key fresh except the ones `json:object`
      // payloads carry. A 'round-trip-mismatch' report also carries
      // report.mismatch, naming where and why the round trip failed:
      // a `type`, a `storedPath` into the stored value, a readable
      // `message`, and an optional `snippet` of the text that came
      // back
      return
    }
    report.preservedKeys // stored keys that survived, with a basis, a path, and whether the value changed
    report.keyFallbacks // regions that got fresh keys instead of a guess
    report.renamedKeys // keys rewritten to keep siblings unique
    report.hiddenLosses // stored content the markdown never showed that is missing from the result
    report.markdownLosses // what the edited markdown said that the result does not hold
    report.undeclaredObjects // objects the edit added whose type the schema does not declare
  },
})
```

Every `key` and `path` in the report matches the returned value exactly, except `mismatch.storedPath` and each `hiddenLosses` entry's `path`, which address the stored value passed in. A path segment is a string field name, a number array index, or `{_key}` for a keyed element, the same convention as editor paths. Which keys survived, the paths, `renamedKeys`, `keyMatching`, and `mismatch.type` are facts of that invocation, safe to branch on. Match on `mismatch.type` (`'type-changed'`, `'text-changed'`, or `'block-count-changed'`), not `mismatch.message`: the message can change between releases. A preserved key's `basis` names the matching method (`'content-unchanged'`, `'content-moved'`, `'content-split'`, `'content-merged'`, `'same-position'`, `'similar-content'`) and is advisory: near the evidence caps it can vary with machine speed, so never branch on it. `valueChanged`, by contrast, is a stable fact of the invocation, safe to branch on: it is `true` when the node wearing that key differs from its stored counterpart, field order aside but array order significant. Any difference counts, including a descendant key rewritten to keep siblings unique, or a key filled in for a stored node that had none. `false` guarantees the returned node deep-equals the stored one. A node absent from `preservedKeys` was not restored from the stored value, whether its key is fresh or carried by a `json:object` payload, so a caller who needs to know whether one of those changed has to compare it directly. The next section shows how to check `json:object` payloads that way. The exported `ReconciliationReport`, `ReconciliationKeyPath` and `UndeclaredObject` types are `@beta`.

## Losses the markdown did not show

Content the `serialize` options have no markdown form for (an annotation or decorator with no mark renderer, a block style or list-item kind with no renderer) never reaches whoever edits the markdown. `applyMarkdownEdit` restores it where it can. Both report variants carry `hiddenLosses`: one `SerializeDegradation` per such loss whose content is missing from the returned value, with `path` addressing the stored value. A stored block whose `_key` is missing from the returned value has all of its losses listed, whether the edit deleted it or rewrote it so far that it came back with a fresh key. Whether the removal was intended is yours to decide.

## Losses in the edited markdown

The edited markdown can also say things the schema cannot hold. Both report variants carry `markdownLosses`: the `Degradation` entries `deserialize.onDegradation` receives for `editedMarkdown`, in the same order, except `object-type-undeclared`. Each one means the result differs from what the markdown said, for example a heading level the schema has no style for, a dropped decorator, a flattened table, or fields dropped from a `json:object` carrier. Your own `deserialize.onDegradation` still receives every entry, and a throw from it still propagates.

## Objects the schema does not declare

A `json:object` payload whose type the schema does not declare is kept as written, so nothing is lost, but the result holds content the schema does not allow. Both report variants carry `undeclaredObjects`: one `UndeclaredObject` per such object in the returned value that the stored value did not already hold, in document order. Each entry has the object's `_type`, its `_key` when it has one, a `position` of `'block'` or `'inline'`, a `path` into the returned value, and a `message` for display, the same text as the object's `object-type-undeclared` degradation. Only top-level block objects and the inline objects of top-level text blocks are checked. The fields of a declared object, such as a table's cells or a container's own array, are not searched: what a payload holds inside its fields is validated like any other write of that object. An object the stored value already held in the same position, with the same `_type` and `_key`, is not listed, and editing the paragraph around an inline object does not list it even when the paragraph gets a fresh key. A stored object with no `_key` gets a fresh one from the round trip, so it is matched by its `_type` and content instead. Each stored object matches at most one object in the result, so adding a second object of a stored type lists the new one.

Together the three lists say whether saving the result loses content or adds content the schema does not allow. Refuse or retry when any of them is non-empty:

```ts nocheck
import {applyMarkdownEdit} from '@portabletext/markdown'

const problems: Array<string> = []
const edited = applyMarkdownEdit(stored, editedMarkdown, {
  onReconciliation: (report) => {
    problems.push(
      ...report.hiddenLosses.map((loss) => loss.message),
      ...report.markdownLosses.map((loss) => loss.message),
      ...report.undeclaredObjects.map((object) => object.message),
    )
  },
})

if (problems.length > 0) {
  throw new Error(`The edit cannot be saved as is: ${problems.join('\n')}`)
}
```

## Guarding `json:object` payloads

An edit can change `json:object` payloads like any other content. To keep an agent away from certain objects, check the result before saving it:

```ts nocheck
import {isDeepStrictEqual} from 'node:util'
import {applyMarkdownEdit} from '@portabletext/markdown'

const edited = applyMarkdownEdit(stored, editedMarkdown)

// The objects the agent must leave alone
const isProtected = (block: {_type: string}) => block._type === 'productTeaser'

const protectedBefore = stored.filter(isProtected)
const keysBefore = new Set(protectedBefore.map((block) => block._key))
const editedByKey = new Map(edited.map((block) => [block._key, block]))

const changedOrDeleted = protectedBefore.filter(
  (block) => !isDeepStrictEqual(block, editedByKey.get(block._key)),
)
const added = edited.filter(
  (block) => isProtected(block) && !keysBefore.has(block._key),
)

if (changedOrDeleted.length > 0 || added.length > 0) {
  // Reject the edit. An agent loop can pass this message back as the retry prompt.
  throw new Error('Leave the product teasers exactly as they are.')
}
```

The snippet checks top-level blocks. For objects inside a text block's `children` or a table cell, run the same two checks within each parent, matching parents by `_key`: objects under a parent whose key did not survive count as deleted, and objects under a new parent count as added.

## Concurrent edits

Reconciling an unchanged serialization returns the stored value byte for byte for the content the edit did not touch, keys, span structure, and unmappable marks included; content the edit did touch still comes back canonicalized, with its keys restored where reconciliation can trace them. `applyMarkdownEdit` does not merge concurrent edits: reconcile against the exact value that produced the markdown, and before writing the result back, check that the stored field still equals that value. If it changed while the markdown was being edited, the edit describes a document that no longer exists, and writing it would silently overwrite the newer changes: serialize the current value and redo the edit instead.
