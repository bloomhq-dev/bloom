import { Download } from 'lucide-react'
import { MediaViewerButton } from '@/components/editor/document-images/MediaViewerControls'
import { useTranslate } from '@/i18n/use-translate'
import { jiraImageReference } from '#shared/jira/jira-attachment-image'
import type { NativeChatNotesSource } from '../notes/native-chat-media-notes'
import {
  downloadRemoteNativeChatImageOnClick,
  imageDownloadName
} from './native-chat-image-download'

/** The viewers' Download; without a source yet it only keeps its room. */
export function MediaViewerDownloadButton({
  src,
  name
}: {
  src: string | null
  name: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <MediaViewerButton
      asChild
      type={undefined}
      label={t('components.native-chat.notes.download', 'Download')}
      absent={!src}
    >
      <a
        href={src ?? undefined}
        download={name}
        onClick={(event) => downloadRemoteNativeChatImageOnClick(event, src, name)}
      >
        <Download className="size-3.5" />
      </a>
    </MediaViewerButton>
  )
}

/** Preview toolbar Download for an image, named after its title or file. */
export function NativeChatImageDownloadButton({
  src,
  title,
  source
}: {
  /** Null while it loads. */
  src: string | null
  title: string
  source: Pick<NativeChatNotesSource, 'path' | 'url'>
}): React.JSX.Element | null {
  // Why: a cross-origin Jira attachment anchor ignores `download`, so the button would do nothing.
  if (src !== null && jiraImageReference(src) !== null) {
    return null
  }
  return <MediaViewerDownloadButton src={src} name={imageDownloadName(title, source)} />
}
