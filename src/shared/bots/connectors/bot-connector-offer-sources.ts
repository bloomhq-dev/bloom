import { CLOUD_PROVIDERS, type CloudProviderId } from '../../cloud-machines/cloud-machines'
import { CONNECTOR_SOURCE_NAMES } from '../../connectors/external-conversation-link'

export const CONNECTOR_OFFER_SOURCES = ['slack', 'linear', 'github', 'google'] as const
export type ConnectorOfferSource = (typeof CONNECTOR_OFFER_SOURCES)[number]
export const CONNECTOR_OFFER_NAMES: Record<ConnectorOfferSource, string> = {
  ...CONNECTOR_SOURCE_NAMES,
  google: 'Google'
}
export const CLOUD_OFFER_NAMES: Record<CloudProviderId, string> = {
  instabox: 'InstaBox',
  boxd: 'boxd'
}

/** The cards with a Not now that the bot hears by name. */
export const NAMED_OFFER_SOURCES = [...CONNECTOR_OFFER_SOURCES, ...CLOUD_PROVIDERS] as const
export type NamedOfferSource = (typeof NAMED_OFFER_SOURCES)[number]
export const OFFER_NAMES: Record<NamedOfferSource, string> = {
  ...CONNECTOR_OFFER_NAMES,
  ...CLOUD_OFFER_NAMES
}
