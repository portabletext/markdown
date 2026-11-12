/**
 * Whether the renderer is inside a content-prefixing container (a callout,
 * a `types.blockquote` object, a list item). GFM reads `[!NOTE]` as an
 * alert marker only on the first line of a block quote that nothing else
 * encloses, so `DefaultCalloutRenderer` writes the marker only outside one
 * and falls back to the object carrier inside.
 *
 * The flag travels with the render call: a container marks the arguments
 * it hands `renderNode`, and `createRenderNode`'s dispatch passes it on to
 * the renderer it picks. A custom container renderer that wraps
 * `renderNode` and forwards its arguments therefore keeps the flag, where
 * a flag hanging off the `renderNode` function itself would be lost the
 * moment the wrapper replaced that function. A symbol key keeps it off the
 * public argument and option types a custom renderer's `.d.ts` would
 * otherwise expose it through.
 */
const insideContainer = Symbol('insideContainer')

type ContainerAware = {[insideContainer]?: boolean}

export function markInsideContainer<T extends object>(carrier: T): T {
  const marked: T & ContainerAware = {...carrier, [insideContainer]: true}
  return marked
}

export function isInsideContainer(carrier: object): boolean {
  const marked: ContainerAware = carrier
  return marked[insideContainer] === true
}

/**
 * Whether the render call is a content block of such a container, rendered
 * with a style of its own. A container prefixes every line it holds, and a
 * block style's marker only reaches the line it opens, so the style
 * survives exactly when what the renderers write fits on that line. Which
 * fields they read is theirs to choose, and a custom renderer can write a
 * break from no field at all, so `renderBlock` writes the block and reads
 * the result instead of guessing from the block.
 *
 * Unlike the flag above this marks the one call rather than the walk below
 * it: a block further down is its own container's content, or nobody's.
 */
const containerContent = Symbol('containerContent')

type ContentAware = {[containerContent]?: boolean}

export function markContainerContent<T extends object>(carrier: T): T {
  const marked: T & ContentAware = {...carrier, [containerContent]: true}
  return marked
}

export function isContainerContent(carrier: object): boolean {
  const marked: ContentAware = carrier
  return marked[containerContent] === true
}
