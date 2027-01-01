import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { searchKeywords } from '../search/settings-search-keywords'

export function getCoordinatorApprovalsTitle(t: Translate = translate): string {
  return t('team.more.approve.title', 'A chat may say yes for its workers')
}

/** With `host`, names the machine whose workers it applies to; search has no host, so it leaves that out. */
export function getCoordinatorApprovalsDescription(
  t: Translate = translate,
  host?: string
): string {
  return host === undefined
    ? t(
        'team.more.approve.text',
        'When a worker asks for permission, the chat that started it can give it, with a reason. You still can too, and the first answer counts.'
      )
    : t(
        'team.more.approve.textOn',
        'When a worker on {{host}} asks for permission, the chat that started it can give it, with a reason. You still can too, and the first answer counts.',
        { host }
      )
}

export function getCoordinatorApprovalsSearchKeywords(): string[] {
  return searchKeywords([
    // Its name before it stood on Team.
    [
      'auto.components.settings.OrchestrationPane.coordinatorApprovalsTitle',
      'Let coordinators approve worker permissions'
    ],
    ['auto.components.settings.orchestration.search.21c28ccdf7', 'coordinator'],
    ['auto.components.settings.OrchestrationPane.coordinatorApprovalsKeywordApprove', 'approve'],
    [
      'auto.components.settings.OrchestrationPane.coordinatorApprovalsKeywordPermission',
      'permission'
    ]
  ])
}
