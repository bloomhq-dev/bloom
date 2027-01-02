// The card for the key of a cloud machine (`orca bot connectors --offer instabox`). Only a window on the
// bot's own computer has the field, and the key goes from it to the keychain: the bot hears that it is
// connected and how many machines the plan allows. After that the same card says how Claude signs in there.
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type { Bot } from '#shared/bot-types'
import { CLOUD_OFFER_NAMES } from '#shared/bots/connectors/bot-connector-offer-sources'
import { cloudConnectedAnswer } from '#shared/bots/connectors/cloud-offer'
import type { CloudProviderId, CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { ClaudeTokenSteps, useEndsPrivateTerminal } from '../cloud-machines/ClaudeTokenSteps'
import { CloudKeyForm } from '../cloud-machines/CloudKeyForm'
import { CloudProviderLogo } from '../cloud-machines/CloudProviderLogo'
import { isPrivateTerminalAt } from '../cloud-machines/private-terminal/private-terminal'
import { planShort } from '../cloud-machines/cloud-words'
import { cloudProviderNow, useCloudMachines } from '../cloud-machines/use-cloud-machines'
import { useNativeChatIsFromOutside } from './markdown/code/run/native-chat-run-scope'
import { NativeChatCardFrame, NativeChatCardStatus } from './NativeChatCardFrame'
import { useNativeChatOffer } from './NativeChatOfferActions'

/** What the card keeps of its own answers. */
const CONNECTED = 'connected'
const CLAUDE_LATER = 'claude-later'
/** Long enough for the steps; a card left open asks InstaBox nothing after it. */
const LOOKS_FOR_TOKEN_MS = 15 * 60_000

type CardProps = { bot: Bot; id: CloudProviderId; messageId: string }

export function NativeChatCloudKeyCard({
  fallback,
  ...props
}: CardProps & { fallback: string }): React.JSX.Element {
  const isFromOutside = useNativeChatIsFromOutside()
  const isHere =
    props.bot.hostId === LOCAL_EXECUTION_HOST_ID &&
    !props.bot.shareViewer &&
    !isPairedWebClientWindow()
  return isHere && !isFromOutside ? (
    <KeyCard {...props} />
  ) : (
    <p className="text-sm text-chat-foreground-faint">{fallback}</p>
  )
}

function KeyCard({ bot, id, messageId }: CardProps): React.JSX.Element {
  const provider = useCloudMachines('once').providers.find((entry) => entry.id === id)
  const isRefused = provider?.connected === true && provider.trouble?.kind === 'key'
  const answering = useNativeChatOffer(bot.id, messageId, id)
  const tellBot = (): void => {
    const text = cloudConnectedAnswer(id, cloudProviderNow(id)?.account?.planMachines)
    if (answering.sent) {
      answering.sendAgain(text, [CONNECTED])
    } else {
      answering.send(text, [CONNECTED])
    }
  }
  return provider?.connected && !isRefused ? (
    <ConnectedCard provider={provider} answering={answering} place={messageId} />
  ) : (
    <AskingCard
      id={id}
      provider={provider}
      answering={answering}
      isRefused={isRefused}
      onConnected={tellBot}
    />
  )
}

type Answering = ReturnType<typeof useNativeChatOffer>

function AskingCard({
  id,
  provider,
  answering,
  isRefused,
  onConnected
}: {
  id: CloudProviderId
  /** Not read yet while undefined. */
  provider: CloudProviderView | undefined
  answering: Answering
  isRefused: boolean
  onConnected: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const name = CLOUD_OFFER_NAMES[id]
  const [isReopened, setIsReopened] = useState(false)
  const title = t('components.native-chat.connectorOffer.connectService', 'Connect {{service}}', {
    service: name
  })
  return (
    <NativeChatCardFrame
      avatar={<CloudProviderLogo id={id} size="lg" />}
      label={name}
      title={title}
    >
      <p className="text-xs text-muted-foreground">
        {isRefused
          ? t(
              'cloudMachines.card.refused',
              'The old key does not work any more. Your machines stay as they are.'
            )
          : t('cloudMachines.card.keyKept', "Your key stays in this computer's keychain.")}
      </p>
      <div className="mt-3">
        {answering.dismissed && !isReopened ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setIsReopened(true)}>
            {t('cloudMachines.settings.connect', 'Connect')}
          </Button>
        ) : provider ? (
          <CloudKeyForm
            provider={provider}
            onConnected={onConnected}
            onOpenKeyPage={(url) =>
              openAppHttpLink(url, { destination: 'orca', localSource: true })
            }
            end={
              answering.dismissed ? null : (
                <Button type="button" variant="ghost" size="sm" onClick={answering.dismiss}>
                  {t('components.native-chat.offerCard.notNow', 'Not now')}
                </Button>
              )
            }
          />
        ) : null}
      </div>
    </NativeChatCardFrame>
  )
}

function ConnectedCard({
  provider,
  answering,
  place
}: {
  provider: CloudProviderView
  answering: Answering
  place: string
}): React.JSX.Element {
  const t = useTranslate()
  // A chat takes the card off the page and back while its terminal runs on.
  const [isOpen, setIsOpen] = useState(() => isPrivateTerminalAt(place))
  const isClaudeIn = provider.account?.claudeToken ?? null
  useEndsPrivateTerminal(isClaudeIn === true)
  const asksForClaude =
    provider.id === 'instabox' &&
    isClaudeIn === false &&
    answering.sent?.includes(CLAUDE_LATER) !== true
  useLookForToken(asksForClaude && isOpen)
  return (
    <NativeChatCardFrame
      avatar={<CloudProviderLogo id={provider.id} size="lg" />}
      label={provider.name}
      title={
        <span className="flex flex-wrap items-baseline gap-x-2.5">
          {provider.name}
          <span className="text-xs">
            <NativeChatCardStatus tone="success">
              {t('components.native-chat.connectorOffer.connected', 'Connected')}
            </NativeChatCardStatus>
          </span>
        </span>
      }
      footer={
        asksForClaude ? (
          <ClaudeSignIn
            place={place}
            isOpen={isOpen}
            onOpen={() => setIsOpen(true)}
            // Only the card keeps this; the bot hears nothing of it.
            onSkip={() =>
              answering.answer(async () => true, [CONNECTED, CLAUDE_LATER], answering.sent !== null)
            }
          />
        ) : isClaudeIn ? (
          <p className="flex items-center gap-2.5 py-1">
            <AgentIcon agent="claude" size={18} />
            <span className="min-w-0 flex-1">
              {t('cloudMachines.token.there', 'Claude signs in by itself')}
            </span>
            <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </p>
        ) : undefined
      }
    >
      <p className="text-xs text-muted-foreground">
        {provider.trouble?.text ?? planShort(provider, t)}
      </p>
    </NativeChatCardFrame>
  )
}

function ClaudeSignIn({
  place,
  isOpen,
  onOpen,
  onSkip
}: {
  place: string
  isOpen: boolean
  onOpen: () => void
  onSkip: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-3 py-1">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <AgentIcon agent="claude" size={18} />
        <div className="min-w-0 flex-1 basis-40">
          <p>{t('cloudMachines.token.let', 'Let Claude sign in by itself')}</p>
          <p className="text-xs text-muted-foreground">
            {t('cloudMachines.token.orSkip', '3 short steps, or skip it.')}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onSkip}>
          {t('cloudMachines.card.skip', 'Skip')}
        </Button>
        {isOpen ? null : (
          <Button type="button" variant="outline" size="sm" onClick={onOpen}>
            {t('cloudMachines.token.setUp', 'Set up')}
          </Button>
        )}
      </div>
      {isOpen ? <ClaudeTokenSteps place={place} /> : null}
    </div>
  )
}

/** Asks the provider again and again while the steps are open, for a while. */
function useLookForToken(isOpen: boolean): void {
  const [isOver, setIsOver] = useState(false)
  useEffect(() => {
    if (!isOpen) {
      return
    }
    const timer = setTimeout(() => setIsOver(true), LOOKS_FOR_TOKEN_MS)
    return () => clearTimeout(timer)
  }, [isOpen])
  useCloudMachines(isOpen && !isOver)
}
