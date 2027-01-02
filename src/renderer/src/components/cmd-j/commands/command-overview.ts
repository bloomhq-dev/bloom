import type { Translate } from '@/i18n/use-translate'
import { botIdFromSettingsSectionId } from '@/components/settings/bots/bot-settings-section-ids'
import type { CmdJActionResult, CmdJSettingsResult } from '../palette-results'
import type { CmdJQuickActionContext } from '../quick-action-context'
import { BLOOM_COMMAND_GROUPS, type BloomCommandGroup } from './bloom-command-spec'
import { frontPlaces } from './bloom-quick-actions'

type CommandOverviewGroup = {
  id: string
  label: string
  items: readonly (CmdJActionResult | CmdJSettingsResult)[]
}

/** Settings pages that stand under Go to or Computers already. */
const PAGES_SHOWN_AS_COMMANDS = new Set([
  'stats',
  'accounts',
  'inference-providers',
  'shortcuts',
  'servers',
  'ssh',
  'cloud-machines'
])

function hereLabel(ctx: CmdJQuickActionContext, t: Translate): string {
  const places = frontPlaces(ctx)
  if (places.has('chat')) {
    return t('commandK.group.chat', 'This chat')
  }
  if (places.has('terminal')) {
    return t('commandK.group.terminal', 'This terminal')
  }
  if (places.has('editor')) {
    return t('commandK.group.file', 'This file')
  }
  if (places.has('browser')) {
    return t('commandK.group.browserPage', 'This page')
  }
  return t('commandK.group.here', 'Here')
}

function label(group: BloomCommandGroup, ctx: CmdJQuickActionContext, t: Translate): string {
  switch (group) {
    case 'here':
      return hereLabel(ctx, t)
    case 'go':
      return t('commandK.group.go', 'Go to')
    case 'new':
      return t('commandK.group.new', 'New')
    case 'look':
      return t('commandK.group.look', 'Look and layout')
    case 'computers':
      return t('commandK.group.computers', 'Computers')
    case 'app':
      return t('commandK.group.app', 'Bloom')
  }
}

/** What the empty window lists to scroll through: every command that is possible now, then the settings pages (one bot's or one project's own page is found by typing). */
export function buildCommandOverview(
  actions: readonly CmdJActionResult[],
  settings: readonly CmdJSettingsResult[],
  ctx: CmdJQuickActionContext,
  t: Translate
): CommandOverviewGroup[] {
  const groups: CommandOverviewGroup[] = BLOOM_COMMAND_GROUPS.map((group) => ({
    id: group,
    label: label(group, ctx, t),
    items: actions.filter((action) => (action.group ?? 'app') === group && !action.disabled)
  }))
  const pages = settings.filter(
    (page) =>
      !page.targetSectionId &&
      !page.sectionId.startsWith('repo-') &&
      botIdFromSettingsSectionId(page.sectionId) === null &&
      !PAGES_SHOWN_AS_COMMANDS.has(page.sectionId)
  )
  // Settings stand before the app's own few commands, which close the list.
  groups.splice(-1, 0, {
    id: 'settings',
    label: t('commandK.group.settings', 'Settings'),
    items: pages
  })
  return groups.filter((group) => group.items.length > 0)
}
