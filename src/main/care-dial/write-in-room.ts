/** Writes a worker's Dispatch in the place held for it; `write` must not wait for anything. */
export async function writeInRoom<T>(
  room: Promise<() => void> | undefined,
  write: () => T
): Promise<T> {
  const letGo = await room
  try {
    return write()
  } finally {
    letGo?.()
  }
}
