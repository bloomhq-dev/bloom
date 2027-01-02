// The card for the key of a cloud machine (`orca bot connectors --offer instabox`): every word of it that a
// bot, a phone or the saved chat gets. None of these takes a key, so none can pass one on.
import type { CloudProviderId, CloudProviderView } from '../../cloud-machines/cloud-machines'
import { CLOUD_OFFER_NAMES } from './bot-connector-offer-sources'

type Connected = Pick<CloudProviderView, 'id' | 'connected' | 'account' | 'trouble'>

/** In place of the card wherever there is no field: the phone, a paired computer, a chat from outside. */
export const cloudOfferText = (id: CloudProviderId, botName: string): string =>
  `${botName} asks to connect ${CLOUD_OFFER_NAMES[id]}. Do that in Bloom on your computer, in Settings under Cloud machines.`

const planLine = (planMachines: number | null | undefined): string =>
  planMachines === null || planMachines === undefined
    ? ''
    : ` The plan allows ${planMachines} ${planMachines === 1 ? 'machine' : 'machines'} at the same time.`

/** All that a bot hears once the person connected it on the card. */
export const cloudConnectedAnswer = (
  id: CloudProviderId,
  planMachines: number | null | undefined
): string => `${CLOUD_OFFER_NAMES[id]} is connected.${planLine(planMachines)}`

const refusedLine = (account: Connected['account']): string =>
  account?.claudeRefused ? ' Claude refused the token that is there, on a machine.' : ''

/** What `--offer` answers the bot, while its owner sees the card. */
export function cloudOfferReply({ id, connected, account, trouble }: Connected): string {
  const name = CLOUD_OFFER_NAMES[id]
  if (connected && trouble?.kind !== 'key') {
    return `${name} is already connected.${planLine(account?.planMachines)}${refusedLine(account)} Your owner now sees its card in this chat${account?.claudeToken ? ', with Replace for the token of Claude' : ''}. Go on: nothing wakes you for it. Never ask for a token.`
  }
  const why = connected ? `${name} refuses the key it had. ` : ''
  return `${why}Your owner now sees a card for the key of ${name} in this chat. End your turn; Bloom wakes you once it is connected. Never ask for the key, and don't send them to Settings. Where people from outside write, or on a phone, the card has no field and says itself where to go.`
}

export const cloudOfferHeadless = (id: CloudProviderId): string =>
  `${CLOUD_OFFER_NAMES[id]} is connected only in a window of Bloom, and this server has none. No card was shown.`

/** Its line in `orca bot connectors`. */
export function cloudConnectorLine({ id, connected, account, trouble }: Connected): string {
  const offer = `\`orca bot connectors --offer ${id}\` shows your owner a card for the key.`
  const state = !connected
    ? `Not connected. ${offer}`
    : trouble?.kind === 'key'
      ? `The key does not work any more. ${offer}`
      : `Connected.${planLine(account?.planMachines)}${refusedLine(account)} \`orca bot connectors --offer ${id}\` shows your owner its card${account?.claudeToken ? ', where they can replace the token of Claude' : ''}.`
  return `${CLOUD_OFFER_NAMES[id]} (cloud machines): \`orca orchestration worker-start --on ${id}\`. ${state}`
}
