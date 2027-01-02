import * as React from 'react'
import * as ProgressPrimitive from 'radix-ui/progress'

import { cn } from '@/lib/class-names'

function Progress({
  className,
  value,
  track = 'default',
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  /** `quiet`: an empty bar shows no accent, for a number that is often zero. */
  track?: 'default' | 'quiet'
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full',
        track === 'quiet' ? 'bg-secondary' : 'bg-primary/20',
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full w-full flex-1 bg-primary transition-all duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
