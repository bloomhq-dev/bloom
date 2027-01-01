// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LEFT_OFF_LEAVES_MS, LEFT_OFF_LINGERS_MS } from './use-chat-left-off'

const presence = vi.hoisted(() => ({ now: { present: true, absences: 0 } }))
vi.mock('@/lib/window-activity/reader-presence', () => ({
  useReaderPresence: (enabled: boolean) =>
    enabled ? presence.now : { present: false, absences: 0 }
}))

/** A chat of numbered rows, of which `fits` stand in view at once. */
async function openBloom() {
  vi.resetModules()
  const store = await import('@/attention/chat-left-off')
  const { useChatLeftOffMark, useChatLeftOffReader } = await import('./use-chat-left-off')
  type Chat = {
    chat: string
    shown: boolean
    rows: number
    atEnd: boolean
    ready?: boolean
    oldest?: number
  }
  const first: Chat = { chat: 'a', shown: true, rows: 5, atEnd: true }
  const loadEarlier = vi.fn(async () => true)
  const stand = vi.fn(() => true)
  const letGo = vi.fn()
  const view = renderHook(
    ({ chat, shown, rows, atEnd, ready = true, oldest = 0 }: Chat) => {
      const left = useChatLeftOffMark(chat, shown)
      const stored = left.mark?.seen
      const seen = typeof stored === 'number' ? stored : undefined
      const reader = useChatLeftOffReader<number>(left, {
        chat,
        hasNews: seen !== undefined && rows > seen,
        ready,
        reaches: seen === undefined || oldest <= seen,
        loadEarlier,
        atEnd,
        seenAll: () => rows,
        seenSoFar: () => rows - 2,
        place: () => ({ messageId: 'top', offset: 3 }),
        stand,
        letGo,
        follow: () => {}
      })
      return { ...left, ...reader }
    },
    { initialProps: first }
  )
  let props = first
  const set = (next: Partial<typeof props>): void => {
    props = { ...props, ...next }
    act(() => view.rerender(props))
  }
  const away = (present: boolean): void => {
    presence.now = { present, absences: presence.now.absences + (present ? 0 : 1) }
    set({})
  }
  return {
    store,
    view,
    set,
    away,
    loadEarlier,
    stand,
    letGo,
    mark: () => store.readChatLeftOff(props.chat)
  }
}

describe('where the reader left a chat', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T09:12:00'))
    localStorage.clear()
    presence.now = { present: true, absences: 0 }
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('marks the place on leaving, holds the view, and reads the chat only at the end', async () => {
    const { view, store, set, away, stand, letGo, mark } = await openBloom()
    expect(view.result.current.holds()).toBe(false)
    away(false)
    expect(mark()).toEqual({ at: Date.parse('2027-01-01T09:12:00'), seen: 5 })
    expect(view.result.current.holds()).toBe(true)
    expect(store.chatIsLeft('a')).toBe(true)
    set({ rows: 9, atEnd: false })
    vi.setSystemTime(new Date('2027-01-01T09:40:00'))
    away(true)
    expect(stand).toHaveBeenCalled()
    // Late pictures above it must not move the line, so it is held until they scroll.
    expect(view.result.current.holds()).toBe(true)
    act(() => view.result.current.noteReaderScroll())
    expect(letGo).toHaveBeenCalledTimes(1)
    expect(view.result.current.holds()).toBe(false)
    expect(store.chatHasUnseen('a')).toBe(true)
    expect(store.chatIsLeft('a')).toBe(false)

    set({ atEnd: true })
    act(() => vi.advanceTimersByTime(600))
    expect(store.chatHasUnseen('a')).toBe(false)
    expect(mark()?.seen).toBe(5)
    act(() => vi.advanceTimersByTime(LEFT_OFF_LINGERS_MS - 600))
    expect(view.result.current.leaving).toBe(true)
    act(() => vi.advanceTimersByTime(LEFT_OFF_LEAVES_MS))
    expect(mark()).toBeNull()
    expect(view.result.current.leaving).toBe(false)
  })

  it('takes the mark away when nothing came', async () => {
    const { away, mark } = await openBloom()
    away(false)
    away(true)
    expect(mark()).toBeNull()
  })

  it('keeps the line when they only pass by, and moves it when they read on', async () => {
    const { view, set, away, mark } = await openBloom()
    away(false)
    set({ rows: 20, atEnd: false })
    away(true)
    away(false)
    expect(mark()?.seen).toBe(5)
    away(true)
    act(() => view.result.current.noteReaderScroll())
    vi.setSystemTime(new Date('2027-01-01T10:00:00'))
    away(false)
    expect(mark()).toEqual({
      at: Date.parse('2027-01-01T10:00:00'),
      seen: 18,
      place: { messageId: 'top', offset: 3 }
    })
  })

  it('keeps a place for each chat, over a switch and a restart', async () => {
    const first = await openBloom()
    first.set({ chat: 'b', rows: 3 })
    expect(first.store.readChatLeftOff('a')?.seen).toBe(5)
    // Closed while the chat was in front: what was on screen counts, not what the server did since.
    window.dispatchEvent(new Event('pagehide'))
    cleanup()
    const second = await openBloom()
    expect(second.store.readChatLeftOff('b')?.seen).toBe(3)
    second.set({ chat: 'b', rows: 30, atEnd: false })
    expect(second.mark()?.seen).toBe(3)
    expect(second.store.chatHasUnseen('b')).toBe(true)
  })

  it('knows the last thing on screen after a stop without a word', async () => {
    const first = await openBloom()
    first.set({ rows: 8 })
    act(() => vi.advanceTimersByTime(10_000))
    // Nothing is told when a program is ended.
    vi.resetModules()
    const store = await import('@/attention/chat-left-off')
    expect(store.readChatLeftOff('a')?.seen).toBe(8)
  })

  it('waits for the newest rows, and reads back to the place first', async () => {
    const { view, set, away, loadEarlier, mark } = await openBloom()
    let page = (_read: boolean): void => {}
    loadEarlier.mockImplementation(() => new Promise((resolve) => (page = resolve)))
    away(false)
    set({ ready: false })
    away(true)
    expect(view.result.current.here).toBe(false)
    expect(mark()?.seen).toBe(5)
    set({ ready: true, rows: 900, oldest: 600, atEnd: false })
    await act(async () => {})
    expect(loadEarlier).toHaveBeenCalled()
    expect(view.result.current.here).toBe(false)
    set({ oldest: 4 })
    await act(async () => page(true))
    expect(loadEarlier).toHaveBeenCalledTimes(1)
    expect(view.result.current.here).toBe(true)
  })

  it('places the news of a chat that was only hidden', async () => {
    const { view, set, stand, mark } = await openBloom()
    set({ shown: false })
    set({ shown: true, ready: false })
    expect(view.result.current.here).toBe(false)
    set({ ready: true, rows: 9, atEnd: false })
    expect(stand).toHaveBeenCalledTimes(1)
    expect(mark()?.seen).toBe(5)
  })

  it('ends with the person’s own message', async () => {
    const { view, set, away, mark } = await openBloom()
    away(false)
    set({ rows: 9, atEnd: false })
    away(true)
    act(() => view.result.current.dismiss())
    expect(mark()).toBeNull()
  })
})
