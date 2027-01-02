import { useId, useState } from 'react'
import { SlidingGround } from '@/components/ui/sliding-ground'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export type FieldChoice = {
  value: string
  label: string
  /** The full name behind a short label. */
  name?: string
  says: string | null
  /** How wide it is beside the others. */
  weight?: number
}

/** A heading, its choices in one field, and a sentence that follows the pointer. */
export function ChoiceField({
  title,
  choices,
  value,
  disabled,
  says,
  onPick
}: {
  title: string
  choices: readonly FieldChoice[]
  value: string | undefined
  disabled?: boolean
  /** Said while the pointer is on no choice. */
  says: string | null
  onPick: (value: string) => void
}): React.JSX.Element {
  const titleId = useId()
  const saysId = useId()
  const [pointed, setPointed] = useState<string>()
  const pointedAt = choices.find((choice) => choice.value === pointed)
  return (
    <>
      <div id={titleId} className="text-xs leading-5 font-medium text-muted-foreground">
        {title}
      </div>
      <ToggleGroup
        type="single"
        variant="segmented"
        size="xs"
        role="radiogroup"
        className="relative isolate -mx-0.5 w-auto rounded-md bg-foreground/5 p-0.5"
        aria-labelledby={titleId}
        aria-describedby={saysId}
        value={value ?? ''}
        disabled={disabled}
        onPointerLeave={() => setPointed(undefined)}
        onValueChange={(next) => {
          // Radix reports a press on the one in use as an empty value; it is still a press.
          const pressed = next || value
          if (pressed) {
            onPick(pressed)
          }
        }}
      >
        <SlidingGround
          of='[role="radio"][aria-checked="true"]'
          at={value}
          className="rounded-sm bg-popover shadow-xs inset-ring-1 inset-ring-foreground/12"
        />
        {choices.map((choice) => (
          <ToggleGroupItem
            key={choice.value}
            value={choice.value}
            aria-label={choice.name}
            title={choice.name}
            style={{ flexGrow: choice.weight ?? 1 }}
            className="h-[22px] min-w-0 basis-auto rounded-sm! px-1.5! font-normal data-[state=on]:bg-transparent! data-[state=on]:font-medium"
            onPointerEnter={() => setPointed(choice.value)}
          >
            {choice.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p
        id={saysId}
        aria-live="polite"
        className="min-h-4 pt-0.5 text-2xs leading-4 text-muted-foreground"
      >
        {pointedAt?.says ?? says}
      </p>
    </>
  )
}

/** A model with nothing to choose says so, in the room its choices would take. */
export const NoChoice = ({ title, says }: { title: string; says: string }): React.JSX.Element => (
  <div className="min-h-[62px]">
    <div className="text-xs leading-5 font-medium text-muted-foreground">{title}</div>
    <p className="text-xs leading-[26px] text-muted-foreground">{says}</p>
  </div>
)
