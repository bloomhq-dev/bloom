import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, GalleryVerticalEnd, Image as ImageIcon, LayoutGrid } from 'lucide-react'
import {
  nativeChatArtifactKey,
  type NativeChatArtifact
} from '#shared/native-chat/artifacts/native-chat-artifact'
import { ARTIFACTS_PANEL_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import {
  NativeChatMarkdownImageOwnerContext,
  useNativeChatTabMarkdownImageOwner
} from '@/components/native-chat/media/images/native-chat-markdown-image-owner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PanelHeightHandle } from '@/components/panel-heights/PanelHeightHandle'
import { tooLow } from '@/components/panel-heights/too-low'
import { usePanelHeight } from '@/components/panel-heights/use-panel-height'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { ArtifactGrid } from './ArtifactGrid'
import { ArtifactOne } from './ArtifactOne'
import { artifactTitle } from './artifact-labels'
import { useArtifacts, type ArtifactList } from './use-artifacts'
import { useFrontChat, type FrontChat } from './use-front-chat'

/** Its header, a small picture and its title, or a row of the grid. */
const LEAST = 184
// As long as the slide in panels.css.
const SLIDE_MS = 260

/** Its header, both borders and the space around what is in it. */
const AROUND = 62
/** As in studio.css. */
const LOW_WINDOW = 640

/** The older artifact looked at in each place, so a new one or another tab never takes it away. */
const lookedAt = new Map<string, string>()

/** False once the panel rests folded: then nothing of it is drawn or runs. */
function useBodyDrawn(folded: boolean): boolean {
  const [resting, setResting] = useState(folded)
  useEffect(() => {
    if (!folded) {
      setResting(false)
      return
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setResting(true), still ? 0 : SLIDE_MS)
    return () => clearTimeout(timer)
  }, [folded])
  return !folded || !resting
}

function Panel({ chat, list }: { chat: FrontChat; list: ArtifactList }): React.JSX.Element {
  const t = useTranslate()
  const contentId = useId()
  const place = list.scope === 'bot' ? chat.workspaceId : chat.sessionId
  const { artifacts } = list
  const newest = artifacts[0]!
  const [view, setView] = useState<'one' | 'grid'>('one')
  const [looked, setLooked] = useState({ place, key: lookedAt.get(place) })
  if (looked.place !== place) {
    setLooked({ place, key: lookedAt.get(place) })
    setView('one')
  }
  const shown =
    artifacts.find((artifact) => nativeChatArtifactKey(artifact) === looked.key) ?? newest
  const several = artifacts.length > 1
  const grid = view === 'grid' && several
  const root = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const wantsFold = useAppStoreKey('collapsedGroups', (groups) =>
    groups.has(ARTIFACTS_PANEL_GROUP_KEY)
  )
  const toggleFold = (): void => appStoreActions.toggleCollapsedGroup(ARTIFACTS_PANEL_GROUP_KEY)
  const natural = useRef(0)
  const inside = (): HTMLElement | null =>
    body.current?.querySelector<HTMLElement>('[data-studio-artifact-content]') ?? null
  const { shut, canOpen, column, open } = usePanelHeight(root, {
    id: 'artifacts',
    folded: wantsFold,
    least: LEAST,
    shows: grid ? 'grid' : 'one',
    // As high as what is in it, up to a part of the column that leaves Home and Terminal usable.
    auto: ({ height }) => {
      // Without room it is not drawn, and needs as much as before.
      natural.current = inside()?.getBoundingClientRect().height ?? natural.current
      const most = !grid ? 0.47 : window.innerHeight <= LOW_WINDOW ? 0.44 : 0.54
      return Math.floor(Math.min(height * most, Math.ceil(natural.current) + AROUND))
    },
    watch: inside,
    fold: toggleFold
  })
  const squeezed = shut === 'squeezed'
  const folded = wantsFold || shut !== null
  const drawn = useBodyDrawn(folded)
  const time = useFinishedWorkerTime(newest.at)
  const imageOwner = useNativeChatTabMarkdownImageOwner(chat.tabId, drawn, shown.sessionId)
  const show = (artifact: NativeChatArtifact): void => {
    const key = nativeChatArtifactKey(artifact)
    // At the newest one, the next new one takes its place.
    if (artifact === newest) {
      lookedAt.delete(place)
      setLooked({ place, key: undefined })
    } else {
      lookedAt.set(place, key)
      setLooked({ place, key })
    }
    if (view === 'grid') {
      setView('one')
      // The pressed tile is gone; the keyboard goes on in the panel.
      requestAnimationFrame(() => body.current?.focus({ preventScroll: true }))
    }
  }
  const viewLabel = grid
    ? t('studio.artifacts.showOne', 'Show one large')
    : t('studio.artifacts.showAll', 'Show all')
  const note = folded
    ? `${artifactTitle(newest, t)} · ${time}`
    : grid && list.scope === 'bot'
      ? t('studio.artifacts.ofBot', 'All chats of this bot')
      : ''
  return (
    <section
      ref={root}
      data-look-panel=""
      data-studio-artifacts=""
      data-height-panel={folded ? 'folded' : 'open'}
      className="relative flex w-0 min-w-full shrink-0 flex-col"
    >
      <PanelHeightHandle
        id="artifacts"
        column={column}
        label={t('studio.artifacts.title', 'Artifacts')}
      />
      <h2 className="relative h-(--app-header-height) min-w-0 shrink-0 text-[13px] font-semibold">
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls={contentId}
          aria-disabled={squeezed && !canOpen}
          title={squeezed && !canOpen ? tooLow(t) : undefined}
          className={cn(
            'flex size-full items-center gap-2 rounded-t-[inherit] border-b px-3 text-left outline-none transition-[border-color] duration-[260ms] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none',
            folded ? 'border-transparent' : 'border-border'
          )}
          onClick={() => {
            if (!squeezed) {
              toggleFold()
            } else if (canOpen) {
              open()
            }
          }}
        >
          <ImageIcon className="size-4 shrink-0" aria-hidden />
          {t('studio.artifacts.title', 'Artifacts')}
          <span
            className={cn(
              'min-w-0 truncate text-xs font-normal text-muted-foreground',
              !folded && 'mr-10'
            )}
          >
            {note}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              'mr-0.5 ml-auto size-3 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              folded && '-rotate-90'
            )}
          />
        </button>
        {several && !folded ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost-muted"
                size="icon-xs"
                className="absolute inset-y-0 right-8 my-auto"
                aria-label={viewLabel}
                onClick={() => setView(grid ? 'one' : 'grid')}
              >
                {grid ? (
                  <GalleryVerticalEnd className="size-3.5" />
                ) : (
                  <LayoutGrid className="size-3.5" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              {viewLabel}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </h2>
      <div data-height-clip="">
        <div
          ref={body}
          id={contentId}
          inert={folded}
          tabIndex={-1}
          data-height-body=""
          className="flex flex-col outline-none"
        >
          <NativeChatMarkdownImageOwnerContext.Provider value={imageOwner}>
            {!drawn ? null : grid ? (
              <ArtifactGrid chat={chat} artifacts={artifacts} shown={shown} onShow={show} />
            ) : (
              <ArtifactOne chat={chat} artifacts={artifacts} shown={shown} onShow={show} />
            )}
          </NativeChatMarkdownImageOwnerContext.Provider>
        </div>
      </div>
    </section>
  )
}

/** The pages and images the agent showed, so they stay in view after their messages scrolled away. */
export default function StudioArtifactsPanel(): React.JSX.Element | null {
  const chat = useFrontChat()
  const list = useArtifacts(chat)
  const some = useMemo(() => (list && list.artifacts.length > 0 ? list : null), [list])
  return chat && some ? <Panel chat={chat} list={some} /> : null
}
