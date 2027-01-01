import { Plug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store'
import { leaveSettingsThen } from '../page/settings-leave-guard'

/** What the bot may do with each tool below is chosen in one place, the page Services. */
export function BotServicesRow(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
        <Plug className="size-4 text-muted-foreground" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">
          {t('services.settings.title', 'What it may do with each service')}
        </span>
        <span className="block text-xs text-muted-foreground">
          {t('services.settings.text', 'Nothing, read only, ask you first, or all.')}
        </span>
      </span>
      <Button
        type="button"
        variant="link-muted"
        size="inlineText"
        className="shrink-0"
        onClick={() =>
          void leaveSettingsThen(
            () => useAppStore.getState().activeView === 'settings',
            () => appStoreActions.openServicesPage()
          )
        }
      >
        {t('services.settings.open', 'Open Services')}
      </Button>
    </div>
  )
}
