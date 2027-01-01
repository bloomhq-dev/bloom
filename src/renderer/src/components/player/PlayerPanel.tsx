import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ListVideo, Maximize2, SquarePlay } from 'lucide-react'
import { PLAYER_PANEL_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import type { PlayerNotice } from '#shared/player/player-types'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PanelHeightHandle } from '@/components/panel-heights/PanelHeightHandle'
import { tooLow } from '@/components/panel-heights/too-low'
import { usePanelHeight } from '@/components/panel-heights/use-panel-height'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { PlayerChoose } from './PlayerChoose'
import {
  NextButton,
  PlayerButton,
  PlayerProgress,
  PlayPauseButton,
  usePlayerTitle
} from './PlayerControls'
import { defaultPageHeight, PLAYER_MIN_PAGE } from './player-room'
import {
  closePlayerPage,
  offerPlayerPlace,
  playInPlayer,
  setPlayerLarge,
  usePlayer
} from './player-store'

// Header 36, controls 38, both borders 2.
const AROUND_PAGE = 76
const HEADER = 38

function clock(seconds: number): string {
  const whole = Math.floor(seconds)
  const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
  const two = (value: number): string => String(value).padStart(2, '0')
  return hours ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`
}

function noticeWords(notice: PlayerNotice, t: Translate): string {
  switch (notice) {
    case 'sign-in-refused':
      return t(
        'player.notice.signIn',
        'Google does not let you sign in inside Bloom. You can go on watching without an account.'
      )
    case 'not-loaded':
      return t('player.notice.notLoaded', 'YouTube did not open. Check your connection.')
    case 'stopped':
      return t('player.notice.stopped', 'The page of YouTube stopped.')
  }
}

function Notice({ notice }: { notice: PlayerNotice }): React.JSX.Element {
  const t = useTranslate()
  const { video } = usePlayer()
  const refused = notice === 'sign-in-refused'
  return (
    <div
      role="status"
      className="flex shrink-0 items-start gap-2 border-t border-border px-3 py-2 text-xs"
    >
      <p className="min-w-0 flex-1">{noticeWords(notice, t)}</p>
      {video ? (
        <Button
          variant="outline"
          size="xs"
          onClick={() => {
            void playInPlayer(video.url, video.at)
          }}
        >
          {refused
            ? t('player.notice.back', 'Back to the video')
            : t('player.notice.again', 'Try again')}
        </Button>
      ) : null}
    </div>
  )
}

function ChooseButton(): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const label = t('player.chooseOther', 'Choose something else')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost-muted" size="icon-xs" aria-label={label} title={label}>
          <ListVideo className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="flex flex-col items-start gap-2 p-3 *:[form]:w-full">
          <PlayerChoose onDone={() => setOpen(false)} />
          <Button
            variant="ghost-muted"
            size="xs"
            className="-ml-2 h-7"
            onClick={() => {
              setOpen(false)
              closePlayerPage(true)
            }}
          >
            {t('player.close', 'Close this video')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** The empty place in the panel over which PlayerPageHost draws the page. */
function PagePlace(): React.JSX.Element {
  useLayoutEffect(() => offerPlayerPlace('panel'), [])
  return <div data-player-place="panel" className="min-h-0 flex-1 bg-muted" />
}

export default function PlayerPanel({ side }: { side: 'left' | 'right' }): React.JSX.Element {
  const t = useTranslate()
  const root = useRef<HTMLElement>(null)
  const contentId = useId()
  const { video, open, page, large } = usePlayer()
  const title = usePlayerTitle()
  const wantsFold = useAppStoreKey('collapsedGroups', (groups) =>
    groups.has(PLAYER_PANEL_GROUP_KEY)
  )
  const showsPage = open && !large
  const chosen = video !== null || open
  const body = useRef<HTMLDivElement>(null)
  const notice = page?.notice ?? null
  const noticeHeight = (): number =>
    body.current?.querySelector<HTMLElement>('[role=status]')?.offsetHeight ?? 0
  const toggleFold = (): void => appStoreActions.toggleCollapsedGroup(PLAYER_PANEL_GROUP_KEY)
  const {
    shut,
    canOpen,
    column,
    open: makeRoom
  } = usePanelHeight(root, {
    id: 'player',
    folded: wantsFold,
    least: showsPage ? PLAYER_MIN_PAGE + AROUND_PAGE : 0,
    // Without its page it is as high as its controls.
    fixed: !showsPage,
    // The lists and the other panels go first in a low window; the person's own fold stays what it was.
    yields: true,
    shows: `${notice} ${chosen} ${large}`,
    auto: ({ width }) =>
      showsPage
        ? defaultPageHeight(width - 2) + AROUND_PAGE + noticeHeight()
        : (body.current?.offsetHeight ?? 0) + HEADER,
    watch: () => body.current,
    fold: toggleFold
  })
  const squeezed = shut === 'squeezed'
  const folded = wantsFold || shut !== null
  const largeLabel = large
    ? t('player.makeSmall', 'Back to the panel')
    : t('player.makeLarge', 'Show large')
  return (
    <section
      ref={root}
      data-look-panel=""
      data-player-panel={side}
      data-height-panel={folded ? 'folded' : 'open'}
      aria-label={t('player.title', 'Player')}
      className="relative flex w-0 min-w-full shrink-0 flex-col"
    >
      <PanelHeightHandle id="player" column={column} label={t('player.title', 'Player')} />
      <h2 className="relative h-(--app-header-height) shrink-0 text-[13px] font-semibold">
        <button
          type="button"
          data-player-fold=""
          aria-expanded={!folded}
          aria-controls={contentId}
          aria-disabled={squeezed && !canOpen}
          aria-label={
            chosen ? `${t('player.title', 'Player')}, ${title}` : t('player.title', 'Player')
          }
          title={squeezed && !canOpen ? tooLow(t) : undefined}
          className={cn(
            'absolute inset-0 flex items-center rounded-t-[inherit] border-b px-3 outline-none transition-[border-color] duration-[260ms] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none',
            folded ? 'border-transparent' : 'border-border'
          )}
          onClick={() => {
            if (!squeezed) {
              toggleFold()
            } else if (canOpen) {
              makeRoom()
            }
          }}
        >
          <ChevronDown
            aria-hidden
            className={cn(
              'mr-0.5 ml-auto size-3 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              folded && '-rotate-90'
            )}
          />
        </button>
        <div className="pointer-events-none relative flex size-full items-center gap-2 pr-8 pl-3 *:[button]:pointer-events-auto">
          {folded && chosen ? (
            <>
              <PlayPauseButton className="-mx-1" />
              <span className="min-w-0 flex-1 truncate text-xs font-normal">{title}</span>
              <NextButton />
            </>
          ) : (
            <>
              <SquarePlay className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t('player.title', 'Player')}</span>
            </>
          )}
          <span className="flex shrink-0 items-center gap-1 *:[button]:pointer-events-auto">
            {open && (!folded || squeezed || large) ? (
              <PlayerButton label={largeLabel} onClick={() => setPlayerLarge(!large)}>
                <Maximize2 className="size-3.5" />
              </PlayerButton>
            ) : null}
            {chosen && !folded ? <ChooseButton /> : null}
          </span>
        </div>
        {folded && chosen ? (
          <div className="absolute inset-x-3 bottom-0">
            <PlayerProgress />
          </div>
        ) : null}
      </h2>
      <div data-height-clip="">
        <div
          ref={body}
          id={contentId}
          inert={folded}
          data-height-body={showsPage ? '' : undefined}
          className="flex flex-col"
        >
          {showsPage && !folded ? <PagePlace /> : null}
          {open && large ? (
            <p className="px-3 py-3 text-xs text-muted-foreground">
              {t('player.isLarge', 'Shown large over the chat.')}
            </p>
          ) : null}
          {page?.notice ? <Notice notice={page.notice} /> : null}
          {chosen ? (
            <>
              <PlayerProgress />
              <div className="flex h-9 shrink-0 items-center gap-2 pr-2 pl-3">
                <PlayPauseButton className="-mx-1" />
                <span title={title} className="min-w-0 flex-1 truncate text-xs">
                  {title}
                </span>
                {/* Stands ready after a restart: nothing of YouTube is there until Play. */}
                {!open && video && video.at >= 1 ? (
                  <span className="mr-1 shrink-0 text-xs text-muted-foreground tabular-nums">
                    {clock(video.at)}
                  </span>
                ) : null}
                <NextButton />
              </div>
            </>
          ) : (
            <div className="p-3">
              <PlayerChoose />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
