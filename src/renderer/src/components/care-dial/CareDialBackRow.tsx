import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { careDialTitle } from './care-dial-words'

/** Over the model list: the way back to the steps, or why this agent has none. */
export function CareDialBackRow({
  agentWithoutSteps,
  onBack
}: {
  agentWithoutSteps: string | null
  /** Gets the button that was pressed. */
  onBack: (from: HTMLElement) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="shrink-0 border-b border-border p-1">
      {agentWithoutSteps === null ? (
        <Button
          type="button"
          variant="ghost-muted-inset"
          size="xs"
          className="w-full justify-start gap-1"
          onClick={(event) => onBack(event.currentTarget)}
        >
          <ChevronLeft className="size-3.5" />
          {careDialTitle(t)}
        </Button>
      ) : (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {t(
            'careDial.noSteps',
            '{{agent}} has no Light, Balanced or Thorough. Choose its model here.',
            { agent: agentWithoutSteps }
          )}
        </p>
      )}
    </div>
  )
}
