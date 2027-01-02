import { openBotTemplates } from '@/components/bots/templates/bot-templates-open'

const NEW_BOT_REQUEST_EVENT = 'bloom-new-bot-request'

/** Opens New bot from anywhere; with no bot list on screen to own the dialog, Bot templates starts one. */
export function requestNewBot(): void {
  const request = new Event(NEW_BOT_REQUEST_EVENT, { cancelable: true })
  window.dispatchEvent(request)
  if (!request.defaultPrevented) {
    openBotTemplates()
  }
}

/** The bot list's side of `requestNewBot`. Returns the unsubscribe. */
export function onNewBotRequest(openNew: () => void): () => void {
  const onRequest = (request: Event): void => {
    if (!request.defaultPrevented) {
      request.preventDefault()
      openNew()
    }
  }
  window.addEventListener(NEW_BOT_REQUEST_EVENT, onRequest)
  return () => window.removeEventListener(NEW_BOT_REQUEST_EVENT, onRequest)
}
