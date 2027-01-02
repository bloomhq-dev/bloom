import { useTranslate } from '@/i18n/use-translate'
import { managedChoice } from '#shared/agent-session/options/model-catalog/model-origin'

/** Under the model or the tool servers of a chat whose provider starts without a project's own
 *  OpenCode plugins, tools, agents and commands; nothing for every other chat. */
export function ProjectSettingsOffNote({
  agent,
  model
}: {
  agent: string
  model: string | undefined
}): React.JSX.Element | null {
  const t = useTranslate()
  return managedChoice(agent, model).kind === 'allowed' ? (
    <p className="shrink-0 border-t border-border px-2.5 py-1.5 text-xs text-muted-foreground">
      {t('inferenceProviders.projectSettingsOff', 'Project settings of OpenCode are off here')}
    </p>
  ) : null
}
