import type { ContextsOfChat } from '../../team/context-sizes'

export type ChatContextAnswer = ContextsOfChat & {
  /** Its agent runs now, so a size chosen since counts from its next start. */
  running: boolean
  /** What the running agent was told; null when it does not run or nobody here knows. */
  started: ContextsOfChat | null
}

export type ChatContextRpcResults = {
  'chatContext.get': ChatContextAnswer
  'chatContext.set': ChatContextAnswer
}
