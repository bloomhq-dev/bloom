import type { ContextsOfChat } from '../../team/context-sizes'
import type { ProviderSwitch } from '../../inference-providers/provider-accounts'

export type ChatContextAnswer = ContextsOfChat & {
  /** Its agent runs now, so a size chosen since counts from its next start. */
  running: boolean
  /** What the running agent was told; null when it does not run or nobody here knows. */
  started: ContextsOfChat | null
  /** Parts of this chat that OpenCode's own settings send to another provider. */
  elsewhere?: ProviderSwitch[]
}

export type ChatContextRpcResults = {
  'chatContext.get': ChatContextAnswer
  'chatContext.set': ChatContextAnswer
}
