import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { showsBrowserCard } from '../card/browser-card'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { LinkPlace } from './http-link-destinations'

const TOAST_ID = 'link-place-chosen'

function chosenMessage(place: LinkPlace, hasCard: boolean): string {
  switch (place) {
    case 'window':
      return translate('components.linkPlace.chosenWindow', 'Links now open in a window')
    case 'split':
      return hasCard
        ? translate('components.linkPlace.chosenSidebar', 'Links now open in the sidebar')
        : translate('components.linkPlace.chosenBeside', 'Links now open beside the chat')
    case 'tab':
      return translate('components.linkPlace.chosenTab', 'Links now open in a tab')
    case 'system':
      return translate('components.linkPlace.chosenSystem', 'Links now open in the system browser')
  }
}

function currentPlace(settings: GlobalSettings): LinkPlace {
  return settings.openLinksInApp ? (settings.openLinksInAppPlacement ?? 'split') : 'system'
}

/** The place chosen last is the one a plain click uses, until the person asks for the menu each time. */
export async function rememberLinkPlace(place: LinkPlace): Promise<void> {
  const { settings, updateSettings } = useAppStore.getState()
  if (!settings) {
    return
  }
  const asksEachTime = settings.askWhereLinksOpen === true
  if (currentPlace(settings) === place && settings.askWhereLinksOpen !== undefined) {
    return
  }
  const before = {
    openLinksInApp: settings.openLinksInApp,
    openLinksInAppPlacement: settings.openLinksInAppPlacement ?? ('split' as const),
    openLinksInAppPreferencePrompted: settings.openLinksInAppPreferencePrompted,
    // Undoing the first choice means: go on asking.
    askWhereLinksOpen: settings.askWhereLinksOpen ?? true
  }
  await updateSettings({
    openLinksInApp: place !== 'system',
    ...(place === 'system' ? {} : { openLinksInAppPlacement: place }),
    openLinksInAppPreferencePrompted: true,
    askWhereLinksOpen: asksEachTime
  })
  if (asksEachTime) {
    return
  }
  toast(chosenMessage(place, showsBrowserCard(settings)), {
    id: TOAST_ID,
    description: translate(
      'components.linkPlace.chosenHint',
      'Right-click a link for the other places.'
    ),
    action: {
      label: translate('common.undo', 'Undo'),
      onClick: () => void updateSettings(before)
    }
  })
}
