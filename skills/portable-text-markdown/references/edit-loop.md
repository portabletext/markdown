# An edit loop with `applyMarkdownEdit`

Use this when an agent, a model or a user edits a stored Portable Text value as Markdown and the result is saved back. The loop has four steps: serialize, edit, apply, check before writing.

```ts
import {isDeepStrictEqual} from 'node:util'
import {
  applyMarkdownEdit,
  portableTextToMarkdown,
  type ReconciliationReport,
} from '@portabletext/markdown'
import {
  compileSchema,
  defineSchema,
  type PortableTextBlock,
} from '@portabletext/schema'

const schema = compileSchema(
  defineSchema({
    styles: [{name: 'normal'}, {name: 'h2'}],
    decorators: [{name: 'strong'}, {name: 'em'}],
    annotations: [{name: 'link', fields: [{name: 'href', type: 'string'}]}],
    blockObjects: [
      {name: 'productTeaser', fields: [{name: 'productId', type: 'string'}]},
    ],
  }),
)

// The objects the agent must leave alone
const isProtected = (block: PortableTextBlock) =>
  block._type === 'productTeaser'

export async function editWithAgent(options: {
  load: () => Promise<Array<PortableTextBlock>>
  // Writes `value` only if the stored value still equals `expected`
  // (a revision check or a transaction), and returns false otherwise.
  save: (
    value: Array<PortableTextBlock>,
    expected: Array<PortableTextBlock>,
  ) => Promise<boolean>
  edit: (markdown: string) => Promise<string>
}) {
  const stored = await options.load()
  const markdown = portableTextToMarkdown(stored, {schema})
  const editedMarkdown = await options.edit(markdown)

  let report: ReconciliationReport | undefined
  const edited = applyMarkdownEdit(stored, editedMarkdown, {
    schema,
    onReconciliation: (reconciliation) => {
      report = reconciliation
    },
  })

  // 1. Losses and objects the schema doesn't allow
  const problems = report
    ? [
        ...report.hiddenLosses.map((loss) => loss.message),
        ...report.markdownLosses.map((loss) => loss.message),
        ...report.undeclaredObjects.map((object) => object.message),
      ]
    : []

  // 2. Protected objects changed, deleted or added
  const before = stored.filter(isProtected)
  const keysBefore = new Set(before.map((block) => block._key))
  const editedByKey = new Map(edited.map((block) => [block._key, block]))
  const changedOrDeleted = before.filter(
    (block) => !isDeepStrictEqual(block, editedByKey.get(block._key)),
  )
  const added = edited.filter(
    (block) => isProtected(block) && !keysBefore.has(block._key),
  )
  if (changedOrDeleted.length > 0 || added.length > 0) {
    problems.push('Leave the product teasers exactly as they are.')
  }

  if (problems.length > 0) {
    // An agent loop can send these back as the retry prompt.
    return {saved: false as const, problems}
  }

  // 3. Someone else wrote while the agent was editing. Checking with a
  // separate load before saving would leave a gap for another write.
  if (!(await options.save(edited, stored))) {
    return {saved: false as const, problems: ['The document changed. Retry.']}
  }
  return {saved: true as const, problems}
}
```

## What the report tells you

`onReconciliation` is called exactly once per call, synchronously, before `applyMarkdownEdit` returns. The report has two variants:

- `keyMatching: 'performed'`: `preservedKeys`, `keyFallbacks` and `renamedKeys` say what happened to each key.
- `keyMatching: 'skipped'`: key matching gave up on the whole document (`reason` is `'round-trip-mismatch'` or `'document-too-large'`). The result is a plain conversion with fresh keys, except the keys `json:object` payloads carry. A `'round-trip-mismatch'` also has `mismatch`, with a `type`, a `storedPath`, a `message` and an optional `snippet`.

Both variants carry `hiddenLosses`, `markdownLosses` and `undeclaredObjects`.

- `hiddenLosses` lists stored content that the Markdown never showed (a decorator or annotation with no renderer, a style or list kind with no renderer) and that is missing from the result. `applyMarkdownEdit` restores such content when the block keeps its key, so an entry usually means the block was deleted or rewritten beyond recognition.
- `markdownLosses` lists the parse-side degradations of the edited Markdown, except `object-type-undeclared`.
- `undeclaredObjects` lists objects the edit added whose type the schema doesn't declare at that position. Only top-level block objects and inline objects in top-level text blocks are checked.
- Paths in the report address the returned value, except `mismatch.storedPath` and the `hiddenLosses` paths, which address the stored value.
- Safe to branch on: which keys survived, the paths, `renamedKeys`, `keyMatching`, `reason`, `mismatch.type` and `valueChanged`. Not safe: `basis` and any `message`.
- Deletions aren't listed. Derive them as stored keys minus returned keys.
- `ReconciliationReport`, `ReconciliationKeyPath` and `UndeclaredObject` are `@beta` types.

## The protected-object check

The check above covers top-level blocks. For objects inside a text block's `children` or a table cell, run the same two checks within each parent, matching parents by `_key`. Objects under a parent whose key didn't survive count as deleted, and objects under a new parent count as added.

## When keys reset

`applyMarkdownEdit` keeps a key only on clear evidence. Expect fresh keys for short blocks next to an insertion or deletion, for everything after a very large ambiguous edit (evidence gathering is size- and time-capped), and for the whole document when the stored value can't survive its own serialize and parse round trip. A rewrite that keeps the block count pairs blocks by position, which is what a translation flow wants.

Full detail: [`applyMarkdownEdit`](https://github.com/portabletext/markdown/blob/main/docs/apply-markdown-edit.md).
