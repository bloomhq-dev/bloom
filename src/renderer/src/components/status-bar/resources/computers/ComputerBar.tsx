import { cn } from '@/lib/class-names'
import type { ComputerNumber } from './computer-numbers'

export function ComputerBar({
  number,
  className
}: {
  number: ComputerNumber
  className?: string
}): React.JSX.Element {
  return (
    <span
      aria-hidden
      className={cn('block h-1 overflow-hidden rounded-full bg-foreground/10', className)}
    >
      <span
        className={cn(
          'block h-full rounded-full',
          number.isHigh ? 'bg-status-warning' : 'bg-muted-foreground/70'
        )}
        style={{ width: `${number.percent ?? 0}%` }}
      />
    </span>
  )
}
