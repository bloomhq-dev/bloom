// A row of agents wider than the menu: the browsed one stays in view, and a fade shows there is more.
const FADE = 20

const markEdges = (row: HTMLElement): void => {
  const before = row.scrollLeft > 1
  const after = row.scrollLeft + row.clientWidth < row.scrollWidth - 1
  row.dataset.scrollFade = before && after ? 'both' : before ? 'start' : after ? 'end' : ''
}

export const revealAgentTab = (row: HTMLElement, tab: HTMLElement): void => {
  const start = tab.offsetLeft - FADE
  const end = tab.offsetLeft + tab.offsetWidth + FADE
  if (end > row.scrollLeft + row.clientWidth) {
    row.scrollLeft = end - row.clientWidth
  } else if (start < row.scrollLeft) {
    row.scrollLeft = start
  }
  markEdges(row)
}

export const bindAgentTabsScroll = (row: HTMLElement | null) => {
  if (!row) {
    return
  }
  const settle = (): void => {
    const selected = row.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    if (selected) {
      revealAgentTab(row, selected)
    }
    markEdges(row)
  }
  const onScroll = (): void => markEdges(row)
  // A mouse wheel only turns one way.
  const onWheel = (event: WheelEvent): void => {
    if (event.deltaX === 0 && row.scrollWidth > row.clientWidth) {
      event.preventDefault()
      row.scrollLeft += event.deltaY
    }
  }
  row.addEventListener('scroll', onScroll, { passive: true })
  row.addEventListener('wheel', onWheel)
  const resized = new ResizeObserver(settle)
  resized.observe(row)
  const tabs = new MutationObserver(settle)
  tabs.observe(row, { childList: true })
  return () => {
    resized.disconnect()
    tabs.disconnect()
    row.removeEventListener('scroll', onScroll)
    row.removeEventListener('wheel', onWheel)
  }
}
