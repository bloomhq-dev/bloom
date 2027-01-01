// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatPlaceView } from './chat-place-keeper'

// The place a person goes back to is written down only once, so a wrong moment loses it for good.

const ROW = 100
const VIEW = 500

/** A chat of rows of 100 pixels, of which five are in view. `seen` is a number of rows. */
async function openBloom() {
  vi.resetModules()
  const store = await import('@/attention/chat-left-off')
  const { createChatPlaceKeeper } = await import('./chat-place-keeper')
  function open(chat: string, rows: number) {
    const keeper = createChatPlaceKeeper<number>(chat)
    const at = { rows, top: Math.max(0, rows * ROW - VIEW), follows: true, ready: true }
    let pin = false
    const end = (): number => Math.max(0, at.rows * ROW - VIEW)
    const where = (row: number) => {
      const y = row * ROW - at.top
      return y < 0 ? 'above' : y < VIEW ? 'inside' : 'below'
    }
    const marked = (): number => {
      const seen = store.readChatMark(chat)?.mark.seen
      return typeof seen === 'number' ? seen : 0
    }
    const show = (): void => {
      const view: ChatPlaceView<number> = {
        ready: at.ready,
        atEnd: at.top >= end(),
        readSeen: (stored) => (typeof stored === 'number' ? stored : null),
        seenAll: () => {
          const now = at.rows
          return () => now
        },
        seenOn: (seen) => Math.max(seen, Math.floor((at.top + VIEW) / ROW)),
        seenAbove: (seen) => Math.max(seen, Math.floor(at.top / ROW)),
        firstNew: (seen) => (seen < at.rows ? where(seen) : null),
        line: () => where(marked()),
        scroller: () => ({ top: at.top, height: VIEW }),
        place: () => ({ messageId: 'top', offset: 3 }),
        onReadThrough: () => {},
        onPin: (shown) => {
          pin = shown
        }
      }
      keeper.show(view)
    }
    const scrollTo = (top: number): void => {
      at.top = Math.min(Math.max(0, top), end())
      at.follows = at.top === end()
      show()
      keeper.scrolled()
    }
    show()
    vi.advanceTimersByTime(200)
    return {
      keeper,
      pin: () => pin,
      mark: () => store.readChatMark(chat),
      /** New rows come, and the chat follows its end. */
      comes(rowsMore: number): void {
        for (let row = 0; row < rowsMore; row += 1) {
          at.rows += 1
          if (at.follows) {
            at.top = end()
          }
          show()
          keeper.scrolled()
          vi.advanceTimersByTime(200)
        }
      },
      touch: () => keeper.touch(),
      scrollTo(top: number): void {
        keeper.touch()
        scrollTo(top)
      },
      /** With the wheel, a little at a time. */
      wheelTo(top: number): void {
        const down = top > at.top
        while (at.top !== Math.min(top, end())) {
          keeper.touch()
          scrollTo(down ? Math.min(top, at.top + 80) : Math.max(top, at.top - 80))
        }
      },
      toEnd: () => {
        keeper.touch()
        scrollTo(end())
      },
      /** The view is drawn there, and the browser tells of the scroll a second later. */
      toEndOnSlowScreen(): void {
        keeper.touch()
        at.top = end()
        at.follows = true
        show()
        vi.advanceTimersByTime(1000)
        keeper.scrolled()
      },
      clickPin(): void {
        keeper.go()
        scrollTo(marked() * ROW)
      },
      hide(): void {
        keeper.leave()
        at.ready = false
        show()
      },
      comeWhileHidden(more: number): void {
        at.rows += more
      },
      showAgain(): void {
        at.ready = true
        if (at.follows) {
          at.top = end()
        }
        show()
        vi.advanceTimersByTime(200)
      }
    }
  }
  return { store, open }
}

describe('the place of the person in a chat', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T09:12:00'))
    localStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['half a minute', 30_000],
    ['a minute', 60_000],
    ['three minutes', 180_000]
  ])('is the last touch, after %s without one', async (_name, ms) => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    const touched = Date.now()
    vi.advanceTimersByTime(ms)
    // Five rows fill the view: their place is still at its top.
    chat.comes(5)
    expect(chat.pin()).toBe(false)
    chat.comes(1)
    expect(chat.pin()).toBe(true)
    expect(chat.mark()?.mark).toMatchObject({ at: touched, seen: 10 })
  })

  it('gives no pin to who touches the chat while it goes on', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    for (let turn = 0; turn < 10; turn += 1) {
      chat.comes(4)
      chat.touch()
    }
    expect(chat.pin()).toBe(false)
    expect(chat.mark()).toBeNull()
  })

  it('stands still when they come back, touch the mouse, type and send', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(20)
    chat.touch()
    vi.advanceTimersByTime(60_000)
    chat.touch()
    chat.comes(20)
    chat.toEnd()
    vi.advanceTimersByTime(600_000)
    expect(chat.pin()).toBe(true)
    expect(chat.mark()?.mark.seen).toBe(10)
  })

  it('goes when they read on from it to the end, and the line stays', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(20)
    chat.clickPin()
    expect(chat.pin()).toBe(false)
    vi.advanceTimersByTime(60_000)
    chat.wheelTo(2000)
    expect(chat.pin()).toBe(false)
    expect(chat.mark()?.done).toBe(false)
    chat.wheelTo(Infinity)
    vi.advanceTimersByTime(600)
    expect(chat.mark()).toMatchObject({ done: true, mark: { seen: 10 } })
    chat.comes(4)
    expect(chat.mark()?.mark.seen).toBe(10)
    // The next time it is a new place.
    chat.comes(4)
    expect(chat.pin()).toBe(true)
    expect(chat.mark()?.mark.seen).toBe(30)
  })

  it('goes when they scrolled up through it all, and down again', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(12)
    chat.wheelTo(1000)
    expect(chat.pin()).toBe(false)
    chat.wheelTo(Infinity)
    vi.advanceTimersByTime(600)
    expect(chat.mark()?.done).toBe(true)
  })

  it('comes back at the point they read to, when they jump to the end from there', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(30)
    chat.clickPin()
    chat.wheelTo(1500)
    chat.toEnd()
    expect(chat.pin()).toBe(true)
    expect(chat.mark()?.mark.seen).toBe(15)
    chat.clickPin()
    chat.toEnd()
    expect(chat.mark()?.mark.seen).toBe(15)
  })

  it('does not take a jump for reading when the scroll event comes late', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(30)
    chat.clickPin()
    chat.toEndOnSlowScreen()
    expect(chat.pin()).toBe(true)
    expect(chat.mark()?.done).toBe(false)
  })

  it('counts what comes below who scrolled up, and pins it when they jump over it', async () => {
    const { open } = await openBloom()
    const chat = open('a', 30)
    chat.scrollTo(500)
    chat.comes(20)
    expect(chat.mark()?.mark.seen).toBe(30)
    expect(chat.pin()).toBe(false)
    chat.toEnd()
    expect(chat.pin()).toBe(true)
  })

  it('goes with its cross, and what was closed is not new again', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(20)
    chat.keeper.close()
    expect(chat.pin()).toBe(false)
    chat.comes(5)
    expect(chat.mark()).toBeNull()
    chat.comes(1)
    expect(chat.mark()?.mark.seen).toBe(30)
  })

  it('waits behind another chat or a dark screen, where nothing is drawn', async () => {
    const { open } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.hide()
    chat.comeWhileHidden(40)
    vi.advanceTimersByTime(3_600_000)
    expect(chat.mark()).toBeNull()
    chat.showAgain()
    chat.touch()
    expect(chat.pin()).toBe(true)
    expect(chat.mark()?.mark).toMatchObject({ at: Date.parse('2027-01-01T09:12:00.200'), seen: 10 })
  })

  it('keeps its own place for each chat of a split', async () => {
    const { open } = await openBloom()
    const left = open('a', 10)
    const right = open('b', 10)
    for (let turn = 0; turn < 5; turn += 1) {
      left.comes(3)
      right.comes(3)
      right.touch()
    }
    expect(left.pin()).toBe(true)
    expect(left.mark()?.mark.seen).toBe(10)
    expect(right.pin()).toBe(false)
  })

  it('comes back after a restart, pinned or not, and after a stop without a word', async () => {
    const first = await openBloom()
    const pinned = first.open('a', 10)
    pinned.touch()
    pinned.comes(20)
    const read = first.open('b', 10)
    read.comes(3)
    read.touch()
    // No word of closing: the place is written down by itself.
    vi.advanceTimersByTime(10_000)
    const second = await openBloom()
    expect(second.open('a', 40).mark()?.mark.seen).toBe(10)
    const again = second.open('b', 33)
    expect(again.mark()?.mark.seen).toBe(13)
    expect(again.pin()).toBe(true)
    // All that came fits in the view.
    expect(second.open('b2', 10).mark()).toBeNull()
  })

  it('is read as a chat once its end was looked at, though the pin stays', async () => {
    const { open, store } = await openBloom()
    const chat = open('a', 10)
    chat.touch()
    chat.comes(20)
    expect(store.chatHasUnseen('a')).toBe(true)
    expect(store.chatIsLeft('a')).toBe(true)
    const gone = store.readChat('a')
    expect(store.chatIsLeft('a')).toBe(false)
    store.lookedAtChat('a')
    gone()
    expect(store.chatHasUnseen('a')).toBe(false)
    expect(chat.pin()).toBe(true)
  })
})
