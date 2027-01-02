// With two or more providers they stand in a list of their own, beside the row "Cloud machines".
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import {
  focusFirstSubmenuOptionWhenMounted,
  stepSubmenuOptionFocus
} from '@/components/new-workspace/run-target/submenu-option-focus'
import {
  pointerHeadsFor,
  useDelayedSubmenuClose
} from '@/components/new-workspace/run-target/use-delayed-submenu-close'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'

export type SideListOpenedBy = 'pointer' | 'keyboard' | null

/** How long the pointer may rest on another row before the list closes. */
const CLOSE_DELAY_MS = 200

export function CloudSideList({
  openedBy,
  onOpenedBy,
  row,
  role,
  tone,
  className,
  pointerIsComing,
  onReturnFocus,
  children
}: {
  openedBy: SideListOpenedBy
  onOpenedBy: (by: SideListOpenedBy) => void
  /** The row the list belongs to. */
  row: ReactNode
  role: 'group' | 'listbox'
  tone?: 'panel'
  className: string
  /** True while the pointer crosses other rows on its way to the list. */
  pointerIsComing?: RefObject<boolean>
  /** Where the keyboard goes when the list closes; the row itself without it. */
  onReturnFocus?: () => void
  children: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const rowRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const isOpen = openedBy !== null
  const close = (): void => {
    const hadFocus = listRef.current?.contains(document.activeElement)
    onOpenedBy(null)
    if (hadFocus) {
      if (onReturnFocus) {
        onReturnFocus()
      } else {
        rowRef.current?.querySelector<HTMLElement>('button')?.focus()
      }
    }
  }
  const { schedule, cancel } = useDelayedSubmenuClose(close, CLOSE_DELAY_MS)

  useEffect(() => {
    if (!isOpen) {
      return
    }
    let last: { x: number; y: number } | null = null
    const follow = (event: MouseEvent): void => {
      const at = { x: event.clientX, y: event.clientY }
      const list = listRef.current?.getBoundingClientRect()
      const isComing = Boolean(list && last && pointerHeadsFor(list, last, at))
      last = at
      const { target } = event
      const isOnOtherRow =
        target instanceof Node &&
        !rowRef.current?.contains(target) &&
        rowRef.current?.closest('[data-slot="popover-content"]')?.contains(target) === true
      if (pointerIsComing) {
        pointerIsComing.current = isComing && isOnOtherRow
      }
      if (isComing || !isOnOtherRow) {
        cancel()
      }
      if (isOnOtherRow) {
        schedule()
      }
    }
    document.addEventListener('mousemove', follow, true)
    return () => {
      document.removeEventListener('mousemove', follow, true)
      cancel()
      if (pointerIsComing) {
        pointerIsComing.current = false
      }
    }
  }, [isOpen, cancel, schedule, pointerIsComing])

  useEffect(
    () =>
      openedBy === 'keyboard'
        ? focusFirstSubmenuOptionWhenMounted(() => listRef.current)
        : undefined,
    [openedBy]
  )

  return (
    <Popover open={isOpen} onOpenChange={(next) => !next && close()}>
      <PopoverAnchor asChild>
        <div ref={rowRef} onMouseMove={() => !isOpen && onOpenedBy('pointer')}>
          {row}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        wheelScroll
        tone={tone}
        className={className}
        aria-label={t('cloudMachines.groupCloud', 'Cloud machines')}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (event.target instanceof Node && rowRef.current?.contains(event.target)) {
            event.preventDefault()
          }
        }}
        onEscapeKeyDown={(event) => {
          // One level back: the menu itself stays.
          event.preventDefault()
          event.stopPropagation()
          close()
        }}
      >
        <div
          ref={listRef}
          role={role}
          aria-label={t('cloudMachines.groupCloud', 'Cloud machines')}
          className="max-h-[min(26rem,var(--radix-popover-content-available-height))] overflow-y-auto p-1 scrollbar-sleek"
          onKeyDown={(event) => {
            // React brings keys from here to the menu too.
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              event.stopPropagation()
              stepSubmenuOptionFocus(event.currentTarget, event.key === 'ArrowDown' ? 1 : -1)
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              event.stopPropagation()
              if (event.key === 'ArrowLeft') {
                close()
              }
            }
          }}
        >
          {children}
        </div>
      </PopoverContent>
    </Popover>
  )
}
