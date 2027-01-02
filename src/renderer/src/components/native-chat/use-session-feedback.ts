import { useMemo } from 'react'
import type { useNativeChatStructuredSessionController } from './use-native-chat-structured-session-controller'
import { useBotLinkPrompt } from '@/lib/agent-session/open/bot-link-item-target'
import type { useStructuredNativeChatSubmitReveal as useSubmitReveal } from './pane/actions/use-structured-native-chat-submit-reveal'
import { readApprovalToolInput } from '#shared/native-chat/input/approval-tool-input'
import type { NativeChatStructuredViewProps } from './native-chat-view-types'
import { structuredAgentSessionDraftScopeKey } from '@/store/native-chat/drafts/native-chat-draft-scope'
import { useNativeChatComposerImeHold } from '@/store/native-chat/mounted-composers/native-chat-composer-ime-hold'
import type { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { structuredAgentSessionReadFailureNotice } from '@/components/native-chat/messages/notices/structured-agent-session-read-failure-notice'
import { useStructuredAgentSessionDeliveryNotices } from '@/components/native-chat/session/structured/delivery/use-structured-agent-session-delivery-notices'
import { dispatchWasWithdrawn } from '../../../../shared/agent-session/requests/structured-agent-session-dispatch-rejection'
import type { useNativeChatHostOutage } from '@/components/native-chat/host-access/use-native-chat-host-outage'
import { useStructuredAgentSessionStartFailureFacts } from '@/components/native-chat/messages/notices/use-structured-agent-session-start-failure-facts'
import { pendingPromptsAllUnanswerableHere } from '../../../../shared/agent-session/requests/prompts/agent-session-approval-subject'
type Session = ReturnType<typeof useNativeChatStructuredSessionController>
export function useSessionDelivery(
  controller: Session['controller'],
  submits: ReturnType<typeof useSubmitReveal>,
  activeAgent: Session['activeAgent'],
  agentLabel: string,
  executionHostId: ReturnType<typeof getRuntimeTargetHostId>,
  hostOutage: ReturnType<typeof useNativeChatHostOutage>
) {
  const needsFailureFacts =
    submits.queuedMessages.cards.some((card) => card.state === 'returned') ||
    controller.submissions.some(
      (submission) => submission.dispatchState === 'rejected' && !dispatchWasWithdrawn(submission)
    )
  const startFailures = useStructuredAgentSessionStartFailureFacts(
    controller.journalItems,
    needsFailureFacts || activeAgent === 'claude' || activeAgent === 'antigravity',
    controller.submissions
  )
  const deliveryNotices = useStructuredAgentSessionDeliveryNotices({
    ...controller,
    startFailures,
    agentName: agentLabel,
    executionHostId
  })
  // A lost contact is the host notice's to say; the read adds only a refusal the host sent.
  const readFailure =
    controller.status === 'error' && !(hostOutage && !controller.readRefusal)
      ? structuredAgentSessionReadFailureNotice(controller.readRefusal)
      : null
  return { startFailures, deliveryNotices, readFailure }
}
export function useSessionPrompt(
  controller: Session['controller'],
  sessionId: NativeChatStructuredViewProps['sessionId'],
  readFailure: ReturnType<typeof useSessionDelivery>['readFailure']
) {
  const prompt = useBotLinkPrompt(sessionId, controller.prompts)
  // Unknown prompts leave the composer usable; a send starts a turn whose cancel can resolve them.
  const promptsUnanswerable = pendingPromptsAllUnanswerableHere(controller.prompts)
  const approvalCardText = useMemo(() => {
    if (prompt?.body.kind !== 'approval') {
      return null
    }
    const { title } = prompt.body
    const detail = prompt.body.detail ?? ''
    return `${title}\n${readApprovalToolInput(detail)?.text ?? detail}`
  }, [prompt])
  const answerable = prompt !== null && !promptsUnanswerable
  const draftScopeKey = structuredAgentSessionDraftScopeKey(sessionId)
  const imeHoldsComposer = useNativeChatComposerImeHold(draftScopeKey, answerable)
  const composerShown = (!answerable || imeHoldsComposer) && readFailure?.final !== true
  return {
    prompt,
    promptsUnanswerable,
    approvalCardText,
    answerable,
    draftScopeKey,
    imeHoldsComposer,
    composerShown
  }
}
