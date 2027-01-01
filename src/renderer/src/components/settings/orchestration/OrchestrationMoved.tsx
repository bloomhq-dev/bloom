import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { SettingsGroup } from '../section-layout/SettingsGroup'

/** The old place of these settings: they stand on Team, under what workers run on. */
export function OrchestrationMoved(): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsGroup>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-sm font-medium">{t('team.moved.title', 'This is on Team now')}</p>
          <p className="text-xs text-muted-foreground">
            {t(
              'team.moved.text',
              'Who does what and on which model, how many levels of workers there can be, when they close, and the skill agents use for it.'
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => appStoreActions.openTeamPage('workers')}
        >
          {t('team.moved.open', 'Open Team')}
          <ArrowRight className="size-3.5" />
        </Button>
      </div>
    </SettingsGroup>
  )
}
