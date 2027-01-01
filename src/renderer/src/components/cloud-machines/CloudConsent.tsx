// Asked once per project, before its code goes to another company.
import { errorMessage } from '#shared/errors/error-message'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useTranslate } from '@/i18n/use-translate'
import type { CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { askCloud } from './use-cloud-machines'

export function CloudConsent({
  provider,
  repoId,
  project,
  onAgreed,
  onCancel
}: {
  provider: Pick<CloudProviderView, 'id' | 'name'>
  repoId: string
  project: string
  onAgreed?: () => void
  onCancel?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const envId = useId()
  const [envFiles, setEnvFiles] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const { name } = provider
  const agree = (): void => {
    setBusy(true)
    askCloud('cloudMachines.agree', { provider: provider.id, repoId, envFiles })
      .then(() => onAgreed?.())
      .catch((error: unknown) => setWhy(errorMessage(error)))
      .finally(() => setBusy(false))
  }
  return (
    <div role="group" className="flex flex-col gap-2.5">
      <div className="space-y-1">
        <p className="text-[13px] font-medium">
          {t('cloudMachines.consentTitle', 'Send the code of {{project}} to {{name}}?', {
            project,
            name
          })}
        </p>
        <p className="text-xs text-muted-foreground">
          {t(
            'cloudMachines.consentText',
            '{{name}} is another company. Its machines get this project with its history. Files that Git ignores stay here. Asked once per project.',
            { name }
          )}
        </p>
      </div>
      <label htmlFor={envId} className="flex items-start gap-2 text-xs">
        <Checkbox
          id={envId}
          checked={envFiles}
          className="mt-px"
          onCheckedChange={(next) => setEnvFiles(next === true)}
        />
        <span>
          {t('cloudMachines.consentEnv', 'Send the .env files too')}
          <span className="block text-muted-foreground">
            {t(
              'cloudMachines.consentEnvText',
              'Passwords and keys of this project are often in there.'
            )}
          </span>
        </span>
      </label>
      {why && (
        <p role="alert" className="text-xs text-destructive">
          {why}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t('cloudMachines.cancel', 'Cancel')}
          </Button>
        )}
        <Button size="sm" disabled={busy} onClick={agree}>
          {t('cloudMachines.consentYes', 'Send it')}
        </Button>
      </div>
    </div>
  )
}
