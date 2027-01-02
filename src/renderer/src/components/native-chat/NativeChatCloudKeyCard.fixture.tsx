import { defineFixture } from '../../component-fixtures/component-fixture'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import type { Bot } from '#shared/bot-types'
import type { BotOfferAnswer } from '#shared/bots/requests/bot-offer-answers'
import { cloudOfferText } from '#shared/bots/connectors/cloud-offer'
import { CLOUD_KEYS } from '#shared/cloud-machines/cloud-keys'
import type { CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import { NativeChatFromOutsideProvider } from './markdown/code/run/native-chat-run-scope'
import { NativeChatConnectorOfferCard } from './NativeChatConnectorOfferCard'

const CARD = 'offer-instabox'
const poppy: Bot = { ...makeTestBot(), id: 'bot-poppy', name: 'Poppy', hostId: 'local' }

const INSTABOX: CloudProviderView = {
  id: 'instabox',
  name: 'InstaBox',
  untried: false,
  keyPage: CLOUD_KEYS.instabox.page,
  website: 'https://instabox.sh',
  connected: false,
  limits: { maxMachines: 10, maxPerMonth: 20 },
  account: null,
  trouble: null,
  currency: null,
  spent: null
}
const connected = (claudeToken: boolean): CloudProviderView => ({
  ...INSTABOX,
  connected: true,
  account: { label: 'alex@example.com', plan: 'paid', planMachines: 100, claudeToken }
})

function card(
  provider: CloudProviderView,
  {
    answer,
    outside = false,
    width = 640,
    typed,
    opens = false
  }: {
    answer?: Omit<BotOfferAnswer, 'cardId'>
    outside?: boolean
    width?: number
    typed?: string
    opens?: boolean
  } = {}
) {
  const bot: Bot = { ...poppy, offerAnswers: answer ? [{ cardId: CARD, ...answer }] : [] }
  return defineFixture({
    width,
    look: 'studio',
    setup: () => {
      publishBots([bot])
      const answers: Record<string, unknown> = {
        'bots.list': { bots: [bot] },
        'cloudMachines.view': { providers: [provider], jobs: [], machines: [] }
      }
      Reflect.set(window.api.runtime, 'call', async ({ method }: { method: string }) =>
        method in answers
          ? { ok: true, result: answers[method] }
          : {
              ok: false,
              error: { code: 'runtime_error', message: 'InstaBox does not know this key.' }
            }
      )
    },
    render: () => (
      <NativeChatFromOutsideProvider value={outside}>
        <div className="bg-background p-5">
          <NativeChatConnectorOfferCard
            offer={{ botId: bot.id, source: provider.id }}
            messageId={CARD}
            fallback={cloudOfferText(provider.id, bot.name)}
          />
        </div>
      </NativeChatFromOutsideProvider>
    ),
    interact: async (frame) => {
      await new Promise((resolve) => setTimeout(resolve, 200))
      if (opens) {
        ;[...frame.querySelectorAll<HTMLElement>('button')]
          .find((button) => button.textContent === 'Set up')
          ?.click()
      }
      const field = frame.querySelector<HTMLInputElement>('input[type="password"]')
      if (typed && field) {
        field.value = typed
        field.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 50))
        frame.querySelector<HTMLElement>('button[type="submit"]')?.click()
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
    }
  })
}

const told = { sent: { chosen: ['connected'] } }

export const empty = card(INSTABOX)
export const boxd = card({
  ...INSTABOX,
  id: 'boxd',
  name: 'boxd',
  untried: true,
  keyPage: CLOUD_KEYS.boxd.page,
  website: 'https://boxd.sh'
})
export const emptyNarrow = card(INSTABOX, { width: 360 })
export const wrongKey = card(INSTABOX, { typed: 'not-a-real-key' })
export const notNow = card(INSTABOX, { answer: { dismissed: true } })
export const connectedNow = card(connected(false), { answer: told })
export const claudeSteps = card(connected(false), { answer: told, opens: true })
export const skipped = card(connected(false), {
  answer: { sent: { chosen: ['connected', 'claude-later'] } }
})
export const allDone = card(connected(true), { answer: told })
export const keyRefused = card({
  ...INSTABOX,
  connected: true,
  trouble: { kind: 'key', text: 'this API key does not exist' }
})
export const fromOutside = card(INSTABOX, { outside: true })
