import { expect, it } from 'vitest'
import { buildCapabilitySettingsSections } from './settings-navigation-capability-sections'
import { getSettingsPageDefinition } from './settings-pages'
import { buildSettingsSearchResults, rankSettingsSearchResults } from './settings-search-results'
import type { SettingsNavigationBuildOptions } from './settings-navigation-build-options'

it('finds the page Accounts by the name it had before', () => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these sections read only flags, and absent means off
  const sections = buildCapabilitySettingsSections({} as SettingsNavigationBuildOptions)
  const accounts = sections.find(({ id }) => id === 'accounts')
  expect(accounts?.title).toBe('Accounts')
  expect(getSettingsPageDefinition('accounts')?.titleDefault).toBe('Accounts')
  const [best] = rankSettingsSearchResults(
    'AI Provider Accounts',
    buildSettingsSearchResults(sections, () => undefined)
  )
  expect(best).toMatchObject({ isPane: true, section: { id: 'accounts' } })
})
