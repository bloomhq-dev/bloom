const focus = (within: HTMLElement | null, selector: string): boolean => {
  const found = within?.querySelector<HTMLElement>(selector)
  found?.focus({ preventScroll: true })
  return Boolean(found)
}

/** Where the keyboard starts: the step in use, else the search of the models. False without either. */
export const focusCareMenu = (content: HTMLElement): boolean =>
  focus(content, '[data-care-step][aria-pressed="true"]:not(:disabled)') ||
  focus(content, '[cmdk-input]')

/** From the steps to the search beside them. */
export const focusModelSearch = (from: HTMLElement): boolean =>
  focus(from.closest<HTMLElement>('[role="dialog"]'), '[cmdk-input]')
