import type { KeyboardEvent } from 'react'

const LINES = '[data-computer-line], [data-computer-part]'

/** Up and down go over the computers and what stands under the open one; right opens, left closes. */
export function moveBetweenComputerLines(event: KeyboardEvent<HTMLElement>): void {
  const { target, currentTarget, key } = event
  if (!(target instanceof HTMLElement) || event.defaultPrevented) {
    return
  }
  const line = target.closest<HTMLElement>('[data-computer-line]')
  const isOpen = line?.getAttribute('aria-expanded') === 'true'
  if ((key === 'ArrowRight' && line && !isOpen) || (key === 'ArrowLeft' && line && isOpen)) {
    event.preventDefault()
    line.click()
    return
  }
  const lines = [...currentTarget.querySelectorAll<HTMLElement>(LINES)]
  const at = lines.indexOf(target)
  if (at === -1) {
    return
  }
  const next =
    key === 'ArrowDown'
      ? lines[at + 1]
      : key === 'ArrowUp'
        ? lines[at - 1]
        : key === 'Home'
          ? lines[0]
          : key === 'End'
            ? lines.at(-1)
            : key === 'ArrowLeft'
              ? lines.findLast(
                  (entry, index) => index < at && entry.matches('[data-computer-line]')
                )
              : null
  if (next) {
    event.preventDefault()
    next.focus()
  }
}

/** Down from the popover itself, where the focus is after opening, or from its tabs goes into the list. */
export function focusFirstComputer(event: KeyboardEvent<HTMLElement>): void {
  const { target, currentTarget, key } = event
  const isAbove =
    target === currentTarget || (target instanceof Element && target.closest('[role="tablist"]'))
  const first =
    key === 'ArrowDown' && isAbove
      ? currentTarget.querySelector<HTMLElement>('[data-computer-line]')
      : null
  if (first) {
    event.preventDefault()
    first.focus()
  }
}
