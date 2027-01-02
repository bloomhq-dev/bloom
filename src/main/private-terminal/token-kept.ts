/** Hears that the third of Claude's steps ended well: InstaBox has another token. Never the token itself. */
type Listener = () => Promise<void>
const listeners = new Set<Listener>()

export function whenTokenKept(listener: Listener): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export async function tokenKept(): Promise<void> {
  await Promise.all(
    [...listeners].map((listener) =>
      listener().catch((error: unknown) => console.warn('[private-terminal]', error))
    )
  )
}
