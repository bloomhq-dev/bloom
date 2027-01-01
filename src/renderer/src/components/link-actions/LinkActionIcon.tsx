import { Columns2, ExternalLink, Globe, PanelTop, PictureInPicture2 } from 'lucide-react'
import type { LinkAction } from './link-action-request'

const PLACE_ICONS = {
  window: PictureInPicture2,
  split: Columns2,
  tab: PanelTop,
  system: ExternalLink
}

/** The sign of a place is the one its own button has in the bar of the browser. */
export function LinkActionIcon({
  action,
  fallback = null,
  className
}: {
  action: LinkAction
  fallback?: React.ReactNode
  className?: string
}): React.ReactNode {
  const Icon = action.place
    ? PLACE_ICONS[action.place]
    : action.external === undefined
      ? null
      : action.external
        ? ExternalLink
        : Globe
  return Icon ? <Icon className={className} /> : fallback
}
