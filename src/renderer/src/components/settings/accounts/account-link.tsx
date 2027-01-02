import type { ComponentProps } from 'react'
import { cn } from '@/lib/class-names'
import { Button } from '../../ui/button'

/** A thing to do that stands inside a sentence of a card. */
export function AccountLink({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size'>): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="link-underlined"
      size="inlineText"
      className={cn(
        'text-worktree-sidebar-accent-foreground hover:text-worktree-sidebar-accent-foreground',
        className
      )}
      {...props}
    />
  )
}
