// How much context an agent works with before it summarizes: which sizes a model can have, what it
// has when nobody chose, and how Claude and Codex are told at their start.
import { baseModelId, hasWindowSuffix } from '../agent-session/options/model-catalog/model-id-label'

export const CONTEXT_SIZES = [200_000, 400_000, 1_000_000] as const

/** What the person chose per model, where it is not what that model has by itself. */
export type ContextChoices = Readonly<Record<string, number>>

/** What the person chose in one chat; null there is the size the agent gives the model itself. */
export type ChatContext = Readonly<Record<string, number | null>>

type ContextSettings =
  | { teamRoles?: { context?: ContextChoices }; chatContext?: ChatContext }
  | null
  | undefined

/** Anthropic recommends `auto`, "400K" on these models: code.claude.com/docs/en/model-config. */
const CLAUDE_RECOMMENDED = 400_000
/** Said outright for a model picked by hand with `[1m]`: some sign-ins get 400k for that one too. */
const CLAUDE_BY_HAND = 1_000_000
/** Every Claude start gets these, so a chat that switches models keeps each model's own size. */
const CLAUDE_MODELS = [
  'claude-opus-5-6',
  'claude-sonnet-5-6',
  'claude-haiku-5-5',
  'claude-fable-5-2',
  'claude-opus-5-5',
  'claude-sonnet-5-5'
]

/** What Codex gives each model by itself; OpenAI recommends no size, so nothing is sent unless chosen. */
const CODEX_WINDOWS: Readonly<Record<string, number>> = {
  'gpt-6.3-astra': 272_000,
  'gpt-6.2-sol': 500_000,
  'gpt-6.2-astra': 272_000,
  'gpt-6.1-sol': 500_000,
  'gpt-6.1-terra': 500_000,
  'gpt-6-luna': 272_000
}

/** Claude models with a 1M window of their own: Fable, Haiku 5.5, Sonnet 5 and Opus 4.7, and later. */
function isLargeClaudeModel(model: string): boolean {
  const [, family, major, minor] = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?$/.exec(model) ?? []
  const version = Number(major) * 100 + Number(minor ?? 0)
  return (
    family === 'fable' ||
    (family === 'haiku' && version >= 505) ||
    (family === 'sonnet' && version >= 500) ||
    (family === 'opus' && version >= 407)
  )
}

/** `null` is the size the agent gives the model itself; no sizes means there is nothing to choose. */
export function contextSizesOf(
  agent: string,
  model: string
): { sizes: readonly number[]; start: number | null } {
  const id = baseModelId(model)
  if (agent === 'claude' && isLargeClaudeModel(id)) {
    return { sizes: CONTEXT_SIZES, start: CLAUDE_RECOMMENDED }
  }
  const window = agent === 'codex' && Object.hasOwn(CODEX_WINDOWS, id) ? CODEX_WINDOWS[id]! : 0
  return { sizes: CONTEXT_SIZES.filter((size) => size < window), start: null }
}

/** The size `model` works with; null when the agent decides. */
export function contextSizeOf(
  choices: ContextChoices | undefined,
  agent: string,
  model: string
): number | null {
  const { sizes, start } = contextSizesOf(agent, model)
  const id = baseModelId(model)
  const chosen = choices && Object.hasOwn(choices, id) ? choices[id] : undefined
  return chosen !== undefined && sizes.includes(chosen) ? chosen : start
}

/** `opus` stands for the newest of them. */
const contextModelId = (agent: string, model: string): string => {
  const id = baseModelId(model)
  return (agent === 'claude' && CLAUDE_MODELS.find((each) => claudeFamily(each) === id)) || id
}

/** The sizes of the Team page, and over them those chosen in one chat. */
export type ContextsOfChat = { team: ContextChoices; chat: ChatContext }

/** What a menu can offer for `model`, or null where it has one size only. `null` in `sizes` is the
 *  agent's own, and `window` how much that is. */
export function contextChoice(
  { team, chat }: ContextsOfChat,
  agent: string,
  model: string
): {
  model: string
  sizes: readonly (number | null)[]
  size: number | null
  window: number | null
  /** Its maker names this size as the one to use. */
  recommended: number | null
  isOwn: boolean
} | null {
  const id = contextModelId(agent, model)
  const { sizes, start } = contextSizesOf(agent, id)
  if (sizes.length === 0) {
    return null
  }
  const settings = { teamRoles: { context: team }, chatContext: chat }
  return {
    model: id,
    sizes: start === null ? [...sizes, null] : sizes,
    size: chatContextSize(settings, agent, hasWindowSuffix(model) ? `${id}[1m]` : id),
    window: start === null ? (CODEX_WINDOWS[id] ?? null) : null,
    recommended: start,
    isOwn: Object.hasOwn(chat, id)
  }
}

/** The size of `model` in one chat: its own choice, then a `[1m]` picked by hand, then the Team page. */
export function chatContextSize(
  settings: ContextSettings,
  agent: string,
  model: string
): number | null {
  const { sizes, start } = contextSizesOf(agent, model)
  const id = baseModelId(model)
  const own = settings?.chatContext
  const chosen = own && Object.hasOwn(own, id) ? own[id] : undefined
  if (chosen !== undefined && (chosen === null ? start === null : sizes.includes(chosen))) {
    return chosen
  }
  return agent === 'claude' && hasWindowSuffix(model) && isLargeClaudeModel(id)
    ? CLAUDE_BY_HAND
    : contextSizeOf(settings?.teamRoles?.context, agent, model)
}

/** Keeps only what differs from the model's start, so two computers that do the same look the same. */
export function withContextSize(
  choices: ContextChoices | undefined,
  agent: string,
  model: string,
  size: number | null
): ContextChoices | undefined {
  const id = baseModelId(model)
  const { [id]: _before, ...others } = choices ?? {}
  const next =
    size === null || size === contextSizesOf(agent, model).start
      ? others
      : { ...others, [id]: size }
  return Object.keys(next).length > 0 ? next : undefined
}

const claudeFamily = (model: string): string =>
  baseModelId(model)
    .replace(/^claude-/, '')
    .split('-')[0]!

/** Claude's own per-model setting, for this start only. A 1M model picked by hand (`[1m]`) gets its 1M. */
export function claudeContextSettings(
  settings: ContextSettings,
  picked: string | undefined
): { modelSettings: Record<string, { autoCompactWindow: number }> } {
  const byHand = picked !== undefined && hasWindowSuffix(picked) ? claudeFamily(picked) : null
  const models = new Set([
    ...CLAUDE_MODELS,
    ...Object.keys(settings?.teamRoles?.context ?? {}),
    ...Object.keys(settings?.chatContext ?? {}),
    ...(picked ? [baseModelId(picked)] : [])
  ])
  return {
    modelSettings: Object.fromEntries(
      [...models].flatMap((model) => {
        const size = chatContextSize(
          settings,
          'claude',
          claudeFamily(model) === byHand ? `${model}[1m]` : model
        )
        return size === null ? [] : [[model, { autoCompactWindow: size }]]
      })
    )
  }
}

/** Codex's own setting for the window, only when the person chose one for this model. */
export const codexContextWindow = (
  settings: ContextSettings,
  model: string | undefined
): number | null => (model === undefined ? null : chatContextSize(settings, 'codex', model))

/** A Claude terminal takes one size for all its models: that of the model it starts on. */
export function claudeTerminalContextSize(
  settings: ContextSettings,
  model: string | undefined
): number | null {
  // An alias (`opus`), or the account's own default, stands for the newest of them.
  const id = model === undefined ? 'opus' : baseModelId(model)
  const known = CLAUDE_MODELS.find((each) => claudeFamily(each) === id) ?? id
  if (model !== undefined && hasWindowSuffix(model)) {
    return isLargeClaudeModel(known) ? CLAUDE_BY_HAND : null
  }
  return contextSizeOf(settings?.teamRoles?.context, 'claude', known)
}
