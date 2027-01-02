import { useState, type ComponentProps, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'

/** Asks beside its own button, before something is paid for or taken away. */
export function ProviderConfirm({
  label,
  title,
  about,
  confirm,
  variant = 'default',
  disabled,
  onConfirm
}: {
  label: ReactNode
  title: string
  about: string
  confirm: string
  variant?: ComponentProps<typeof Button>['variant']
  disabled: boolean
  onConfirm: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={title} className="w-72">
        <div className="space-y-3 p-3">
          <div className="space-y-1">
            <h4 className="text-sm leading-snug font-semibold">{title}</h4>
            <p className="text-xs text-muted-foreground">{about}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t('auto.components.confirmation.dialog.56f5c60e0c', 'Cancel')}
            </Button>
            <Button
              variant={variant}
              size="sm"
              onClick={() => {
                setOpen(false)
                onConfirm()
              }}
            >
              {confirm}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
