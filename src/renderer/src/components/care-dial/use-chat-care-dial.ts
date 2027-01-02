import { useMemo } from 'react'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { useOwnSetups, type OwnSetupsControl } from './own-setups'
import { useCareDial, type CareDialControl } from './use-care-dial'
import { useChatContext, type ChatContextControl } from './use-chat-context'

export type ChatCareControl = CareDialControl & {
  /** Null on a host that keeps no size per chat. */
  context: ChatContextControl | null
  own: OwnSetupsControl
}

/** The dial of the chat a message box writes to; null for a terminal and on an older host. */
export function useChatCareDial(
  chat: { sessionId?: string; runtimeEnvironmentId?: string | null } | null | undefined,
  snapshot: readonly SessionOptionDescriptor[]
): ChatCareControl | null {
  const sessionId = chat?.sessionId
  const environmentId = chat?.runtimeEnvironmentId ?? null
  const setup = snapshot
    .filter(({ id }) => id === 'model' || id === 'effort')
    .map(({ kind }) => String(kind.currentValue))
    .join(' ')
  const dial = useCareDial(
    sessionId === undefined ? null : { kind: 'chat', sessionId },
    environmentId,
    setup
  )
  const context = useChatContext(sessionId, environmentId)
  const own = useOwnSetups(environmentId)
  const choice = dial?.choice
  const choose = dial?.choose
  return useMemo(
    () => (choose && choice !== undefined ? { choice, choose, context, own } : null),
    [choice, choose, context, own]
  )
}
