import { useCopyConfirmation } from '@/hooks/clipboard/use-copy-confirmation'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { MediaViewerButton } from '@/components/editor/document-images/MediaViewerControls'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  clipboardImageCopyErrorDescription,
  imageCopyFailedMessage
} from '@/lib/clipboard/images/clipboard-image-copy'
import { imageClipboardPngDataUrl } from '@/components/editor/document-images/image-png-export'
import { MediaViewerDownloadButton } from '../images/NativeChatImageDownloadButton'

/** Open in editor's name: with notes, it says they are added to the message on the way. */
function nativeChatOpenInEditorLabel(t: Translate, noteCount: number): string {
  return noteCount > 0
    ? t(
        'components.native-chat.notes.openInEditorAddsNotes',
        'Open in editor and add notes to message'
      )
    : t('components.native-chat.notes.openInEditor', 'Open in editor')
}

/** The dock's file actions:Copy and Download for an image, or Open in editor for a video a link
 *  opened (its file opens there; a video is not copied as a picture). */
export function NativeChatMediaViewerFileActions({
  downloadName,
  src,
  onOpenInEditor,
  noteCount = 0
}: {
  downloadName: string
  src: string | null
  onOpenInEditor?: () => void
  /** Notes in the viewer: Open in editor adds them to the message first, as Close does. */
  noteCount?: number
}): React.JSX.Element {
  const t = useTranslate()
  if (onOpenInEditor) {
    const label = nativeChatOpenInEditorLabel(t, noteCount)
    return (
      <MediaViewerButton label={label} onClick={onOpenInEditor}>
        <ExternalLink className="size-3.5" />
      </MediaViewerButton>
    )
  }
  return (
    <>
      <CopyImageButton key={src} src={src} />
      <MediaViewerDownloadButton src={src} name={downloadName} />
    </>
  )
}

function CopyImageButton({ src }: { src: string | null }): React.JSX.Element {
  const t = useTranslate()
  const { beginCopy, message, statusRegion } = useCopyConfirmation()
  const copy = async (): Promise<void> => {
    if (!src) {
      return
    }
    const onCopied = beginCopy()
    try {
      const image = new Image()
      image.src = src
      await image.decode()
      await window.api.ui.writeClipboardImage(
        await imageClipboardPngDataUrl(
          src,
          { width: image.naturalWidth, height: image.naturalHeight },
          null
        )
      )
      onCopied(t('components.native-chat.notes.copied', 'Copied as PNG'))
    } catch (error) {
      toast.error(imageCopyFailedMessage(), {
        description: clipboardImageCopyErrorDescription(error)
      })
    }
  }
  return (
    <>
      <MediaViewerButton
        label={message ?? t('components.native-chat.notes.copy', 'Copy image')}
        absent={!src}
        onClick={() => void copy()}
      >
        {message ? (
          <Check className="size-3.5 text-status-success" />
        ) : (
          <Copy className="size-3.5" />
        )}
      </MediaViewerButton>
      {statusRegion}
    </>
  )
}
