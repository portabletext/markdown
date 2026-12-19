const hex = '0123456789abcdef'
const bytesPerKey = 6
const keysPerFill = 128

export function createDefaultKeyGenerator(): () => string {
  let buffer: Uint8Array<ArrayBuffer> | undefined
  let cursor = 0
  return () => {
    if (!buffer || cursor === buffer.length) {
      buffer = crypto.getRandomValues(
        buffer ?? new Uint8Array(keysPerFill * bytesPerKey),
      )
      cursor = 0
    }

    let key = ''
    const end = cursor + bytesPerKey
    while (cursor < end) {
      const byte = buffer[cursor++]!
      key += hex.charAt(byte >> 4) + hex.charAt(byte & 15)
    }
    return key
  }
}

/**
 * Wraps a caller-supplied key generator so one conversion can never
 * mint the same key twice. Keys attach content to its identity at
 * creation time (a span's `marks` entry points at the mark definition
 * minted with the same key), so a generator that repeats a key does
 * not just violate sibling uniqueness, it makes ownership ambiguous in
 * a way no later pass can repair: two definitions sharing a key leave
 * every referencing span attributable to either. Bounded retries, then
 * deterministic suffixing, mirroring how sibling-uniqueness repair
 * treats a generator that keeps returning claimed keys. `reservedKeys`
 * holds keys the input itself carries. Keys only need to be unique
 * among siblings, but a caller may not know the final siblings before
 * it mints, so a generated key never repeats a reserved one anywhere
 * in the conversion. It is read on every call, so the caller can fill
 * it after creating the generator but before the first key is minted.
 */
export function uniqueKeyGenerator(
  generator: () => string,
  reservedKeys: ReadonlySet<string> = new Set(),
): () => string {
  const mintedKeys = new Set<string>()
  const isClaimed = (key: string) =>
    mintedKeys.has(key) || reservedKeys.has(key)
  return () => {
    let candidate = generator()
    for (let attempt = 0; attempt < 3 && isClaimed(candidate); attempt++) {
      candidate = generator()
    }
    if (isClaimed(candidate)) {
      const base = candidate
      let suffix = 2
      while (isClaimed(`${base}-${suffix}`)) {
        suffix++
      }
      candidate = `${base}-${suffix}`
    }
    mintedKeys.add(candidate)
    return candidate
  }
}
