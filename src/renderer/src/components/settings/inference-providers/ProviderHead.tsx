import type { ReactNode } from 'react'
import { ProviderLogo } from '@/components/inference-providers/ProviderLogo'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import type {
  InferenceProvider,
  ManagedInferenceProvider
} from '#shared/inference-providers/inference-providers'

/** Logo in a tile, the name, and one short line. */
export function ProviderHead({
  provider,
  connected = false,
  line,
  children
}: {
  provider: InferenceProvider
  connected?: boolean
  line: ReactNode
  children?: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex items-center gap-3.5 px-5 py-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-muted">
        <ProviderLogo provider={provider} size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h3 className="text-settings-heading font-semibold">{provider.name}</h3>
          {connected ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-status-success">
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {t('settings.providers.connected', 'Connected')}
            </span>
          ) : null}
        </div>
        <div className="text-xs text-muted-foreground">{line}</div>
      </div>
      {children ? <div className="shrink-0">{children}</div> : null}
    </div>
  )
}

/** A provider that needs nothing from this page yet: one quiet row. */
export function ProviderRow(props: Parameters<typeof ProviderHead>[0]): React.JSX.Element {
  return (
    <section
      id={`provider-${props.provider.id}`}
      aria-label={props.provider.name}
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <ProviderHead {...props} />
    </section>
  )
}

/** One model by name; more of them as a number that opens. */
export function ProviderModels({
  provider
}: {
  provider: ManagedInferenceProvider
}): React.JSX.Element {
  const t = useTranslate()
  const { models } = provider.managed
  if (models.length === 1) {
    return <>{models[0].name}</>
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="rounded-sm underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('settings.providers.models', '{{count}} models', { count: models.length })}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" tone="panel" className="w-64">
        <ul className="space-y-1.5 p-3 text-[13px]">
          {models.map(({ id, name }) => (
            <li key={id}>{name}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
