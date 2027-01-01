// Which step was chosen where, in one file beside the profile. Kept by time, so a chat keeps the step
// it began on when the choice for new chats moves on.
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { CARE_STEPS, type CareChoice } from '#shared/care-dial/care-dial'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { CoalescingFileWriter } from '../filesystem/coalescing-file-writer'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

export const CARE_DIAL_FILE = 'care-dial.json'
const MAX_KEYS = 2_000
const MAX_PER_KEY = 50

const ChosenSchema = lazyZodSchema(() =>
  z.object({
    at: z.number(),
    choice: z
      .object({
        step: z.enum(CARE_STEPS),
        agent: z.enum(['claude', 'codex']),
        model: z.string().min(1),
        effort: z.string().min(1)
      })
      .nullable()
  })
)
type Chosen = z.infer<typeof ChosenSchema>
const FileSchema = lazyZodSchema(() =>
  z.object({ chosen: z.record(z.string(), z.array(ChosenSchema)) })
)

export class CareDialStore {
  private chosen = new Map<string, Chosen[]>()
  private opening: Promise<void> | null = null
  private readonly writer = new CoalescingFileWriter<ReadonlyMap<string, Chosen[]>>((chosen) =>
    this.commit(chosen)
  )

  constructor(private readonly file: string) {}

  /** Reads the file once; await it before any read or write. */
  open(): Promise<void> {
    return (this.opening ??= this.load())
  }

  /** Whether anyone ever turned the dial here; without it nothing has to be looked up. */
  get used(): boolean {
    return this.chosen.size > 0
  }

  /** The newest choice by `by`; undefined when none was made by then. */
  read(key: string, by = Number.POSITIVE_INFINITY): CareChoice | null | undefined {
    return this.chosen.get(key)?.findLast(({ at }) => at <= by)?.choice
  }

  write(keys: readonly string[], choice: CareChoice | null, at: number): void {
    const next = new Map(this.chosen)
    for (const key of keys) {
      const earlier = next.get(key) ?? []
      // Last in the map is last written, so the oldest keys are the ones dropped.
      next.delete(key)
      next.set(key, [...earlier, { at, choice }].slice(-MAX_PER_KEY))
    }
    this.chosen = new Map([...next].slice(-MAX_KEYS))
    this.writer.save(this.chosen)
  }

  private async commit(chosen: ReadonlyMap<string, Chosen[]>): Promise<boolean> {
    try {
      await writeFileDurable(
        durableWriteTempPath(this.file),
        this.file,
        JSON.stringify({ chosen: Object.fromEntries(chosen) }),
        0o600
      )
      return true
    } catch (error) {
      console.warn('[care-dial] could not save the steps; trying again', error)
      return false
    }
  }

  private async load(): Promise<void> {
    try {
      const { chosen } = FileSchema.parse(JSON.parse(await readFile(this.file, 'utf8')))
      this.chosen = new Map(Object.entries(chosen))
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        console.warn(
          '[care-dial] could not read the saved steps; chats show their own choice',
          error
        )
      }
    }
  }
}
