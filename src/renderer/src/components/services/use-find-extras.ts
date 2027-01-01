// The skills on the computers of the bots and the plugins Bloom knows, read from disk only.
import { useEffect, useMemo, useState } from 'react'
import {
  buildPluginListEntries,
  type PluginListEntry
} from '@/components/plugins/list/plugin-list-entries'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useTranslate } from '@/i18n/use-translate'
import { botHostTarget } from '@/lib/bot-hosts'
import { discoverSkillsForRuntimeTarget } from '@/runtime/skills/configuration/runtime-skills-client'
import type { Bot } from '#shared/bot-types'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { isNativeChatSkillForAgent } from '#shared/native-chat/input/commands/native-chat-skill-visibility'
import type { DiscoveredSkill, SkillDiscoveryResult } from '#shared/skills/discovery/skills'

export type FoundSkill = {
  name: string
  description: string | null
  /** Where it was found first; the same name elsewhere joins it. */
  source: Pick<DiscoveredSkill, 'sourceKind' | 'pluginName' | 'directoryPath'>
  hostId: ExecutionHostId
  /** The bots whose agent reads it. */
  bots: string[]
}

type Scan = readonly [ExecutionHostId, SkillDiscoveryResult]
type Plugins = Parameters<typeof buildPluginListEntries>

function skillsOf(scans: readonly Scan[], bots: readonly Bot[]): FoundSkill[] {
  const found = new Map<string, FoundSkill>()
  for (const [hostId, result] of scans) {
    for (const skill of result.skills) {
      // A project's own skills belong to that project.
      if (skill.sourceKind === 'repo') {
        continue
      }
      const entry = found.get(skill.name) ?? {
        name: skill.name,
        description: skill.description,
        source: skill,
        hostId,
        bots: []
      }
      for (const bot of bots) {
        if (
          bot.hostId === hostId &&
          !entry.bots.includes(bot.name) &&
          isNativeChatSkillForAgent(bot.agent, skill, result)
        ) {
          entry.bots.push(bot.name)
        }
      }
      found.set(skill.name, entry)
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function useFindExtras(bots: readonly Bot[]): {
  skills: readonly FoundSkill[]
  plugins: readonly PluginListEntry[]
} {
  const t = useTranslate()
  const [scans, setScans] = useState<readonly Scan[]>([])
  const [plugins, setPlugins] = useState<readonly [Plugins[0], Plugins[1]]>([[], []])
  const hosts = [...new Set(bots.map(({ hostId }) => hostId))].join('\n')
  useEffect(() => {
    let live = true
    setScans([])
    for (const hostId of new Set(bots.map((bot) => bot.hostId))) {
      discoverSkillsForRuntimeTarget(botHostTarget(hostId)).then(
        (result) => live && setScans((all) => [...all, [hostId, result]]),
        // A computer that is off: its skills are not listed.
        () => undefined
      )
    }
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only another computer needs another scan.
  }, [hosts])
  useEffect(() => {
    let live = true
    if (!isWebClientLocation()) {
      Promise.all([
        window.api.plugins.list(),
        window.api.plugins.listMarketplacePlugins({ cachedOnly: true }).catch(() => [])
      ]).then(
        (read) => live && setPlugins(read),
        () => undefined
      )
    }
    return () => {
      live = false
    }
  }, [])
  const skills = useMemo(() => skillsOf(scans, bots), [scans, bots])
  const listed = useMemo(() => {
    const { installed, available } = buildPluginListEntries(plugins[0], plugins[1], {}, t)
    return [
      ...installed.filter(({ installed: here }) => here?.status !== 'invalid'),
      ...available
    ].filter(
      ({ installed: here, listing }) => !(here?.blockedByKillList ?? listing?.blockedByKillList)
    )
  }, [plugins, t])
  return { skills, plugins: listed }
}
