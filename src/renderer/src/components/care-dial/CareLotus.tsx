import type { CareStep } from '#shared/care-dial/care-dial'
import { cn } from '@/lib/class-names'

const SIDE = [
  {
    turn: 36,
    d: 'M24 37C15 24.85 16.8 15.4 24 10C31.2 15.4 33 24.85 24 37Z',
    className: 'opacity-70'
  },
  {
    turn: 66,
    d: 'M24 37C16 26.65 17.6 18.6 24 14C30.4 18.6 32 26.65 24 37Z',
    className: 'opacity-45'
  }
]
const PAIRS: Record<CareStep, number> = { light: 0, balanced: 1, thorough: 2 }

/** The step as a flower that opens further: one petal, three, five. */
export function CareLotus({
  step,
  className
}: {
  step: CareStep
  className?: string
}): React.JSX.Element {
  return (
    <svg
      viewBox="0 4 48 36"
      fill="currentColor"
      aria-hidden="true"
      className={cn('shrink-0 text-primary', className)}
    >
      {SIDE.slice(0, PAIRS[step])
        .toReversed()
        .flatMap(({ turn, d, className: shade }) =>
          [-turn, turn].map((angle) => (
            <path key={angle} d={d} transform={`rotate(${angle} 24 37)`} className={shade} />
          ))
        )}
      <path d="M24 37C14 23.5 16 13 24 7C32 13 34 23.5 24 37Z" />
    </svg>
  )
}
