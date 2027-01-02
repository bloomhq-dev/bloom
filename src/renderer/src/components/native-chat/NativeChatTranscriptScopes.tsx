import type { ComponentProps, ReactNode } from 'react'
import { NativeChatBotHomeScope } from './NativeChatBotHomeScope'
import { NativeChatQuotedMessageJumpContext } from './composer/reply/native-chat-reply-context'
import { NativeChatLiveStepScope } from './conversation/turns/NativeChatLiveClock'
import { NativeChatLoadedMessagesContext } from './tools/tasks/native-chat-launch-call-context'
import { NativeChatLeftOffCutContext } from './viewport/new-rows/left-off-cut-context'

/** What a transcript's rows read from it. */
export function NativeChatTranscriptScopes({
  loaded,
  leftOffCut,
  liveStep,
  jumpToQuoted,
  botHome,
  isVisible,
  children
}: {
  loaded: ComponentProps<typeof NativeChatLoadedMessagesContext>['value']
  leftOffCut: ComponentProps<typeof NativeChatLeftOffCutContext>['value']
  liveStep: ComponentProps<typeof NativeChatLiveStepScope>['step']
  jumpToQuoted: ComponentProps<typeof NativeChatQuotedMessageJumpContext>['value']
  botHome: ComponentProps<typeof NativeChatBotHomeScope>['kickoff']
  isVisible: boolean
  children: ReactNode
}): React.JSX.Element {
  return (
    <NativeChatLoadedMessagesContext value={loaded}>
      <NativeChatLeftOffCutContext value={leftOffCut}>
        <NativeChatQuotedMessageJumpContext value={jumpToQuoted}>
          <NativeChatLiveStepScope step={liveStep}>
            <NativeChatBotHomeScope kickoff={botHome} isVisible={isVisible}>
              {children}
            </NativeChatBotHomeScope>
          </NativeChatLiveStepScope>
        </NativeChatQuotedMessageJumpContext>
      </NativeChatLeftOffCutContext>
    </NativeChatLoadedMessagesContext>
  )
}
