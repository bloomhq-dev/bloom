import { describe, expect, it, vi } from 'vitest'
import { translate } from '@/i18n/i18n'
import { buildSettingsNavigationMetadata } from '@/components/settings/navigation/build-settings-navigation-metadata'
import {
  buildCmdJActionResults,
  buildCmdJSettingsResults,
  rankCmdJMiddleResults
} from '../palette-results'
import { getCmdJQuickActions } from '../quick-actions'
import { placeCmdJActions } from './bloom-quick-actions'

// Settings reads what this computer can do from the window.
vi.stubGlobal('window', {})

const settingsResults = buildCmdJSettingsResults(
  buildSettingsNavigationMetadata(
    { repos: [], isMac: true, isWindows: false, isWebClient: false, mcpServersAvailable: true },
    translate
  ),
  translate
)
const actionResults = buildCmdJActionResults(placeCmdJActions(getCmdJQuickActions()))

function first(query: string): string | undefined {
  return rankCmdJMiddleResults({ query, settingsResults, actionResults })[0]?.id
}

describe('the plain words people type in Command K', () => {
  it.each([
    ['usage', 'bloom:go.stats'],
    ['costs', 'bloom:go.stats'],
    ['limits', 'bloom:go.stats'],
    ['dark', 'bloom:look.dark'],
    ['light', 'bloom:look.light'],
    ['new bot', 'bloom:new.bot'],
    ['new chat', 'bloom:new.chat'],
    ['split', 'bloom:here.splitRight'],
    ['terminal', 'new-terminal-tab'],
    ['browser', 'new-browser-tab'],
    ['accounts', 'bloom:go.accounts'],
    ['provider', 'bloom:go.providers'],
    ['model', 'bloom:here.chooseModel'],
    ['mine', 'bloom:here.findMine'],
    ['team', 'bloom:go.team'],
    ['zoom', 'bloom:look.zoomIn'],
    ['update', 'bloom:app.update'],
    ['shortcuts', 'bloom:go.shortcuts'],
    ['servers', 'bloom:computers.servers']
  ])('%s comes first as %s', (query, id) => {
    expect(first(query)).toBe(id)
  })

  it.each([
    ['usgae', 'bloom:go.stats'],
    ['acounts', 'bloom:go.accounts'],
    ['shorcuts', 'bloom:go.shortcuts'],
    ['nb', 'bloom:new.bot'],
    ['sr', 'bloom:here.splitRight'],
    ['statistics', 'bloom:go.stats'],
    ['spend', 'bloom:go.stats']
  ])('a small mistake, first letters or another word: %s finds %s', (query, id) => {
    expect(first(query)).toBe(id)
  })
})
