import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { selectExecutionHostDisplayLabel } from '@/runtime/hosts/display/execution-host-display-label'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { separateChoice } from '#shared/bots/sidebar/bot-sidebar-main-bots'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'

/** Opens or folds the bots behind the main row of a server, under it. */
export function toggleMainBot(hostId: ExecutionHostId): void {
  const { openMainBots } = useAppStore.getState().botSidebarView
  appStoreActions.setBotSidebarView({
    openMainBots: openMainBots.includes(hostId)
      ? openMainBots.filter((each) => each !== hostId)
      : [...openMainBots, hostId]
  })
}

/** Opens or folds the busy workers of a bot that stands under such a row. */
export function toggleBehindBot(entryId: string): void {
  const { openBehindBots } = useAppStore.getState().botSidebarView
  appStoreActions.setBotSidebarView({
    openBehindBots: openBehindBots.includes(entryId)
      ? openBehindBots.filter((each) => each !== entryId)
      : [...openBehindBots, entryId]
  })
}

/** Nothing changes on the server itself. The notice has the way back, for who did not mean it. */
function choose(hostId: ExecutionHostId, choice: string, said: string): void {
  const before = useAppStore.getState().botSidebarView.mainBots[hostId]
  const set = (next: string | undefined): void => {
    const { [hostId]: _, ...others } = useAppStore.getState().botSidebarView.mainBots
    appStoreActions.setBotSidebarView({
      mainBots: next === undefined ? others : { ...others, [hostId]: next }
    })
  }
  set(choice)
  toast(said, {
    // One notice, also for who clicks there and back.
    id: `bots-of-${hostId}`,
    action: { label: translate('common.undo', 'Undo'), onClick: () => set(before) }
  })
}

const nameOf = (hostId: ExecutionHostId): string =>
  selectExecutionHostDisplayLabel(useAppStore.getState(), hostId, { t: translate })

/** Gives each bot of the server a row of its own, right below the main one. */
export function separateRows(hostId: ExecutionHostId, main: string): void {
  choose(
    hostId,
    separateChoice(main),
    translate('bots.main.separated', 'The bots of {{host}} have separate rows', {
      host: nameOf(hostId)
    })
  )
}

/** Puts the bots of the server under this row. */
export function underOneRow(
  hostId: ExecutionHostId,
  { id, name }: { id: string; name: string }
): void {
  choose(
    hostId,
    id,
    translate('bots.main.putUnder', 'The bots of {{host}} are under {{name}}', {
      host: nameOf(hostId),
      name
    })
  )
}
