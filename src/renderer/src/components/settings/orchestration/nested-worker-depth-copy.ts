import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { searchKeywords } from '../search/settings-search-keywords'

export function getNestedWorkerDepthTitle(t: Translate = translate): string {
  return t('team.more.depth.title', 'Workers that start workers')
}

export function getNestedWorkerDepthDescription(t: Translate = translate): string {
  return t(
    'team.more.depth.text',
    'How many levels deep. At 1, only the chat itself can start workers.'
  )
}

export function getNestedWorkerDepthSearchKeywords(): string[] {
  return searchKeywords([
    // Its name before it stood on Team.
    ['auto.components.settings.OrchestrationPane.nestedWorkerDepthTitle', 'Worker nesting limit'],
    ['auto.components.settings.agents.search.96ba2373b6', 'agent'],
    ['auto.components.settings.general.search.ec5049e510', 'nested'],
    ['auto.components.settings.orchestration.search.741dfc03fa', 'worker'],
    ['auto.components.settings.orchestration.search.eee028ae14', 'dispatch'],
    ['auto.components.settings.orchestration.search.f5d39af41e', 'child agents']
  ])
}
