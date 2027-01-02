// The sign of a provider wherever its name stands. InstaBox's is from its own site; boxd gets its letter.
import instaboxLogo from '@/assets/connector-brands/instabox.svg'
import { cn } from '@/lib/class-names'
import type { CloudProviderId } from '#shared/cloud-machines/cloud-machines'

const SIZES = {
  xs: 'size-3.5 rounded-[3px] text-[9px]',
  sm: 'size-5 rounded-[5px] text-xs',
  lg: 'size-10 rounded-[9px] text-lg'
} as const

export function CloudProviderLogo({
  id,
  size,
  className
}: {
  id: CloudProviderId
  size: keyof typeof SIZES
  className?: string
}): React.JSX.Element {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden bg-secondary font-semibold text-muted-foreground ring-1 ring-border',
        SIZES[size],
        className
      )}
    >
      {id === 'instabox' ? <img src={instaboxLogo} alt="" className="size-full" /> : id[0]}
    </span>
  )
}
