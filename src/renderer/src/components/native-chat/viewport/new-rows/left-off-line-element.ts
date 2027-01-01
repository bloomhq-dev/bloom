const LINE = '[data-left-off-line]'

/** The line drawn among the rows, not the copy that stands at the top. */
export function leftOffLineIn(scroller: HTMLElement | null): HTMLElement | null {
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
