// The steps to keep a token of Claude at InstaBox. Bloom only says them: it never asks for the token, and
// the person gives it to InstaBox's own program. Not in a terminal of Bloom: agents can read those.
import { Button } from '@/components/ui/button'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { isMacUserAgent } from '@/app-shell/platform/user-agent-platform'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { CLAUDE_TOKEN_SECRET } from '#shared/cloud-machines/cloud-machines'

const GET = 'npx instabox@latest'
const MAKE = 'claude setup-token'
const KEEP = `instabox secrets set ${CLAUDE_TOKEN_SECRET} --ai anthropic`

export function ClaudeTokenSteps({ className }: { className?: string }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className={cn('space-y-3 text-xs', className)}>
      <ol className="list-inside list-decimal space-y-3">
        <li>
          {isMacUserAgent()
            ? t(
                'cloudMachines.token.step1Mac',
                'In the Terminal app of this Mac, not a terminal in Bloom, let Claude make a token. It works for one year.'
              )
            : t(
                'cloudMachines.token.step1',
                'In the terminal app of this computer, not a terminal in Bloom, let Claude make a token. It works for one year.'
              )}
          <Command text={MAKE} />
        </li>
        <li>
          {t('cloudMachines.token.stepProgram', "Get InstaBox's own program, unless you have it.")}
          <Command text={GET} />
        </li>
        <li>
          {t('cloudMachines.token.step2', 'Give the token to that program, never to a chat.')}
          <Command text={KEEP} />
        </li>
      </ol>
      <p className="text-muted-foreground">
        {t(
          'cloudMachines.token.after',
          'Bloom sees only its name, within a minute. InstaBox hands the token to Claude; no machine and no chat holds it.'
        )}
      </p>
    </div>
  )
}

function Command({ text }: { text: string }): React.JSX.Element {
  const t = useTranslate()
  const copy = useClipboardTextCopyFeedback(text, {})
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-md bg-muted px-2.5 py-1.5">
      <code className="min-w-0 flex-1 font-mono wrap-anywhere select-text">{text}</code>
      <Button variant="ghost-muted" size="xs" onClick={() => void copy.copyText()}>
        {copy.status === 'copied'
          ? t('components.native-chat.copyMessage.copied', 'Copied')
          : t('cloudMachines.token.copy', 'Copy')}
      </Button>
    </span>
  )
}
