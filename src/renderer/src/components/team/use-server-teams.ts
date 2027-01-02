// The same choices on the paired servers that have bots: read while the page is open, written only
// when the person changes something.
import { useCallback, useEffect, useState } from 'react'
import { readAgentPickerLaunchSupport } from '@/components/agent/picker-catalog/agent-launch-picker-host-reads'
import { readHostSettings } from '@/components/settings/host-scope/host-settings-read'
import {
  hostSupportsLaunchChoices,
  mutateHostAgentLaunchSettings,
  readHostAgentLaunchSettings
} from '@/runtime/agent-launch-settings/agent-launch-settings-transport'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { Bot } from '#shared/bot-types'
import { isCareAgent, type CareStep } from '#shared/care-dial/care-dial'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { isRefusedByHost } from '#shared/older-versions/hosts-before'
import { hostAcceptsSettingWrite, readHostOwnedSetting } from '#shared/settings/host-owned-settings'
import type { TeamRoles } from '#shared/team/team-roles'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { isSameRoles, isSameStart, type TeamStart } from './team-start'
import { launchChoicePatch } from './use-team-settings'

export type TeamServer = { environmentId: string; label: string; bots: readonly Bot[] }

export type ServerTeam = {
  defaultAgent: string | null
  /** What new chats start on there, for each agent its bots run. */
  starts: Readonly<Record<string, TeamStart>>
  /** Null where its version has no such choices. */
  roles: TeamRoles | null
  /** Whether its version keeps how much context a model works with. */
  takesContext: boolean
  /** Whether its version lets another computer set what new chats start on. */
  takesStart: boolean
}

export type ServerTeams = Readonly<Record<string, ServerTeam>>

export async function readServerTeam(
  environmentId: string,
  homes: readonly (readonly [agent: string, home: string])[]
): Promise<ServerTeam> {
  const target = { kind: 'environment', environmentId } as const
  const [{ settings }, takesStart, ...starts] = await Promise.all([
    readHostSettings(environmentId).result,
    hostSupportsLaunchChoices({ environmentId }).catch(() => false),
    ...homes.map(async ([agent, home]): Promise<readonly [string, TeamStart] | null> => {
      const support = isTuiAgent(agent)
        ? await readAgentPickerLaunchSupport(target, home, agent).catch(() => undefined)
        : undefined
      const effort = support?.options?.effort
      return support
        ? [
            agent,
            {
              agent,
              ...(support.model ? { model: support.model } : {}),
              ...(typeof effort === 'string' ? { effort } : {})
            }
          ]
        : null
    })
  ])
  return {
    defaultAgent: settings.defaultTuiAgent ?? null,
    starts: Object.fromEntries(starts.filter((each) => each !== null)),
    roles: hostAcceptsSettingWrite(settings, 'teamRoles')
      ? (readHostOwnedSetting(settings, 'teamRoles') ?? {})
      : null,
    takesContext: hostAcceptsSettingWrite(settings, 'teamRoles.context'),
    takesStart
  }
}

/** Which of its agents to ask for, each in the home of one bot that runs it. */
function homesByAgent(bots: readonly Bot[]): [string, string][] {
  const homes = new Map<string, string>()
  for (const bot of bots) {
    if (!homes.has(bot.agent)) {
      homes.set(bot.agent, `id:${folderWorkspaceKey(bot.folderWorkspaceId)}`)
    }
  }
  return [...homes]
}

/** Follows the page's own choices: the same start for the agent above, and the same roles. */
export const serverFollows = (
  team: ServerTeam,
  start: TeamStart | null,
  roles: TeamRoles
): { start: boolean; roles: boolean } => ({
  start: start !== null && isSameStart(team.starts[start.agent] ?? null, start),
  // What its version cannot keep is no choice of its own.
  roles:
    team.roles !== null &&
    isSameRoles(team.roles, team.takesContext ? roles : { ...roles, context: undefined })
})

async function writeServerStart(
  environmentId: string,
  start: TeamStart,
  step: CareStep | null
): Promise<void> {
  const { agent } = start
  if (!isTuiAgent(agent)) {
    return
  }
  const owner = { environmentId }
  if (isCareAgent(agent)) {
    await callRuntimeRpc({ kind: 'environment', environmentId }, 'careDial.set', {
      of: { kind: 'agent', agent },
      agent,
      step
    }).catch((error: unknown) => {
      // A server without the dial still takes the model the step stands for.
      if (!isRefusedByHost(error)) {
        throw error
      }
    })
  }
  const before = (await readHostAgentLaunchSettings(owner))?.agentChoices?.defaults[agent]
  await mutateHostAgentLaunchSettings(owner, {
    type: 'launch-choices',
    agent,
    patch: launchChoicePatch(before, start)
  })
}

export function useServerTeams(servers: readonly TeamServer[]): {
  teams: ServerTeams
  writeStart: (environmentId: string, start: TeamStart, step: CareStep | null) => Promise<void>
  writeRoles: (environmentId: string, roles: TeamRoles) => Promise<void>
} {
  const [teams, setTeams] = useState<ServerTeams>({})
  const [round, setRound] = useState(0)
  const asked = JSON.stringify(
    servers.map(({ environmentId, bots }) => [environmentId, homesByAgent(bots)])
  )
  useEffect(() => {
    let current = true
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: `asked` is this list, written just above.
    for (const [id, homes] of JSON.parse(asked) as [string, [string, string][]][]) {
      readServerTeam(id, homes)
        .then((team) => {
          if (current) {
            setTeams((known) => ({ ...known, [id]: team }))
          }
        })
        .catch((error: unknown) => console.warn('[team] could not read a server', error))
    }
    return () => {
      current = false
    }
  }, [asked, round])
  const again = useCallback(() => setRound((count) => count + 1), [])
  const writeStart = useCallback(
    (environmentId: string, start: TeamStart, step: CareStep | null) =>
      writeServerStart(environmentId, start, step).finally(again),
    [again]
  )
  const writeRoles = useCallback(
    async (environmentId: string, roles: TeamRoles) => {
      const target = { kind: 'environment', environmentId } as const
      await callRuntimeRpc(target, 'settings.update', { teamRoles: roles }).finally(again)
    },
    [again]
  )
  return { teams, writeStart, writeRoles }
}
