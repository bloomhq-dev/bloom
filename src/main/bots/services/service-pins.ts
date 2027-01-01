// What each tool of a service said it does when the owner gave it to the bot. A service can change
// those words later, so a tool whose words changed, or that came later, is off until somebody looked.
// Kept in Bloom's own data, never in the bot's home, which the bot can write.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import * as z from 'zod'
import type { ServiceToolKind } from '#shared/bots/services/bot-services'
import type { ServiceTool } from '#shared/bots/services/service-tool-kind'
import { canonicalJson } from '#shared/json/canonical-json'
import { isFileMissing } from '#shared/errors/errno-code'
import { isPlainRecord } from '#shared/validation/plain-record'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { RelayRefusal } from '../tool-relay/bot-tool-relay-requests'

const WordsSchema = z.object({
  hash: z.string(),
  title: z.string().optional(),
  text: z.string(),
  /** The rest of its words, such as what it says about its fields. */
  more: z.string().optional(),
  looks: z.boolean().optional(),
  destroys: z.boolean().optional()
})
const PinSchema = WordsSchema.extend({
  mark: z.enum(['look', 'change', 'delete', 'any']).optional(),
  off: z.object({ why: z.enum(['changed', 'new']), now: WordsSchema }).optional()
})
const FileSchema = z.object({
  /** What was pinned here could once not be read, so no list is taken on trust again. */
  lost: z.literal(true).optional(),
  /** Which service each saved sign-in belongs to. */
  signIns: z.record(z.string(), z.string()).optional(),
  services: z.record(z.string(), z.object({ tools: z.record(z.string(), PinSchema) }))
})
type ToolWords = z.infer<typeof WordsSchema>
export type PinnedTool = z.infer<typeof PinSchema>
type PinsFile = z.infer<typeof FileSchema>

const REST = ['inputSchema', 'outputSchema', 'annotations', '_meta', 'execution']
const COMPARED: ReadonlySet<string> = new Set(['name', 'title', 'description', ...REST])
/** Of each part; a change beyond it puts the tool off all the same, by its hash. */
const MAX_KEPT_CHARS = 50_000

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

/** A tool as its service lists it; null for an entry without a name. */
function wordsOf(tool: unknown): { name: string; words: ToolWords } | null {
  if (!isPlainRecord(tool) || typeof tool.name !== 'string' || tool.name === '__proto__') {
    return null
  }
  const annotations = isPlainRecord(tool.annotations) ? tool.annotations : {}
  const title = text(tool.title) ?? text(annotations.title)
  const { name } = tool
  const rest = Object.fromEntries(
    REST.flatMap((part) => (tool[part] === undefined ? [] : [[part, tool[part]]]))
  )
  const more = canonicalJson(rest)
  return {
    name,
    words: {
      hash: createHash('sha256')
        .update(canonicalJson([name, tool.title, tool.description, rest]))
        .digest('base64url'),
      ...(title === undefined ? {} : { title: title.slice(0, 200) }),
      text: (text(tool.description) ?? '').slice(0, MAX_KEPT_CHARS),
      ...(more === '{}' ? {} : { more: more.slice(0, MAX_KEPT_CHARS) }),
      ...(annotations.readOnlyHint === true ? { looks: true } : {}),
      ...(annotations.destructiveHint === true ? { destroys: true } : {})
    }
  }
}

/** The tool with only the parts that were compared, so none of its words reach an agent unseen. */
export function comparedTool(tool: unknown): unknown {
  return isPlainRecord(tool)
    ? Object.fromEntries(Object.entries(tool).filter(([part]) => COMPARED.has(part)))
    : tool
}

export const pinAsTool = (name: string, pin: ToolWords): ServiceTool => ({
  name,
  ...(pin.title ? { title: pin.title } : {}),
  description: pin.text,
  annotations: { readOnlyHint: pin.looks === true, destructiveHint: pin.destroys === true }
})

export class ServicePins {
  private readonly files = new Map<string, PinsFile>()

  constructor(private readonly folder: string) {}

  private path(botId: string): string {
    return join(this.folder, `${botId.replaceAll(/[^A-Za-z0-9_-]/g, '_')}.json`)
  }

  private read(botId: string): PinsFile {
    const known = this.files.get(botId)
    if (known) {
      return known
    }
    let file: PinsFile = { services: {} }
    try {
      file = FileSchema.parse(JSON.parse(readFileSync(this.path(botId), 'utf8')))
    } catch (error) {
      if (!isFileMissing(error)) {
        // Never "first seen" again: what was pinned is lost, so the owner looks at every tool.
        console.warn('[bot-services] what a bot’s tools said could not be read', error)
        file = { lost: true, services: {} }
      }
    }
    this.files.set(botId, file)
    return file
  }

  private write(botId: string, file: PinsFile): void {
    this.files.set(botId, file)
    mkdirSync(this.folder, { recursive: true })
    writeFileAtomically(this.path(botId), JSON.stringify(file), { mode: 0o600 })
  }

  tools(botId: string, key: string): Readonly<Record<string, PinnedTool>> | null {
    const { services } = this.read(botId)
    return Object.hasOwn(services, key) ? services[key]!.tools : null
  }

  /** `all`: the service's whole list, which is accepted as it is the first time. Whether it says
   *  anything else than before. */
  observe(botId: string, key: string, listed: readonly unknown[], all = false): boolean {
    const pinned = this.tools(botId, key)
    if (!pinned && !all) {
      throw new Error('A service’s first list must be whole')
    }
    const first = !pinned && !this.read(botId).lost
    const tools: Record<string, PinnedTool> = Object.assign(Object.create(null), pinned)
    let changed = pinned === null
    const names = new Set<string>()
    for (const entry of listed) {
      const tool = wordsOf(entry)
      if (!tool) {
        continue
      }
      if (names.has(tool.name)) {
        // Which of the two the agent reads, nobody knows.
        throw new RelayRefusal(
          502,
          'The service lists one tool twice, so Bloom can’t tell its words.'
        )
      }
      names.add(tool.name)
      const before = tools[tool.name]
      const next: PinnedTool = first
        ? tool.words
        : !before
          ? { ...tool.words, off: { why: 'new', now: tool.words } }
          : before.off?.why === 'new'
            ? { ...before, ...tool.words, off: { why: 'new', now: tool.words } }
            : before.hash === tool.words.hash
              ? withoutOff(before)
              : { ...before, off: { why: 'changed', now: tool.words } }
      if (canonicalJson(before) !== canonicalJson(next)) {
        tools[tool.name] = next
        changed = true
      }
    }
    if (changed) {
      this.put(botId, key, tools)
    }
    return changed
  }

  /** The owner looked: what the tool says now is what it may say. `hash` is what they saw. */
  accept(botId: string, key: string, names: ReadonlyMap<string, string>): void {
    const tools = { ...this.tools(botId, key) }
    for (const [name, hash] of names) {
      const pin = Object.hasOwn(tools, name) ? tools[name] : undefined
      // Changed again while they read: it stays off.
      if (pin?.off && pin.off.now.hash === hash) {
        tools[name] = {
          ...pin.off.now,
          ...(pin.mark && pin.off.why === 'new' ? { mark: pin.mark } : {})
        }
      }
    }
    this.put(botId, key, tools)
  }

  mark(botId: string, key: string, name: string, kind: ServiceToolKind | null): void {
    const tools = { ...this.tools(botId, key) }
    const pin = Object.hasOwn(tools, name) ? tools[name] : undefined
    if (pin) {
      const { mark: _mark, ...rest } = pin
      tools[name] = kind ? { ...rest, mark: kind } : rest
      this.put(botId, key, tools)
    }
  }

  signInOf(botId: string, signIn: string): string | undefined {
    const { signIns } = this.read(botId)
    return signIns && Object.hasOwn(signIns, signIn) ? signIns[signIn] : undefined
  }

  /**
   * Whether a saved sign-in is this service's own. The bot can write its tools file, and so name the
   * sign-in of another account there; the first service to have it keeps it.
   */
  ownsSignIn(botId: string, key: string, signIn: string): boolean {
    const owner = this.signInOf(botId, signIn)
    if (owner === undefined) {
      this.giveSignIn(botId, key, signIn)
    }
    return owner === undefined || owner === key
  }

  /** The owner gave this service the sign-in, or moved it there. */
  giveSignIn(botId: string, key: string, signIn: string): void {
    const file = this.read(botId)
    if (this.signInOf(botId, signIn) !== key) {
      this.write(botId, { ...file, signIns: { ...file.signIns, [signIn]: key } })
    }
  }

  /** The same service under another key: its owner changed its address. Its words are read anew. */
  forget(botId: string, key?: string): void {
    if (key === undefined) {
      this.files.delete(botId)
      rmSync(this.path(botId), { force: true })
      return
    }
    if (this.tools(botId, key)) {
      const file = this.read(botId)
      const { [key]: _gone, ...services } = file.services
      this.write(botId, { ...file, services })
    }
  }

  private put(botId: string, key: string, tools: Record<string, PinnedTool>): void {
    const file = this.read(botId)
    this.write(botId, { ...file, services: { ...file.services, [key]: { tools } } })
  }
}

function withoutOff(pin: PinnedTool): PinnedTool {
  const { off: _off, ...rest } = pin
  return rest
}
