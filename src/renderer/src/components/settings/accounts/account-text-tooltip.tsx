import type { ComponentProps, ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'

/** The whole text over what may be cut. */
export function AccountTextTooltip({
  text,
  children,
  ...tooltip
}: {
  text: ReactNode
  children: React.ReactElement
} & Pick<ComponentProps<typeof Tooltip>, 'open' | 'onOpenChange'>): React.JSX.Element {
  return (
    <Tooltip {...tooltip}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      {text ? (
        <TooltipContent side="top" sideOffset={4} className="max-w-xs [overflow-wrap:anywhere]">
          {text}
        </TooltipContent>
      ) : null}
    </Tooltip>
  )
}
