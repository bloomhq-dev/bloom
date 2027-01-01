import {
  MEDIA_VIEWER_FIT_PADDING,
  MEDIA_VIEWER_PAN_INSETS
} from '@/components/editor/document-images/media-viewer-layout'
import type { PanZoomInsets } from '#shared/document-preview/pan-zoom-view'

/** The controls stacked under a video, from the bottom edge up, in px: the dock's margin, the dock
 *  (h-7 buttons, p-1, border), a gap, the playback bar (h-7 buttons, py-1, border), a gap, and
 *  the one-line notice row (h-6). The frame is fitted above all of them, so none is ever over the
 *  picture a capture reads. */
const MEDIA_VIEWER_VIDEO_CHROME_BOTTOM = 16 + 38 + 6 + 38 + 6 + 24

/** A video also clears its playback bar and notice row, which sit above the dock. */
const MEDIA_VIEWER_VIDEO_INSETS: PanZoomInsets = {
  top: MEDIA_VIEWER_PAN_INSETS.top,
  right: 0,
  bottom: MEDIA_VIEWER_VIDEO_CHROME_BOTTOM,
  left: 0
}

/** How the viewer fits an image or a video: its padding, and the edges its controls cover. */
export function nativeChatMediaViewerFit(isVideo: boolean): {
  fitPadding: number
  insets: PanZoomInsets
} {
  return {
    fitPadding: MEDIA_VIEWER_FIT_PADDING,
    insets: isVideo ? MEDIA_VIEWER_VIDEO_INSETS : MEDIA_VIEWER_PAN_INSETS
  }
}
