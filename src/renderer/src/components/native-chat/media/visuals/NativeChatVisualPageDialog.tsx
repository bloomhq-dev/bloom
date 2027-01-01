import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { MediaViewerDialog } from '@/components/editor/document-images/MediaViewer'
import {
  MediaViewerTop,
  MediaViewerZoomButton
} from '@/components/editor/document-images/MediaViewerControls'
import { MediaViewerDock } from '@/components/editor/document-images/MediaViewerDock'
import {
  MEDIA_VIEWER_FIT_PADDING,
  MEDIA_VIEWER_PAN_INSETS
} from '@/components/editor/document-images/media-viewer-layout'
import { useViewerZoomCommands } from '@/components/editor/viewer-viewport/use-viewer-zoom-commands'
import { useTranslate } from '@/i18n/use-translate'
import type { NativeChatVisualDocument } from './native-chat-visual-read-client'
import { NativeChatVisualFrame } from './NativeChatVisualFrame'

/** Room around the page, as around a picture. */
const SIDE = MEDIA_VIEWER_FIT_PADDING
const ABOVE = MEDIA_VIEWER_PAN_INSETS.top + MEDIA_VIEWER_FIT_PADDING
const BELOW = MEDIA_VIEWER_PAN_INSETS.bottom + MEDIA_VIEWER_FIT_PADDING
/** A page laid out narrower than this was only squeezed by the window. */
const MIN_PAGE_WIDTH = 520
const MIN_ZOOM = 0.25
const MAX_FIT = 3
const CLOSER = 1.5
const MAX_ZOOM = 6

type PageDialogProps = {
  document: NativeChatVisualDocument
  title: string
  /** The width it has in the chat, so it looks the same here, only larger. */
  width: number
  onClose: () => void
}

function PageCanvas({ document: page, title, width, onClose }: PageDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [canvas, setCanvas] = useState<HTMLDivElement | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const [fitted, setFitted] = useState<number | null>(null)
  const [bottom, setBottom] = useState<number | null>(null)
  const [heldDockTop, setHeldDockTop] = useState<number | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const pageWidth = Math.max(width, MIN_PAGE_WIDTH)
  const zoom = chosen ?? fitted ?? 1
  const shownZoom = useRef(zoom)
  useLayoutEffect(() => {
    shownZoom.current = zoom
    if (!canvas || !card.current) {
      return
    }
    const box = card.current
    const place = (): void =>
      setBottom(box.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top)
    const fit = (): void => {
      const across = (canvas.clientWidth - 2 * SIDE) / pageWidth
      const down =
        (canvas.clientHeight - ABOVE - BELOW) /
        (box.getBoundingClientRect().height / shownZoom.current)
      // A long page keeps the size it can be read at, and scrolls.
      setFitted(Math.max(MIN_ZOOM, Math.min(across, MAX_FIT, Math.max(down, 1))))
      place()
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)
    observer.observe(box)
    canvas.addEventListener('scroll', place, { passive: true })
    return () => {
      observer.disconnect()
      canvas.removeEventListener('scroll', place)
    }
  }, [canvas, pageWidth, zoom])
  const zoomBy = useCallback((factor: number): void => {
    setChosen(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, shownZoom.current * factor)))
  }, [])
  const fit = useCallback((): void => setChosen(null), [])
  const closer = (): void => zoomBy(CLOSER)
  useViewerZoomCommands({ canvas, zoomBy, fit }, 'popup')
  const closeBeside = (event: React.MouseEvent): void => {
    if (event.target === event.currentTarget) {
      onClose()
    }
  }
  return (
    <>
      <MediaViewerTop onClose={onClose} />
      <div
        ref={setCanvas}
        data-native-chat-visual-page=""
        className="absolute inset-0 overflow-auto scrollbar-sleek"
      >
        <div
          className="flex min-h-full w-max min-w-full items-center justify-center"
          style={{ padding: `${ABOVE}px ${SIDE}px ${BELOW}px` }}
          onClick={closeBeside}
        >
          <div
            ref={card}
            className="shrink-0 rounded-xl bg-chat-canvas p-3 shadow-floating"
            style={{
              width: pageWidth,
              zoom,
              // One pixel, however large the page is drawn.
              outline: `${1 / zoom}px solid var(--media-surface-border)`
            }}
          >
            <NativeChatVisualFrame
              document={page}
              title={title}
              themeScope={card}
              onRetired={onClose}
              onEscape={onClose}
              onLinkInApp={onClose}
            />
          </div>
        </div>
      </div>
      <MediaViewerDock
        name={title}
        label={t('components.native-chat.notes.controls', 'Image controls')}
        pictureBottom={bottom}
        stageHeight={canvas?.clientHeight ?? null}
        heldTop={heldDockTop}
        onHoldTop={setHeldDockTop}
      >
        <MediaViewerZoomButton
          panZoom={{
            scale: zoom,
            zoom: zoom / (fitted ?? zoom),
            isFitted: chosen === null,
            canZoomIn: zoom < MAX_ZOOM,
            zoomBy: closer,
            fit,
            // A page is fitted larger than its own size, so a press comes closer still.
            showActualSize: closer
          }}
        />
      </MediaViewerDock>
    </>
  )
}

/** The picture viewer over a whole page, which runs here in the same sandbox as in the chat. */
export function NativeChatVisualPageDialog({
  open,
  ...props
}: PageDialogProps & { open: boolean }): React.JSX.Element {
  return (
    <MediaViewerDialog
      open={open}
      onOpenChange={(next) => !next && props.onClose()}
      title={props.title}
    >
      <PageCanvas {...props} />
    </MediaViewerDialog>
  )
}
