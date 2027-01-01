import { useLayoutEffect, useRef, useState } from 'react'
import { Maximize2, MessageSquare, SquareArrowOutUpRight } from 'lucide-react'
import {
  nativeChatArtifactKey,
  type NativeChatArtifact
} from '#shared/native-chat/artifacts/native-chat-artifact'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import { useNativeChatMessageTimeLabel } from '@/components/native-chat/messages/rows/NativeChatMessageTimestamp'
import { TruncatedSidebarLabel } from '@/components/ui/truncated-sidebar-label'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ArtifactAction } from './ArtifactAction'
import { ArtifactStage, type ArtifactRead } from './ArtifactStage'
import { ArtifactThumb } from './ArtifactThumb'
import { openArtifactPage, showArtifactInChat } from './artifact-actions'
import { artifactTitle } from './artifact-labels'
import type { FrontChat } from './use-front-chat'

/** The strip holds this many; the grid has the rest. In a panel made higher it has more than one row. */
const STRIP = 24
/** The strip's own padding, for the ring around a tile. */
const EDGE = 4

export type ArtifactViewProps = {
  chat: FrontChat
  artifacts: readonly NativeChatArtifact[]
  shown: NativeChatArtifact
  onShow: (artifact: NativeChatArtifact) => void
}

export function ArtifactOne({
  chat,
  artifacts,
  shown,
  onShow
}: ArtifactViewProps): React.JSX.Element {
  const t = useTranslate()
  const stage = useRef<HTMLDivElement>(null)
  const time = useFinishedWorkerTime(shown.at)
  const fullTime = useNativeChatMessageTimeLabel(shown.at)
  const [read, setRead] = useState<ArtifactRead>({ path: null, lost: false })
  const title = artifactTitle(shown, t)
  const shownKey = nativeChatArtifactKey(shown)
  const newest = artifacts.slice(0, STRIP)
  // One picked from the grid can be older than the strip goes.
  const strip = newest.includes(shown) ? newest : [...newest.slice(0, -1), shown]
  const place = strip.indexOf(shown)
  const row = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const strip = row.current
    const tile = strip?.children[place]
    if (!strip || !(tile instanceof HTMLElement)) {
      return
    }
    const reveal = (): void => {
      const { scrollLeft, clientWidth, scrollTop, clientHeight } = strip
      const left = tile.offsetLeft - EDGE
      const right = tile.offsetLeft + tile.offsetWidth + EDGE - clientWidth
      const top = tile.offsetTop - EDGE
      const bottom = tile.offsetTop + tile.offsetHeight + EDGE - clientHeight
      strip.scrollLeft = Math.min(Math.max(scrollLeft, right), left)
      strip.scrollTop = Math.min(Math.max(scrollTop, bottom), top)
    }
    // Once the picture is there, the strip has less room.
    const sizes = new ResizeObserver(reveal)
    sizes.observe(strip)
    return () => sizes.disconnect()
  }, [place])
  const [large, setLarge] = useState<string | null>(null)
  const page = shown.kind === 'page'
  const enlarge = (): void => {
    if (page) {
      setLarge(shownKey)
    } else {
      stage.current?.querySelector('button')?.click()
    }
  }
  const off = read.lost || (page && !read.path)
  const reason = read.lost
    ? t('studio.artifacts.unavailable', 'This one can no longer be shown.')
    : undefined
  return (
    <div
      data-studio-artifact-scroller=""
      className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-3 pr-2 pl-4 bot-sidebar-scrollbar"
    >
      <div data-studio-artifact-content="" className="flex flex-col">
        <div ref={stage} data-studio-artifact-room="" className="flex min-h-0 shrink-0 flex-col">
          <ArtifactStage
            key={shownKey}
            chat={chat}
            artifact={shown}
            title={title}
            onRead={setRead}
            large={large === shownKey}
            onLarge={(next) => setLarge(next ? shownKey : null)}
          />
        </div>
        <div className="mt-2 flex h-6 shrink-0 items-center gap-2">
          <div className="min-w-0 flex-1 text-[13px]">
            <TruncatedSidebarLabel text={title} tooltipSide="top" tooltipSideOffset={4} />
          </div>
          <span
            title={fullTime ?? undefined}
            className="shrink-0 text-xs text-muted-foreground tabular-nums"
          >
            {time}
          </span>
          {/* The icon, not the button around it, stands on the panel's edge. */}
          <div className="-mr-1.25 flex shrink-0 gap-0.5">
            <ArtifactAction
              icon={<Maximize2 className="size-3.5" />}
              name={t('components.native-chat.visualEnlarge', 'Enlarge')}
              reason={reason}
              off={off}
              onPress={enlarge}
            />
            {page ? (
              <ArtifactAction
                icon={<SquareArrowOutUpRight className="size-3.5" />}
                name={t('studio.artifacts.open', 'Open')}
                reason={reason}
                off={off}
                onPress={() => read.path && openArtifactPage(chat, shown.sessionId, read.path)}
              />
            ) : null}
            <ArtifactAction
              icon={<MessageSquare className="size-3.5" />}
              name={t('studio.artifacts.showInChat', 'Show in chat')}
              onPress={() => showArtifactInChat(chat, shown)}
            />
          </div>
        </div>
        {strip.length > 1 ? (
          <div data-studio-artifact-rows="" className="mt-2 -mb-1 shrink-0">
            <div
              ref={row}
              data-studio-artifact-strip=""
              role="group"
              aria-label={t('studio.artifacts.earlier', 'Earlier ones')}
              className="relative -mx-1 flex gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]"
            >
              {strip.map((artifact) => {
                const key = nativeChatArtifactKey(artifact)
                const active = key === shownKey
                const name = artifactTitle(artifact, t)
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={name}
                    aria-pressed={active}
                    title={name}
                    className={cn(
                      'h-11 w-[calc((100%-18px)/4)] shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active && 'ring-2 ring-primary'
                    )}
                    onClick={() => onShow(artifact)}
                  >
                    <ArtifactThumb chat={chat} artifact={artifact} />
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
