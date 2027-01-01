import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { searchKeywords } from '../search/settings-search-keywords'

export function getWorkerAutoReleaseTitle(t: Translate = translate): string {
  return t('team.more.close.title', 'Close workers when they are done')
}

export function getWorkerAutoReleaseDescription(t: Translate = translate): string {
  return t(
    'team.more.close.text',
    'Two minutes after the work is done, unless you chose Keep open. New work starts the two minutes again.'
  )
}

export function getWorkerAutoReleaseSearchKeywords(): string[] {
  return searchKeywords([
    // Its name before it stood on Team.
    [
      'auto.components.settings.OrchestrationPane.workerAutoReleaseTitle',
      'Auto-close finished workers'
    ],
    ['auto.components.settings.orchestration.search.741dfc03fa', 'worker'],
    ['auto.components.settings.OrchestrationPane.workerAutoReleaseKeywordClose', 'close'],
    ['auto.components.settings.OrchestrationPane.workerAutoReleaseKeywordRelease', 'release']
  ])
}
