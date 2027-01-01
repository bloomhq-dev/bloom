import { PanelRight, PictureInPicture2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { isBrowserCardOn } from '@/lib/browser/card/browser-card'
import { useLiveBrowserPage } from '@/lib/browser/live-view/live-browser-pages'
import { useBrowserPageBeside } from '@/lib/browser/live-view/live-browser-windows'
import { useAppStore } from '@/store'
import { findPage } from '@/store/slices/browser/pages/browser-page-records'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { LiveBrowserActionBar } from './LiveBrowserActionBar'
import { showOverChat } from './live-browser-placement'
import { useLiveBrowserAgent } from './use-live-browser-agent'

// Only an agent of this computer names its chat, so its page is here too.
const LOCAL: RuntimeClientTarget = { kind: 'local' }

function backOverChat(pageId: string, sessionId: string): void {
  const state = useAppStore.getState()
  const page = findPage(state.browserPagesByWorkspace, pageId)
  const tab =
    page &&
    state.unifiedTabsByWorktree[page.worktreeId]?.find(
      (each) => each.contentType === 'agent-session' && each.entityId === sessionId
    )
  if (tab) {
    showOverChat(
      { sessionId, tabId: tab.id, groupId: tab.groupId, worktreeId: tab.worktreeId },
      page
    )
  }
}

/** The window's own controls, under a page the person put beside its chat, or has taken over. */
export function LiveBrowserSplitBar({
  pageId
}: {
  pageId: string | null
}): React.JSX.Element | null {
  const beside = useBrowserPageBeside(pageId)
  const live = useLiveBrowserPage(pageId)
  return pageId && (beside || live?.held) ? (
    <SplitBar pageId={pageId} chatId={beside} live={live} />
  ) : null
}

function SplitBar({
  pageId,
  chatId,
  live
}: {
  pageId: string
  chatId: string | null
  live: ReturnType<typeof useLiveBrowserPage>
}): React.JSX.Element {
  const t = useTranslate()
  const { working, stop } = useLiveBrowserAgent(live, LOCAL, null)
  const toCard = isBrowserCardOn()
  const Icon = toCard ? PanelRight : PictureInPicture2
  const label = toCard
    ? t('components.browserCard.show', 'Show in the sidebar')
    : t('components.browserLiveView.overChat', 'Show over the chat')
  return (
    <LiveBrowserActionBar
      pageId={pageId}
      live={live}
      working={working}
      onStop={stop}
      className="border-t border-border"
      trailing={
        chatId ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={label}
                onClick={() => backOverChat(pageId, chatId)}
              >
                <Icon className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              {label}
            </TooltipContent>
          </Tooltip>
        ) : null
      }
    />
  )
}
