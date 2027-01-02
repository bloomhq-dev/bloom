import { LINE_PX } from './chat-seen'

const LINE = '[data-left-off-line]'

function leftOffLineIn(scroller: HTMLElement | null): HTMLElement | null {
  return scroller?.querySelector<HTMLElement>(LINE) ?? null
}

/** The scroll offset that brings the line to the top. */
export function leftOffLineOffset(scroller: HTMLElement | null): number | null {
  const line = leftOffLineIn(scroller)
  return scroller && line
    ? Math.max(
        0,
        Math.round(
          scroller.scrollTop +
            line.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top
        )
      )
    : null
}

function textOf(root: ParentNode | null, messageId: string): Element | null {
  return root?.querySelector(`[data-native-chat-find-entry="${CSS.escape(messageId)}"]`) ?? null
}

/** How many paragraphs, lists and code blocks of an answer end before a point, `into` pixels below the top of `row`. */
export function leftOffBlocksBefore(
  root: ParentNode | null,
  messageId: string,
  row: Element,
  into: number
): number {
  const edge = row.getBoundingClientRect().top + into + LINE_PX / 2
  const blocks = [...(textOf(root, messageId)?.children ?? [])]
  const after = blocks.findIndex((block) => block.getBoundingClientRect().bottom > edge)
  return after === -1 ? 0 : after
}

/** Where a row stands, from the top of the view. */
export function boxInView(
  scroller: HTMLElement | null,
  element: Element | null | undefined
): { top: number; height: number } | null {
  if (!scroller || !element) {
    return null
  }
  const { top, height } = element.getBoundingClientRect()
  return { top: top - scroller.getBoundingClientRect().top, height }
}
