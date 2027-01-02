// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatPlaceNews, ChatPlaceView, ChatThing } from './chat-place-keeper'
import { readChatSeen } from './chat-seen'

// The place a person goes back to is written down only once, so a wrong moment loses it for good.

const ROW = 100
const VIEW = 500
const MINUTE = 60_000

/** A chat of rows of 100 pixels, of which five are in view. What there was, is a number of rows. */
async function openBloom() {
  vi.resetModules()
  const store = await import('@/attention/chat-left-off')
  const { createChatPlaceKeeper } = await import('./chat-place-keeper')
  function open(chat: string, count: number, top?: number) {
    const keeper = createChatPlaceKeeper<number>(chat)
    const heights = Array.from({ length: count }, () => ROW)
    let writes = false
    let ready = true
    let news: ChatPlaceNews = { pin: null, below: 0 }
    const topOf = (row: number): number => heights.slice(0, row).reduce((sum, px) => sum + px, 0)
    const end = (): number => Math.max(0, topOf(heights.length) - VIEW)
    let at = top ?? end()
    let follows = top === undefined
    const show = (): void => {
      const things = heights.map((height, row): ChatThing => ({
        key: `r${row}`,
        row,
        order: row,
        own: false,
        running: writes && row === heights.length - 1,
        size: () => height
      }))
      const first = heights.findIndex((_, row) => topOf(row + 1) > at)
      const last = heights.findLastIndex((_, row) => topOf(row) < at + VIEW)
      const view: ChatPlaceView<number> = {
        ready,
        atEnd: at >= end(),
        readSeen: (stored) =>
          readChatSeen(stored, (base) => (typeof base === 'number' ? base : null)),
        things: () => things,
        base: () => heights.length,
        isFresh: (base) => (thing) => thing.row >= base,
        reaches: () => true,
        isLoaded: () => true,
        rows: { first, last },
        box: ({ row }) => ({ top: topOf(row) - at, height: heights[row]! }),
        lineAt: (thing) => thing.key,
        count: (list) => list.length,
        height: () => VIEW,
        place: () => ({ messageId: 'top', offset: at }),
        onReadThrough: () => {},
        onNews: (next) => {
          news = next
        }
      }
      keeper.show(view)
    }
    const moved = (): void => {
      if (follows) {
        at = end()
      }
      show()
      keeper.scrolled()
    }
    const scrollTo = (to: number): void => {
      at = Math.min(Math.max(0, to), end())
      follows = at === end()
      show()
      keeper.scrolled()
    }
    show()
    vi.advanceTimersByTime(700)
    return {
      keeper,
      mark: () => store.readChatMark(chat),
      /** `9:12`, the time they were there, `3 new`, or nothing. */
      pin(): string | null {
        vi.advanceTimersByTime(200)
        const { pin } = news
        return pin && (pin.kind === 'here' ? clock(pin.at) : `${pin.count} new`)
      },
      count: () => news.pin?.count,
      below: () => news.below,
      /** New rows come, and the chat follows its end. */
      comes(more: number): void {
        for (let row = 0; row < more; row += 1) {
          heights.push(ROW)
          moved()
          vi.advanceTimersByTime(200)
        }
      },
      grows(px: number): void {
        writes = true
        heights.push((heights.pop() ?? 0) + px)
        moved()
        vi.advanceTimersByTime(200)
      },
      touch: () => keeper.touch(),
      /** With the wheel, a little at a time. */
      wheelTo(to: number): void {
        const down = to > at
        while (at !== Math.min(to, end())) {
          keeper.act()
          scrollTo(down ? Math.min(to, at + 80) : Math.max(to, at - 80))
          vi.advanceTimersByTime(100)
        }
        vi.advanceTimersByTime(700)
      },
      jumpToEnd(): void {
        keeper.act()
        scrollTo(end())
        vi.advanceTimersByTime(700)
      },
      writes(): void {
        keeper.act()
        vi.advanceTimersByTime(700)
      },
      clickPin(): void {
        keeper.aim()
        const mark = store.readChatMark(chat)?.mark
        scrollTo(topOf(Number(mark?.key.slice(1))) + (mark?.from ?? 0))
        keeper.went()
        vi.advanceTimersByTime(700)
      },
      hide(): void {
        keeper.leave()
        ready = false
        show()
      },
      comesUnseen(more: number): void {
        heights.push(...Array.from({ length: more }, () => ROW))
      },
      showAgain(): void {
        ready = true
        moved()
        vi.advanceTimersByTime(200)
      },
      top: () => at
    }
  }
  return { store, open }
}

const clock = (at: number): string => {
  const date = new Date(at)
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
}
const wait = (minutes: number): void => {
  vi.advanceTimersByTime(minutes * MINUTE)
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

  describe('follows them', () => {
    it('when they read half and leave', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      wait(5)
      chat.comes(30)
      expect(chat.pin()).toBe('9:12')
      chat.clickPin()
      chat.wheelTo(2500)
      expect(chat.pin()).toBeNull()
      wait(20)
      chat.comes(5)
      // Their place is on screen; the rest waits below.
      expect(chat.pin()).toBeNull()
      expect(chat.below()).toBe(15)
      chat.jumpToEnd()
      expect(chat.pin()).toBe('10 new')
      chat.clickPin()
      expect(chat.top()).toBe(3000)
      expect(chat.pin()).toBeNull()
    })

    it('when they scroll up to look something up, come back and leave', async () => {
      const chat = (await openBloom()).open('a', 40)
      chat.touch()
      wait(5)
      chat.comes(30)
      expect(chat.pin()).toBe('9:12')
      wait(13)
      // Not as far as the line.
      chat.wheelTo(5200)
      expect(chat.pin()).toBe('12 new')
      chat.wheelTo(Infinity)
      expect(chat.pin()).toBe('12 new')
      wait(30)
      chat.comes(8)
      expect(chat.pin()).toBe('9:30')
      expect(chat.count()).toBe(8)
    })

    it('when they jump to the end, write and leave', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      wait(5)
      chat.comes(30)
      wait(20)
      chat.jumpToEnd()
      // What they jumped over they never saw: no time of long ago.
      expect(chat.pin()).toBe('25 new')
      wait(2)
      chat.writes()
      expect(chat.pin()).toBe('25 new')
      wait(60)
      chat.comes(7)
      expect(chat.pin()).toBe('9:39')
      expect(chat.count()).toBe(7)
      chat.clickPin()
      expect(chat.top()).toBe(4000)
    })

    it('when they read everything in two goes', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      wait(5)
      chat.comes(30)
      chat.clickPin()
      chat.wheelTo(2000)
      wait(30)
      chat.wheelTo(Infinity)
      expect(chat.pin()).toBeNull()
      expect(chat.mark()?.done).toBe(true)
      wait(1)
      chat.comes(6)
      expect(chat.pin()).toBe('9:47')
    })

    it('when they read a long answer that grows', async () => {
      const chat = (await openBloom()).open('a', 10)
      for (let turn = 0; turn < 60; turn += 1) {
        chat.touch()
        for (let second = 0; second < 8; second += 1) {
          chat.grows(20)
          vi.advanceTimersByTime(800)
        }
        expect(chat.pin()).toBeNull()
      }
      chat.touch()
      const left = clock(Date.now())
      wait(1)
      for (let part = 0; part < 20; part += 1) {
        chat.grows(40)
      }
      expect(chat.pin()).toBe(left)
      // The line stands in the answer, where it was when they left.
      expect(chat.mark()?.mark).toMatchObject({ key: 'r9', from: 100 + 60 * 8 * 20 })
    })

    it('when Bloom starts again halfway', async () => {
      const first = (await openBloom()).open('a', 10)
      first.touch()
      wait(5)
      first.comes(30)
      wait(10)
      first.clickPin()
      first.wheelTo(2500)
      const { top } = first
      // No word of closing: the place is written down by itself.
      vi.advanceTimersByTime(10_000)
      const again = (await openBloom()).open('a', 45, top())
      expect(again.pin()).toBeNull()
      expect(again.below()).toBe(15)
      again.jumpToEnd()
      expect(again.pin()).toBe('10 new')
    })

    it('when they come back after two hours', async () => {
      const chat = (await openBloom()).open('a', 10)
      wait(3)
      chat.writes()
      wait(120)
      chat.comes(60)
      expect(chat.pin()).toBe('9:15')
      expect(chat.count()).toBe(60)
      chat.writes()
      expect(chat.pin()).toBe('55 new')
      wait(10)
      chat.comes(6)
      expect(chat.pin()).toBe('11:15')
    })

    it('when they read slowly and scroll once a minute', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      for (let minute = 0; minute < 5; minute += 1) {
        for (let row = 0; row < 8; row += 1) {
          chat.comes(1)
          vi.advanceTimersByTime(6800)
        }
        chat.wheelTo(chat.top() - 80)
        chat.wheelTo(Infinity)
        expect(chat.pin()).toBeNull()
      }
      const left = clock(Date.now())
      wait(3)
      chat.comes(8)
      expect(chat.pin()).toBe(left)
      expect(chat.count()).toBe(8)
    })

    it('when they read the last screen for a minute and press another chat', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.writes()
      for (let row = 0; row < 8; row += 1) {
        chat.comes(1)
        vi.advanceTimersByTime(2500)
      }
      wait(1)
      chat.keeper.pressedElsewhere()
      chat.hide()
      chat.showAgain()
      expect(chat.pin()).toBeNull()
      // Two minutes later nobody was there.
      chat.comes(8)
      wait(2.1)
      chat.keeper.pressedElsewhere()
      expect(chat.pin()).toBe('9:13')
    })

    it('when they read what is new in any order', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      wait(5)
      chat.comes(20)
      chat.wheelTo(1800)
      chat.jumpToEnd()
      expect(chat.pin()).toBe('8 new')
      chat.wheelTo(1000)
      expect(chat.pin()).toBeNull()
      chat.jumpToEnd()
      expect(chat.pin()).toBeNull()
      expect(chat.mark()?.done).toBe(true)
    })
  })

  describe('stays', () => {
    it.each([
      ['half a minute', 30_000],
      ['a minute', 60_000],
      ['three minutes', 180_000]
    ])('after %s without a touch, also when the mouse moves again', async (_name, ms) => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      vi.advanceTimersByTime(ms)
      // Five rows fill the view: their place is still at its top.
      chat.comes(5)
      expect(chat.pin()).toBeNull()
      chat.comes(7)
      expect(chat.pin()).toBe('9:12')
      wait(3)
      for (let move = 0; move < 20; move += 1) {
        chat.touch()
        vi.advanceTimersByTime(300)
      }
      expect(chat.pin()).toBe('9:12')
      expect(chat.mark()?.mark).toMatchObject({ key: 'r10', from: 0 })
    })

    it('after a short look away, until they go on', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      chat.comes(20)
      wait(0.1)
      chat.touch()
      expect(chat.pin()).toBe('9:12')
      wait(0.5)
      chat.touch()
      chat.writes()
      // All but what came as they left, and what is in view now.
      expect(chat.pin()).toBe('12 new')
    })

    it('behind another app, though the end is on screen and they are soon back', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      chat.keeper.away()
      chat.comes(20)
      vi.advanceTimersByTime(5000)
      chat.touch()
      vi.advanceTimersByTime(700)
      expect(chat.pin()).toBe('9:12')
      // On screen with nobody there: only what is in view now was seen.
      expect(chat.count()).toBe(15)
    })

    it('behind another chat or a dark screen, where nothing is drawn', async () => {
      const chat = (await openBloom()).open('a', 10)
      chat.touch()
      chat.hide()
      chat.comesUnseen(40)
      wait(60)
      expect(chat.mark()).toBeNull()
      chat.showAgain()
      chat.touch()
      expect(chat.pin()).toBe('9:12')
    })

    it('for each chat of a split by itself', async () => {
      const { open } = await openBloom()
      const left = open('a', 10)
      const right = open('b', 10)
      for (let turn = 0; turn < 5; turn += 1) {
        left.comes(3)
        right.comes(3)
        right.touch()
      }
      expect(left.pin()).toBe('9:12')
      expect(right.pin()).toBeNull()
    })

    it('over a start of Bloom', async () => {
      const first = (await openBloom()).open('a', 10)
      first.touch()
      wait(5)
      first.comes(20)
      vi.advanceTimersByTime(10_000)
      wait(60)
      const again = (await openBloom()).open('a', 40)
      expect(again.pin()).toBe('9:12')
      expect(again.count()).toBe(30)
      expect(again.mark()?.mark.key).toBe('r10')
    })
  })

  it('gives no pin to who touches the chat while it goes on', async () => {
    const chat = (await openBloom()).open('a', 10)
    for (let turn = 0; turn < 10; turn += 1) {
      chat.comes(4)
      chat.touch()
      vi.advanceTimersByTime(4000)
      expect(chat.pin()).toBeNull()
    }
    expect(chat.mark()).toBeNull()
  })

  it('goes with its cross, and what was closed is not new again', async () => {
    const chat = (await openBloom()).open('a', 10)
    chat.touch()
    chat.comes(20)
    wait(5)
    chat.keeper.close()
    expect(chat.pin()).toBeNull()
    expect(chat.mark()).toBeNull()
    chat.comes(7)
    expect(chat.pin()).toBe('9:17')
    expect(chat.count()).toBe(7)
  })

  it('reads what Bloom kept before this, and nothing broken', () => {
    const base = (value: unknown) => (typeof value === 'number' ? value : null)
    expect(readChatSeen({ base: 3, open: [{ key: 'a' }, null] }, base)).toEqual({
      base: 3,
      open: []
    })
    expect(readChatSeen({ base: 'x', open: [] }, base)).toBeNull()
    expect(readChatSeen('no', base)).toBeNull()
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
    expect(chat.pin()).toBe('9:12')
  })
})
