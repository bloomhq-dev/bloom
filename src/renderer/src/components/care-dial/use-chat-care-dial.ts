import { useMemo } from 'react'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { useCareDial, type CareDialControl } from './use-care-dial'

/** The dial of the chat a message box writes to; null for a terminal and on an older host. */
export function useChatCareDial(
  chat: { sessionId?: string; runtimeEnvironmentId?: string | null } | null | undefined,
  snapshot: readonly SessionOptionDescriptor[]
): (CareDialControl & { here: boolean }) | null {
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
  const choice = dial?.choice
  const choose = dial?.choose
  return useMemo(
    () =>
      choose && choice !== undefined ? { choice, choose, here: environmentId === null } : null,
    [choice, choose, environmentId]
  )
}
