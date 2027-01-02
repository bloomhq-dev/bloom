// The field for a provider's key and what it may do: the same in Settings and on the card in a chat.
import { useId, useRef } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { useTranslate } from '@/i18n/use-translate'
import { CLOUD_KEYS, cloudKeyPrompt, wordList } from '#shared/cloud-machines/cloud-keys'
import type { CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { useCloudKey } from './use-cloud-key'

export function CloudKeyForm({
  provider,
  onConnected,
  onOpenKeyPage,
  end
}: {
  provider: Pick<CloudProviderView, 'id' | 'name' | 'keyPage'>
  onConnected?: () => void
  onOpenKeyPage: (url: string) => void
  /** At the end of the last line, such as Not now. */
  end?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const key = useCloudKey(provider.id, field, onConnected)
  const { name } = provider
  const { asks } = CLOUD_KEYS[provider.id]
  const prompt = cloudKeyPrompt(provider.id)
  return (
    <form className="space-y-3.5" onSubmit={key.onSubmit}>
      <div className="space-y-1.5">
        <div className="flex gap-2">
          <Input
            ref={field}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="h-8 min-w-0 flex-1"
            aria-label={t('cloudMachines.settings.key', 'Your key')}
            placeholder={t('cloudMachines.key.paste', 'Paste your key')}
            aria-invalid={key.why !== null}
            aria-describedby={key.why ? `${id}-why` : undefined}
            onInput={key.onInput}
          />
          <Button type="submit" size="sm" disabled={!key.ready}>
            {key.busy
              ? t('cloudMachines.settings.trying', 'Trying it')
              : t('cloudMachines.settings.connect', 'Connect')}
          </Button>
        </div>
        {key.why ? (
          <p id={`${id}-why`} role="alert" className="text-xs text-destructive">
            {key.why}
          </p>
        ) : null}
      </div>
      {asks ? (
        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p>
            {t('cloudMachines.key.make', 'Make a {{kind}} key and turn on {{rights}} for:', {
              kind: asks.kind,
              rights: wordList(asks.rights)
            })}
          </p>
          <p className="flex flex-wrap gap-1.5">
            {asks.things.map((thing) => (
              <span
                key={thing}
                className="rounded-md bg-muted px-2 py-0.5 text-foreground select-text"
              >
                {thing}
              </span>
            ))}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenKeyPage(provider.keyPage)}
        >
          <ExternalLink className="size-3.5" />
          {t('cloudMachines.settings.makeKey', 'Make a key at {{name}}', { name })}
        </Button>
        {prompt ? <CopyPrompt text={prompt} /> : null}
        {end ? <div className="ml-auto">{end}</div> : null}
      </div>
    </form>
  )
}

function CopyPrompt({ text }: { text: string }): React.JSX.Element {
  const t = useTranslate()
  const copy = useClipboardTextCopyFeedback(text)
  const isCopied = copy.status === 'copied'
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void copy.copyText()}>
      {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span aria-live="polite">
        {isCopied
          ? t('components.native-chat.copyMessage.copied', 'Copied')
          : t('cloudMachines.key.copyPrompt', 'Copy prompt')}
      </span>
    </Button>
  )
}
