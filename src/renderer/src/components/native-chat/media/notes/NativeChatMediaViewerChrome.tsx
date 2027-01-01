import { MessageSquare } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  MediaViewerButton,
  MediaViewerPosition,
  MediaViewerSteps,
  MediaViewerZoomButton
} from '@/components/editor/document-images/MediaViewerControls'
import { MediaViewerDock } from '@/components/editor/document-images/MediaViewerDock'
import { MediaViewerName } from '@/components/editor/document-images/MediaViewerName'
import type { PanZoomViewport } from '@/components/editor/viewer-viewport/use-pan-zoom-viewport'
import { NativeChatMediaViewerFileActions } from './NativeChatMediaViewerFileActions'
import { MEDIA_VIEWER_PAN_INSETS } from './native-chat-media-viewer-insets'
import type { NativeChatMediaViewerStep } from './native-chat-media-viewport-keys'

/** Floating dock anchored below the image (clamped to the stage bottom): step, zoom, Annotate/Done, Notes, Copy, and Download. */
export function NativeChatMediaViewerDock({
  name,
  downloadName,
  src,
  panZoom,
  inVideoTab = false,
  annotating,
  escFinishes,
  canAnnotate,
  list,
  noteCount,
  step,
  annotateReason,
  annotateHidden,
  pictureBottom = null,
  frozenTop = null,
  onFreezeTop,
  onAnnotate,
  onToggleList,
  onOpenInEditor,
  zoomLocked = false,
  pictureLost = false,
  transport = null,
  notice,
  status = null
}: {
  /** Shown under the picture; a video's stands where its notices do, until there is one. */
  name: string
  downloadName: string
  src: string | null
  inVideoTab?: boolean
  panZoom: PanZoomViewport
  annotating: boolean
  /** Esc finishes now, rather than closing an open note or the list first. */
  escFinishes: boolean
  canAnnotate: boolean
  /** The open notes list, or null while it is closed. */
  list: React.ReactNode
  noteCount: number
  step: NativeChatMediaViewerStep | null
  annotateReason: string | null
  annotateHidden: boolean
  /** Stage-relative Y coordinate of the rendered picture bottom, so short images keep the dock nearby. */
  pictureBottom?: number | null
  /** Locked top coordinate while the pointer is using the dock, so stepping or zooming never shifts buttons under it. */
  frozenTop?: number | null
  onFreezeTop?: (top: number | null) => void
  onAnnotate: () => void
  onToggleList: () => void
  /** A video opened from a link: its editor tab, in place of Copy and Download. */
  onOpenInEditor?: () => void
  /** Zoom is off right now: a video is being annotated. */
  zoomLocked?: boolean
  /** The picture can't be shown, so nothing can be done with it. */
  pictureLost?: boolean
  /** A video's playback bar, shown above the dock. */
  transport?: React.ReactNode
  /** A line said above the controls, seen without hovering: why notes can't be made here, or how
   *  the frames will be sent. Null: a video's line, empty now. Undefined: no line (an image). */
  notice?: string | null
  /** The notes' own line (Undo, a failure): under an image's controls, in a video's notice row.
   *  Left out while a frame is captured. */
  status?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const annotateLabel =
    annotating && !inVideoTab
      ? t('components.native-chat.notes.done', 'Done')
      : !inVideoTab && canAnnotate && notice && !transport
        ? t('components.native-chat.notes.title', 'Notes')
        : t('components.native-chat.notes.annotate', 'Annotate')

  // Over the picture, which keeps its place: above the toolbar, and on a video above its playback bar
  // and message too.
  const listCard = list ? (
    <div className="pointer-events-auto absolute bottom-full left-1/2 mb-2 -translate-x-1/2">
      {list}
    </div>
  ) : null
  const noticeRow =
    notice !== undefined && !(transport && status) ? (
      <div className="grid max-w-full place-items-center *:col-start-1 *:row-start-1">
        {/* Always there and always one line high, so the row it takes is kept clear of the frame (a
            capture would read it) and a screen reader hears each change of words. */}
        <p
          role="status"
          title={notice ?? undefined}
          className={cn(
            'h-6 max-w-[min(32rem,100%)] truncate rounded-lg px-2.5 py-1 text-center text-xs leading-4 text-media-paper-foreground/85',
            notice && 'pointer-events-auto bg-media-surface shadow-floating backdrop-blur-md'
          )}
        >
          {notice ?? ''}
        </p>
        {transport && !notice ? <MediaViewerName name={name} /> : null}
      </div>
    ) : null

  return (
    <MediaViewerDock
      name={name}
      label={
        transport
          ? t('components.native-chat.notes.videoControls', 'Video controls')
          : t('components.native-chat.notes.controls', 'Image controls')
      }
      pictureBottom={pictureBottom}
      stageHeight={panZoom.viewport?.height ?? null}
      heldTop={frozenTop}
      onHoldTop={onFreezeTop}
      followsPicture={notice === undefined}
      hasNotice={Boolean(notice)}
      above={
        <>
          {transport ? status : null}
          {noticeRow}
          {transport}
        </>
      }
      over={transport ? null : listCard}
      // A video's status takes the notice row; any other sits under the dock.
      below={transport ? listCard : status}
    >
      {step && step.count > 1 ? (
        <MediaViewerSteps
          previous={step.previous}
          next={step.next}
          atStart={step.index === 0}
          atEnd={step.index === step.count - 1}
          blockedReason={step.blockedReason}
        >
          <MediaViewerPosition>
            {t('components.native-chat.notes.imageIndex', '{{index}} / {{total}}', {
              index: step.index + 1,
              total: step.count
            })}
          </MediaViewerPosition>
        </MediaViewerSteps>
      ) : null}
      {/* A video is annotated whole, so zoom is off meanwhile. */}
      {zoomLocked || pictureLost ? null : <MediaViewerZoomButton panZoom={panZoom} />}
      {/* One button for both, so it keeps the focus when Annotate turns into Done. */}
      {annotateHidden ? null : (
        <MediaViewerButton
          label={annotateLabel}
          shortcut={annotating ? (escFinishes ? 'Esc' : undefined) : 'C'}
          tooltip={canAnnotate ? undefined : (annotateReason ?? undefined)}
          aria-pressed={annotating}
          aria-disabled={!canAnnotate || undefined}
          onClick={() => canAnnotate && onAnnotate()}
          variant={annotating ? 'default' : 'media-dock-ghost'}
          size={annotating && !inVideoTab ? 'toolbar' : 'icon-toolbar'}
        >
          {annotating && !inVideoTab ? (
            annotateLabel
          ) : (
            <MessageSquare aria-hidden className="size-3.5" />
          )}
        </MediaViewerButton>
      )}
      {annotating && (noteCount > 0 || list) ? (
        <Button
          type="button"
          onClick={onToggleList}
          aria-expanded={Boolean(list)}
          aria-keyshortcuts="Shift+C"
          aria-label={
            list
              ? t('components.native-chat.notes.hide', 'Hide notes')
              : t('components.native-chat.notes.showNotes', 'Show notes ({{count}})', {
                  count: noteCount
                })
          }
          variant="media-dock-ghost"
          size="toolbar"
        >
          {t('components.native-chat.notes.title', 'Notes')}
          <span className="tabular-nums">{noteCount}</span>
        </Button>
      ) : null}
      {inVideoTab || pictureLost ? null : (
        <NativeChatMediaViewerFileActions
          downloadName={downloadName}
          src={src}
          onOpenInEditor={onOpenInEditor}
          noteCount={noteCount}
        />
      )}
    </MediaViewerDock>
  )
}

/** Reads the image's natural size off screen, so the viewer can lay it out and draw on it. */
export function NativeChatMediaImageLoader({
  src,
  onLoaded,
  onError
}: {
  src: string
  /** The file is missing or isn't an image: the viewer shows its fallback instead. */
  onError: () => void
  onLoaded: (loaded: { size: { width: number; height: number }; image: HTMLImageElement }) => void
}): React.JSX.Element {
  return (
    <img
      src={src}
      alt=""
      className="hidden"
      onError={onError}
      onLoad={(event) => {
        const image = event.currentTarget
        if (image.naturalWidth > 0) {
          onLoaded({ image, size: { width: image.naturalWidth, height: image.naturalHeight } })
        }
      }}
    />
  )
}
