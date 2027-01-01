/** The first time, the model list takes the place of its loading version this soon. */
const SETTLE_MS = 3_000

/** Where the keyboard starts: the step in use, or the search of the model list. False without such a place. */
export function focusCarePage(content: HTMLElement, steps: boolean): boolean {
  const first = content.querySelector<HTMLElement>(
    steps ? '[aria-pressed="true"]:not(:disabled)' : '[cmdk-input]'
  )
  first?.focus({ preventScroll: true })
  return first !== null
}

/** After a turn of the page: the button that was pressed is gone and took the focus along. */
export function keepFocusOnCarePage(content: HTMLElement, steps: boolean): void {
  focusCarePage(content, steps)
  // Only a focus that got lost comes back, never one the person moved.
  const settling = new MutationObserver(() => {
    const { activeElement } = document
    if (activeElement === document.body || activeElement === content) {
      focusCarePage(content, steps)
    }
  })
  settling.observe(content, { childList: true, subtree: true })
  setTimeout(() => settling.disconnect(), SETTLE_MS)
}
