// The two limits Bloom keeps to: so many machines at the same time, and so much a month.
import { useId, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { askCloud } from '@/components/cloud-machines/use-cloud-machines'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  DEFAULT_CLOUD_LIMITS,
  MOST_CLOUD_MACHINES,
  type CloudProviderView
} from '#shared/cloud-machines/cloud-machines'
import { errorMessage } from '#shared/errors/error-message'
import { SettingsRow } from '../form-controls/SettingsFormControls'

const MONTH_STEP = 5

export function CloudLimits({ provider }: { provider: CloudProviderView }): React.JSX.Element {
  const t = useTranslate()
  const [limits, setLimits] = useState(provider.limits)
  const [why, setWhy] = useState<string | null>(null)
  const { id, name, currency, account } = provider
  const save = (change: Partial<typeof limits>): void => {
    const next = { ...limits, ...change }
    setLimits(next)
    setWhy(null)
    askCloud('cloudMachines.setLimits', { provider: id, ...next }).catch((error: unknown) =>
      setWhy(errorMessage(error))
    )
  }
  const plan = account?.planMachines ?? null
  return (
    <>
      <LimitRow
        label={t('cloudMachines.settings.atMost', 'Machines at the same time')}
        description={
          plan === null
            ? undefined
            : plan < limits.maxMachines
              ? t(
                  'cloudMachines.settings.planLess',
                  'Your plan runs {{count}}. The others wait their turn.',
                  { count: plan }
                )
              : t('cloudMachines.settings.planEnough', 'Your plan runs up to {{count}}.', {
                  count: plan
                })
        }
        value={limits.maxMachines}
        most={MOST_CLOUD_MACHINES}
        step={1}
        whenEmpty={DEFAULT_CLOUD_LIMITS.maxMachines}
        onSave={(maxMachines) => {
          if (maxMachines !== null) {
            save({ maxMachines })
          }
        }}
      />
      <LimitRow
        label={t('cloudMachines.settings.stopAt', 'Stop at, per month')}
        description={t(
          'cloudMachines.settings.stopAtText',
          'Bloom starts no new machine above this. Only a limit at {{name}} itself holds for certain.',
          { name }
        )}
        value={limits.maxPerMonth}
        unit={currency === 'EUR' ? '€' : '$'}
        step={MONTH_STEP}
        whenEmpty={DEFAULT_CLOUD_LIMITS.maxPerMonth}
        canBeEmpty
        onSave={(maxPerMonth) => save({ maxPerMonth })}
      />
      {why ? (
        <p role="alert" className="pb-3 text-xs text-destructive">
          {why}
        </p>
      ) : null}
    </>
  )
}

function LimitRow({
  label,
  description,
  value,
  unit,
  most = Number.POSITIVE_INFINITY,
  step,
  whenEmpty,
  canBeEmpty = false,
  onSave
}: {
  label: string
  description?: string
  /** Null for no limit. */
  value: number | null
  unit?: string
  most?: number
  step: number
  /** Where Plus begins when there is no limit. */
  whenEmpty: number
  canBeEmpty?: boolean
  onSave: (value: number | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const words = value === null ? '' : String(value)
  const [draft, setDraft] = useState(words)
  const set = (next: number | null): void => {
    const kept = next === null ? null : Math.min(most, Math.max(1, Math.round(next)))
    setDraft(kept === null ? '' : String(kept))
    if (kept !== value) {
      onSave(kept)
    }
  }
  const commit = (): void => {
    if (draft.trim() === '') {
      if (canBeEmpty) {
        set(null)
      } else {
        setDraft(words)
      }
    } else if (Number.isFinite(Number(draft))) {
      set(Number(draft))
    } else {
      setDraft(words)
    }
  }
  return (
    <SettingsRow
      label={label}
      htmlFor={id}
      description={description}
      control={
        <div
          role="group"
          aria-label={label}
          className="flex items-center rounded-md border border-input tabular-nums focus-within:border-ring"
        >
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label={t('cloudMachines.settings.less', 'Less')}
            disabled={value === null || value <= 1}
            onClick={() => value !== null && set(Math.ceil(value / step) * step - step)}
          >
            <Minus className="size-3.5" />
          </Button>
          {unit && value !== null ? <span className="text-sm">{unit}</span> : null}
          <Input
            id={id}
            inputMode="numeric"
            value={draft}
            placeholder={t('cloudMachines.settings.noLimit', 'No limit')}
            surface="embedded"
            className={`text-center ${value === null ? 'w-16' : 'w-10'}`}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commit()
              } else if (event.key === 'Escape' && draft !== words) {
                // Settings closes on an Escape nothing has handled.
                event.preventDefault()
                setDraft(words)
              }
            }}
          />
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label={t('cloudMachines.settings.moreOf', 'More')}
            disabled={value !== null && value >= most}
            onClick={() => set(value === null ? whenEmpty : Math.floor(value / step) * step + step)}
          >
            <Plus className="size-3.5" />
          </Button>
        </div>
      }
    />
  )
}
