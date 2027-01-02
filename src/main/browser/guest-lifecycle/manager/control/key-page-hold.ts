import type { WebContents } from 'electron'
import { isInstaboxKeyPage } from '#shared/cloud-machines/private-terminal'
import type { BrowserPageControl } from './browser-page-control'

/** InstaBox shows a new key once, right after the person's press. So on that page their first press or key takes
 *  the page from an agent, until they give it back or the page is gone. */
export function holdKeyPageForPerson(
  guest: WebContents,
  control: Pick<BrowserPageControl, 'setGuestHold'>
): { pressed: () => void; dispose: () => void } {
  let isHeld = false
  const moved = (): void => {
    if (isHeld && !isInstaboxKeyPage(guest.getURL())) {
      isHeld = false
      control.setGuestHold(guest.id, false)
    }
  }
  guest.on('did-navigate', moved)
  guest.on('did-navigate-in-page', moved)
  return {
    pressed: () => {
      if (isInstaboxKeyPage(guest.getURL()) && control.setGuestHold(guest.id, true)) {
        isHeld = true
      }
    },
    dispose: () => {
      guest.off('did-navigate', moved)
      guest.off('did-navigate-in-page', moved)
    }
  }
}
