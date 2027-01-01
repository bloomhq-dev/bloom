import { useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'
import { playerLink, playerVideoKey } from '#shared/player/player-links'
import type { PlayerPage } from '#shared/player/player-types'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store'
import { PLAYER_PANEL_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import { playerSide } from '#shared/player/player-settings'
import { windowLook } from '#shared/settings/blood-sidebar-layout'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'

/** What was chosen last. It outlives a restart, and then stands ready without its page. */
export type PlayerVideo = { url: string; title: string; at: number; duration: number | null }

export type PlayerState = {
  video: PlayerVideo | null
  /** Whether the page is there; until then nothing asks YouTube for anything. */
  open: boolean
  page: PlayerPage | null
  large: boolean
  /** Where the page shows; null while folded or on a page without its column. */
  place: 'panel' | 'large' | null
}

const VIDEO_KEY = 'bloom-player-video'

function readVideo(): PlayerVideo | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(VIDEO_KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null || !('url' in saved)) {
      return null
    }
    const { url, title, at, duration } = saved as Partial<PlayerVideo>
    const link = typeof url === 'string' ? playerLink(url) : null
    return link
      ? {
          url: link,
          title: typeof title === 'string' ? title : '',
          at: typeof at === 'number' && at > 0 ? at : 0,
          duration: typeof duration === 'number' ? duration : null
        }
      : null
  } catch {
    return null
  }
}

let state: PlayerState = { video: readVideo(), open: false, page: null, large: false, place: null }
const listeners = createListenerSet()

function update(next: Partial<PlayerState>): void {
  state = { ...state, ...next }
  listeners.notify()
}

function keep(video: PlayerVideo | null): void {
  try {
    if (video) {
      localStorage.setItem(VIDEO_KEY, JSON.stringify(video))
    } else {
      localStorage.removeItem(VIDEO_KEY)
    }
  } catch {
    // Only a restart would miss it.
  }
}

const read = (): PlayerState => state
export const usePlayer = (): PlayerState => useSyncExternalStore(listeners.subscribe, read, read)

/** YouTube puts its name, and a count of what is new, around a title. */
const videoTitle = (title: string): string =>
  title.replace(/^\(\d+\+?\)\s*/, '').replace(/\s+-\s+YouTube(?: Music)?$/, '')

export function setPlayerPage(page: PlayerPage | null): void {
  if (!page) {
    // Whether it is open is this window's own choice; an old page can end after the next was asked for.
    update({ page: null })
    return
  }
  // A last word of a page that was just closed would bring its video back.
  if (!state.open) {
    return
  }
  const url = playerLink(page.url)
  let { video } = state
  if (url && page.notice === null) {
    const same = video && playerVideoKey(video.url) === playerVideoKey(url) ? video : null
    video = {
      url,
      title: videoTitle(page.title) || same?.title || '',
      at: page.at ?? same?.at ?? 0,
      duration: page.duration ?? same?.duration ?? null
    }
    keep(video)
  }
  update({ page, video })
}

/** How often it was closed: what was asked for before that no longer opens. */
let closed = 0

/** False when the text is not an address of YouTube. */
export async function playInPlayer(text: string, at?: number): Promise<boolean> {
  const url = playerLink(text)
  const closedBefore = closed
  if (!url || !(await window.api.player.open({ url, ...(at ? { at } : {}) }))) {
    return false
  }
  if (closed !== closedBefore) {
    return true
  }
  if (state.video?.url !== url) {
    const video = { url, title: '', at: at ?? 0, duration: null }
    keep(video)
    update({ video })
  }
  update({ open: true })
  return true
}

/** From elsewhere in Bloom: the panel unfolds, so it is seen where the video went. */
export async function sendToPlayer(url: string, at?: number): Promise<boolean> {
  const sent = await playInPlayer(url, at)
  if (sent && useAppStore.getState().collapsedGroups.has(PLAYER_PANEL_GROUP_KEY)) {
    appStoreActions.toggleCollapsedGroup(PLAYER_PANEL_GROUP_KEY)
  }
  return sent
}

/** Only the main window has the player; PlayerSlot asks the same. */
export function playerShown(): boolean {
  const { settings } = useAppStore.getState()
  return isMainWindow() && windowLook(settings) === 'studio' && playerSide(settings) !== 'off'
}

export function pressPlayPause(): void {
  if (state.open) {
    void window.api.player.press(state.page?.playing ? 'pause' : 'play')
  } else if (state.video) {
    void playInPlayer(state.video.url, state.video.at)
  }
}

/** Takes the page away, and with it its memory and its sound. */
export function closePlayerPage(forget: boolean): void {
  closed += 1
  if (forget) {
    keep(null)
  }
  update({ open: false, page: null, large: false, ...(forget ? { video: null } : {}) })
}

export const setPlayerLarge = (large: boolean): void => update({ large })

const places = new Map<symbol, 'panel' | 'large'>()

/** Says where the page may show, until the returned stop runs; large wins. */
export function offerPlayerPlace(place: 'panel' | 'large'): () => void {
  const token = Symbol(place)
  const change = (): void => {
    const all = [...places.values()]
    const next = all.includes('large') ? 'large' : (all[0] ?? null)
    if (next !== state.place) {
      update({ place: next })
    }
  }
  places.set(token, place)
  change()
  return () => {
    places.delete(token)
    change()
  }
}
