// Which context sizes were chosen in which chat, in one file beside the profile.
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { ChatContext } from '#shared/team/context-sizes'
import { CoalescingFileWriter } from '../filesystem/coalescing-file-writer'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

const MAX_CHATS = 2_000

const FileSchema = lazyZodSchema(() =>
  z.object({ chats: z.record(z.string(), z.record(z.string(), z.number().nullable())) })
)

export class ChatContextStore {
  private chats = new Map<string, ChatContext>()
  private opening: Promise<void> | null = null
  private readonly writer = new CoalescingFileWriter<ReadonlyMap<string, ChatContext>>((chats) =>
    this.commit(chats)
  )

  constructor(private readonly file: string) {}

  /** Reads the file once; await it before any read or write. */
  open(): Promise<void> {
    return (this.opening ??= this.load())
  }

  read(chat: string): ChatContext {
    return this.chats.get(chat) ?? {}
  }

  write(chat: string, model: string, size: number | null | 'team'): void {
    const next = new Map(this.chats)
    const { [model]: _before, ...others } = next.get(chat) ?? {}
    const sizes = size === 'team' ? others : { ...others, [model]: size }
    // Last in the map is last written, so the oldest chats are the ones dropped.
    next.delete(chat)
    if (Object.keys(sizes).length > 0) {
      next.set(chat, sizes)
    }
    this.chats = new Map([...next].slice(-MAX_CHATS))
    this.writer.save(this.chats)
  }

  private async commit(chats: ReadonlyMap<string, ChatContext>): Promise<boolean> {
    try {
      await writeFileDurable(
        durableWriteTempPath(this.file),
        this.file,
        JSON.stringify({ chats: Object.fromEntries(chats) }),
        0o600
      )
      return true
    } catch (error) {
      console.warn('[chat-context] could not save the sizes; trying again', error)
      return false
    }
  }

  private async load(): Promise<void> {
    try {
      const { chats } = FileSchema.parse(JSON.parse(await readFile(this.file, 'utf8')))
      this.chats = new Map(Object.entries(chats))
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        console.warn(
          '[chat-context] could not read the saved sizes; chats use the Team page',
          error
        )
      }
    }
  }
}
