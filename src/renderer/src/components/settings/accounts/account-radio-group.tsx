import type { KeyboardEvent, ReactNode } from 'react'

const STEP: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1
}

/** Arrow keys go from account to account; only Space or Enter puts one in use, because a switch does more than mark a choice. */
function moveBetweenAccounts(event: KeyboardEvent<HTMLDivElement>): void {
  const step = STEP[event.key]
  const from = event.target
  if (!step || !(from instanceof HTMLElement) || from.getAttribute('role') !== 'radio') {
    return
  }
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')]
  const next = radios[(radios.indexOf(from) + step + radios.length) % radios.length]
  event.preventDefault()
  next?.focus()
}

/** The accounts of one provider, of which one is in use. */
export function AccountRadioGroup({
  label,
  children
}: {
  label: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-settings-search-title={label}
      className="@container"
      onKeyDown={moveBetweenAccounts}
    >
      {children}
    </div>
  )
}
