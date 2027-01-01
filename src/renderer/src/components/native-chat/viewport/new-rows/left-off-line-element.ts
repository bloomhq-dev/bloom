import type { PlaceInView } from './chat-place-keeper'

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

/** The paragraphs, lists and code of a growing answer that stand complete: all but the last. */
export function leftOffBlocksIn(root: ParentNode | null, messageId: string): number {
  return Math.max(0, (textOf(root, messageId)?.childElementCount ?? 0) - 1)
}

/** A little of it may be over the edge: a place that just left is not worth a pin. */
const EDGE_PX = 8

/** Where a point of the chat stands, `into` pixels below the top of `element`. */
export function placeInView(
  scroller: HTMLElement | null,
  element: Element | null | undefined,
  into = 0
): PlaceInView | null {
  if (!scroller || !element) {
    return null
  }
  const box = element.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const top = box.top + Math.min(into, box.height) - view.top
  return top < -EDGE_PX ? 'above' : top < view.height ? 'inside' : 'below'
}

/** A line that is not drawn belongs to rows from before the loaded ones. */
export function leftOffLinePlace(scroller: HTMLElement | null): PlaceInView {
  return placeInView(scroller, leftOffLineIn(scroller)) ?? 'above'
}

export function leftOffBlock(
  root: ParentNode | null,
  messageId: string,
  block: number
): Element | null {
  return textOf(root, messageId)?.children[block] ?? null
}
