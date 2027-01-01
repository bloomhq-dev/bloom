// What this computer's new chats and workers start on, and the ways to change it.
import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import { useCareDial } from '@/components/care-dial/use-care-dial'
import { useTranslate } from '@/i18n/use-translate'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { AgentChoicePatch } from '#shared/agent-launch/choices/agent-launch-choices'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { careChoiceHolds, isCareAgent, type CareStep } from '#shared/care-dial/care-dial'
import { structuredLaunchSeedOptions } from '#shared/native-chat/input/session-options/native-chat-session-option-defaults'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { TeamRoles } from '#shared/team/team-roles'
import type { TeamStart } from './team-start'

const HERE = { kind: 'local' } as const
const NO_ROLES: TeamRoles = {}

/** The whole choice in place of the one before: an option it does not name goes. */
export function launchChoicePatch(
  before: { options?: Readonly<Record<string, string>> } | undefined,
  { model, effort }: TeamStart
): AgentChoicePatch {
  return {
    model: model ?? null,
    options: {
      ...Object.fromEntries(Object.keys(before?.options ?? {}).map((key) => [key, null])),
      effort: effort ?? null
    }
  }
}

/** What a new chat with `agent` starts on here, as the chat itself works it out. */
export function startHere(settings: GlobalSettings | null, agent: string): TeamStart {
  const { model, effort } = structuredLaunchSeedOptions(settings, agent, 'chat') ?? {}
  return { agent, ...(model ? { model } : {}), ...(effort ? { effort } : {}) }
}

export function useTeamSettings(defaultAgent: string | undefined): {
  /** Null until the agents of this computer are known. */
  start: TeamStart | null
  /** The dial's step those chats are on; null for an own choice, or an agent without steps. */
  step: CareStep | null
  roles: TeamRoles
  setStart: (next: TeamStart, step: CareStep | null) => Promise<boolean>
  setRoles: (roles: TeamRoles) => Promise<boolean>
} {
  const t = useTranslate()
  const settings = useAppStoreKey('settings')
  const agent = defaultAgent
  const start = useMemo(
    () => (agent === undefined ? null : startHere(settings, agent)),
    [settings, agent]
  )
  const dial = useCareDial(
    isCareAgent(agent) ? { kind: 'agent', agent } : null,
    null,
    JSON.stringify(start)
  )
  const step =
    start && careChoiceHolds(dial?.choice, start.agent, start) ? (dial?.choice?.step ?? null) : null
  const failed = t('team.saveFailed', 'This could not be saved. Try again.')
  const setStart = useCallback(
    async (next: TeamStart, nextStep: CareStep | null): Promise<boolean> => {
      const { agent: chosen } = next
      if (!isTuiAgent(chosen)) {
        return false
      }
      try {
        const before = useAppStore.getState().settings
        if (isCareAgent(chosen)) {
          // First the step: a chat looks it up as soon as it starts on the model.
          await callRuntimeRpc(HERE, 'careDial.set', {
            of: { kind: 'agent', agent: chosen },
            agent: chosen,
            step: nextStep
          })
        }
        await callRuntimeRpc(HERE, 'settings.mutateAgentLaunch', {
          type: 'launch-choices',
          agent: chosen,
          patch: launchChoicePatch(before?.agentLaunchChoices?.[chosen], next)
        })
        if (before?.defaultTuiAgent !== chosen && chosen !== agent) {
          await callRuntimeRpc(HERE, 'settings.mutateAgentLaunch', {
            type: 'default',
            agent: chosen
          })
        }
        await useAppStore.getState().fetchSettings({ deferOwnerWorktreeVisibilityDefaults: true })
        return true
      } catch (error) {
        console.warn('[team] could not keep what new chats start on', error)
        toast.error(failed)
        return false
      }
    },
    [agent, failed]
  )
  const setRoles = useCallback(
    async (roles: TeamRoles): Promise<boolean> => {
      try {
        await useAppStore.getState().updateSettingsOrThrow({ teamRoles: roles })
        return true
      } catch (error) {
        console.warn('[team] could not keep who does what', error)
        toast.error(failed)
        return false
      }
    },
    [failed]
  )
  return { start, step, roles: settings?.teamRoles ?? NO_ROLES, setStart, setRoles }
}
