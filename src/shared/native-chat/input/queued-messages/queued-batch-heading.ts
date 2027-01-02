/** The heading Orca puts above each queued message it sends together with others. */
export function queuedBatchHeading(at: number, typist?: string): string {
  return `Queued ${at}${typist ? ` (from ${typist})` : ''}`
}

const HEADING = /^Queued \d+( \(from .+\))?$/
const BATCH = /^Queued 1( \(from .+\))?\n\n[\s\S]*\n\n---\n\nQueued 2( \(from .+\))?(\n|$)/

/** Whether a message's words are several queued messages under Orca's headings. */
export function isQueuedBatchText(text: string): boolean {
  return BATCH.test(text)
}

/** Reads one paragraph of a batch: Orca's heading, and whether another person wrote what follows. */
export function readQueuedBatchHeading(paragraph: string): { otherPerson: boolean } | null {
  const heading = HEADING.exec(paragraph.trim())
  return heading ? { otherPerson: heading[1] !== undefined } : null
}
