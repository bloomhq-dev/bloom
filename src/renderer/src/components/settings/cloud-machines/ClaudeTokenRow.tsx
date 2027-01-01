// How Claude signs in on a new machine: by a token the person keeps at InstaBox, or its own page.
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { useTranslate } from '@/i18n/use-translate'
import { CLAUDE_TOKEN_SECRET, type CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { SettingsGroupDisclosure } from '../section-layout/SettingsGroupDisclosure'
import { SettingsRow } from '../form-controls/SettingsFormControls'

const GET = 'npx instabox@latest'
const MAKE = 'claude setup-token'
const KEEP = `instabox secrets set ${CLAUDE_TOKEN_SECRET} --ai anthropic`

export function ClaudeTokenRow({ provider }: { provider: CloudProviderView }): React.JSX.Element {
  const t = useTranslate()
  const there = provider.account?.claudeToken ?? null
  return (
    <>
      <SettingsRow
        label={
          there
            ? t('cloudMachines.token.there', 'Claude signs in by itself')
            : t('cloudMachines.token.own', 'Claude and Codex ask you to sign in, once per machine')
        }
        description={
          there
            ? t(
                'cloudMachines.token.thereText',
                'New machines may use the token you keep at InstaBox. Bloom sees only its name, never the token. Codex opens its own sign-in page, once per new machine.'
              )
            : there === null
              ? t(
                  'cloudMachines.token.unknown',
                  'Bloom could not see whether you keep a token of Claude at InstaBox.'
                )
              : t(
                  'cloudMachines.token.ownText',
                  'The agent opens its own sign-in page on each new machine. With ten machines that is ten times; the steps below make it none for Claude.'
                )
        }
        control={there ? <Check className="size-4 text-muted-foreground" aria-hidden /> : null}
      />
      <SettingsGroupDisclosure
        label={
          there
            ? t('cloudMachines.token.back', 'Take the token of Claude back')
            : t('cloudMachines.token.how', 'Sign Claude in once for all machines')
        }
      >
        {there ? (
          <ol className="list-decimal space-y-2 pb-4 pl-5 text-xs">
            <li>
              {t(
                'cloudMachines.token.back1',
                'At InstaBox, under Secrets, delete {{secret}}. Within a minute no machine can use it, and agents ask you to sign in again.',
                { secret: CLAUDE_TOKEN_SECRET }
              )}
            </li>
            <li>
              {t(
                'cloudMachines.token.back2',
                'The token itself ends one year after you made it. If you think someone else has it, ask Anthropic to end it sooner.'
              )}
            </li>
          </ol>
        ) : (
          <ol className="list-decimal space-y-3 pb-4 pl-5 text-xs">
            <li>
              {t(
                'cloudMachines.token.step1',
                'In a terminal on this computer, let Claude make a token. It works for one year and only for asking Claude.'
              )}
              <Command text={MAKE} />
            </li>
            <li>
              {t(
                'cloudMachines.token.stepProgram',
                "Get InstaBox's own program, unless you have it. It asks you to sign in there."
              )}
              <Command text={GET} />
            </li>
            <li>
              {t(
                'cloudMachines.token.step2',
                'Give the token to that program. It asks for it; paste it there, never in a chat.'
              )}
              <Command text={KEEP} />
            </li>
            <li>
              {t(
                'cloudMachines.token.step3',
                'That is all. Bloom finds the name here within a minute and asks for machines that may use it. A machine never holds the token itself: InstaBox puts it in on the way to Claude.'
              )}
            </li>
          </ol>
        )}
      </SettingsGroupDisclosure>
    </>
  )
}

function Command({ text }: { text: string }): React.JSX.Element {
  const t = useTranslate()
  const copy = useClipboardTextCopyFeedback(text, {})
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-md bg-secondary px-2.5 py-1.5">
      <code className="min-w-0 flex-1 font-mono wrap-anywhere select-text">{text}</code>
      <Button variant="ghost-muted" size="xs" onClick={() => void copy.copyText()}>
        {copy.status === 'copied'
          ? t('components.native-chat.copyMessage.copied', 'Copied')
          : t('cloudMachines.token.copy', 'Copy')}
      </Button>
    </span>
  )
}
