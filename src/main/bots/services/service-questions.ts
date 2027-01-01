// A call that waits for the owner's yes. The gate keeps what it will send, so the owner sees exactly
// that; a yes is for that one call, with those arguments, and ends by itself.
import { createHash, randomUUID } from 'node:crypto'
import type {
  BotServiceQuestion,
  ServiceFieldKind,
  ServiceToolKind
} from '#shared/bots/services/bot-services'
import { canonicalJson } from '#shared/json/canonical-json'
import { isPlainRecord } from '#shared/validation/plain-record'

/** Below the time after which agents give up on a tool call themselves (Codex: 60 seconds). */
export const HOLD_MS = 45_000
const YES_MS = 15 * 60_000
const OPEN_MS = 24 * 60 * 60_000
const SESSION_YES_MS = 12 * 60 * 60_000
const MAX_OPEN = 20
/** More than this nobody reads before a yes, so it is refused and never asked in part. */
export const MAX_SHOWN_CHARS = 100_000

export type ServiceAnswer = 'once' | 'session' | 'no'
export type ServiceAsk = {
  botId: string
  key: string
  serviceName: string
  /** Where it goes, without secrets: two services can have names that look alike. */
  address: string
  tool: string
  toolTitle?: string
  kind: ServiceToolKind
  args: unknown
  /** The agent's session with the service; a wider yes counts for this one only. */
  session: string | null
}
type Kept = {
  view: BotServiceQuestion
  ask: ServiceAsk
  signature: string
  waiter: ((answer: 'yes' | 'no') => void) | null
  answered: { yes: boolean; at: number } | null
}

const HIDDEN = /[\p{Cc}\p{Cf}\p{DI}\p{Zl}\p{Zp}\u2800]/gu
/** A picture, so not a letter or digit: those signs would hide after one in an address. */
const PICTURE = /\p{ExtPict}\p{EMod}?$/u
const IS_PICTURE = /^\p{ExtPict}/u
const KEYCAP = /[0-9#*]$/

/** Signs nobody sees, or that turn the text around, by their number: the owner reads what is sent. */
export const withHiddenSigns = (text: string): string =>
  text.replace(HIDDEN, (sign, at: number) => {
    const before = text.slice(Math.max(0, at - 5), at)
    const after = text.slice(at + sign.length, at + sign.length + 2)
    const isPlain =
      sign === '\n' ||
      sign === '\t' ||
      (sign === '\r' && text[at + 1] === '\n') ||
      (sign === '\uFE0F' &&
        (PICTURE.test(before) || (KEYCAP.test(before) && after.startsWith('\u20E3')))) ||
      (sign === '\u200D' && PICTURE.test(before.replace(/\uFE0F$/, '')) && IS_PICTURE.test(after))
    return isPlain
      ? sign
      : `‹U+${sign.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}›`
  })

/** What a field holds when it is no text: 100 and "100" are not the same call. */
const kindOf = (value: unknown): ServiceFieldKind | undefined =>
  typeof value === 'string'
    ? undefined
    : typeof value === 'number'
      ? 'number'
      : typeof value === 'boolean'
        ? 'switch'
        : value === null || value === undefined
          ? 'nothing'
          : 'parts'

const field = (name: string, value: unknown): BotServiceQuestion['fields'][number] => {
  const kind = kindOf(value)
  const text = typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '')
  return {
    name: withHiddenSigns(name),
    value: withHiddenSigns(text),
    ...(kind ? { kind } : {})
  }
}

/** Every field whole; null when it is too much to read before a yes. */
export function serviceQuestionFields(args: unknown): BotServiceQuestion['fields'] | null {
  const fields = (isPlainRecord(args) ? Object.entries(args) : [['', args] as const]).map(
    ([name, value]) => field(name, value)
  )
  const size = fields.reduce((sum, { name, value }) => sum + name.length + value.length, 0)
  return size > MAX_SHOWN_CHARS ? null : fields
}

export class ServiceQuestions {
  private readonly kept = new Map<string, Kept>()
  private readonly sessions = new Map<string, number>()

  constructor(
    private readonly changed: (botId: string) => void,
    private readonly now: () => number = Date.now,
    private readonly holdMs = HOLD_MS
  ) {}

  /** `waiting`: nobody answered yet; the same call again takes the answer up. */
  async ask(
    ask: ServiceAsk,
    signal: AbortSignal
  ): Promise<'yes' | 'no' | 'waiting' | 'too-many' | 'too-long'> {
    this.sweep()
    if (ask.session && ask.kind === 'change' && this.sessions.has(sessionKey(ask))) {
      return 'yes'
    }
    const signature = createHash('sha256')
      .update(canonicalJson([ask.botId, ask.key, ask.tool, ask.kind, ask.args]))
      .digest('hex')
    const same = [...this.kept.values()].filter((each) => each.signature === signature)
    const answered = same.find((each) => each.answered)
    if (answered?.answered) {
      // A yes is spent here; a no stays, so asking again and again does not ask the owner again.
      if (answered.answered.yes) {
        this.kept.delete(answered.view.id)
      }
      return answered.answered.yes ? 'yes' : 'no'
    }
    let question = same.find((each) => !each.waiter)
    if (!question) {
      const fields = serviceQuestionFields(ask.args)
      if (!fields) {
        return 'too-long'
      }
      if (
        [...this.kept.values()].filter((e) => e.ask.botId === ask.botId && !e.answered).length >=
        MAX_OPEN
      ) {
        return 'too-many'
      }
      question = {
        ask,
        signature,
        waiter: null,
        answered: null,
        view: {
          id: randomUUID(),
          service: ask.key,
          serviceName: ask.serviceName,
          address: ask.address,
          tool: withHiddenSigns(ask.tool),
          ...(ask.toolTitle ? { toolTitle: withHiddenSigns(ask.toolTitle) } : {}),
          kind: ask.kind,
          fields,
          at: this.now(),
          ...(ask.session && ask.kind === 'change' ? { wider: true as const } : {})
        }
      }
      this.kept.set(question.view.id, question)
    }
    question.ask = ask
    return this.hold(question, signal)
  }

  private hold(question: Kept, signal: AbortSignal): Promise<'yes' | 'no' | 'waiting'> {
    const { parked: _parked, ...view } = question.view
    question.view = view
    return new Promise((resolve) => {
      const done = (answer: 'yes' | 'no' | 'waiting'): void => {
        clearTimeout(timer)
        signal.removeEventListener('abort', left)
        question.waiter = null
        if (answer === 'waiting') {
          question.view = { ...question.view, parked: true }
          this.changed(question.ask.botId)
        }
        resolve(answer)
      }
      const left = (): void => done('waiting')
      const timer = setTimeout(left, this.holdMs)
      signal.addEventListener('abort', left, { once: true })
      question.waiter = done
      this.changed(question.ask.botId)
      if (signal.aborted) {
        left()
      }
    })
  }

  open(botId: string): BotServiceQuestion[] {
    this.sweep()
    return [...this.kept.values()]
      .filter((each) => each.ask.botId === botId && !each.answered)
      .map((each) => each.view)
  }

  answer(botId: string, id: string, answer: ServiceAnswer): ServiceAsk | null {
    this.sweep()
    const question = this.kept.get(id)
    if (!question || question.ask.botId !== botId || question.answered) {
      return null
    }
    const { ask } = question
    if (answer === 'session' && ask.session && ask.kind === 'change') {
      this.sessions.set(sessionKey(ask), this.now() + SESSION_YES_MS)
    }
    if (question.waiter && answer !== 'no') {
      this.kept.delete(id)
      question.waiter('yes')
    } else {
      question.answered = { yes: answer !== 'no', at: this.now() }
      question.waiter?.('no')
    }
    this.changed(botId)
    return ask
  }

  /** The owner changed what the bot may do: nothing said before counts any more. */
  drop(botId: string, key?: string): void {
    for (const [id, question] of this.kept) {
      if (question.ask.botId === botId && (key === undefined || question.ask.key === key)) {
        this.kept.delete(id)
        question.waiter?.('no')
      }
    }
    for (const session of this.sessions.keys()) {
      if (session.startsWith(key === undefined ? `${botId}\0` : `${botId}\0${key}\0`)) {
        this.sessions.delete(session)
      }
    }
  }

  /** The agent's session with a service ended, and with it every wider yes in it. */
  endSession(botId: string, key: string, session: string): void {
    for (const kept of this.sessions.keys()) {
      if (kept.startsWith(`${botId}\0${key}\0${session}\0`)) {
        this.sessions.delete(kept)
      }
    }
  }

  private sweep(): void {
    const now = this.now()
    for (const [id, { view, answered, waiter }] of this.kept) {
      if (!waiter && (answered ? now - answered.at > YES_MS : now - view.at > OPEN_MS)) {
        this.kept.delete(id)
      }
    }
    for (const [key, until] of this.sessions) {
      if (until < now) {
        this.sessions.delete(key)
      }
    }
  }
}

const sessionKey = (ask: ServiceAsk): string =>
  [ask.botId, ask.key, ask.session, ask.tool].join('\0')
