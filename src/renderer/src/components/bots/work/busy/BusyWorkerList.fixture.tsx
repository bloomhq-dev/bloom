import { defineFixture } from '@/component-fixtures/component-fixture'
import { stubRunningTokens } from '@/component-fixtures/stub-running-tokens'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import { orderBusyWorkers, type BusyWorker } from '#shared/bots/work/busy-workers'
import { BusyWorkerList } from './BusyWorkerList'

const MINUTE = 60_000
const NOW = Date.now()
const BOT = makeTestBot({ id: 'games', name: 'SHOP · Help' })
const OPUS = 'claude-opus-5-6'

const worker = (
  id: string,
  title: string,
  minutes: number,
  fields: Partial<BusyWorker> = {}
): BusyWorker => ({
  key: id,
  paneKey: chatPaneKey(id),
  worktreeId: id,
  hostId: 'local',
  isOwn: false,
  title,
  agent: 'claude',
  model: OPUS,
  since: NOW - minutes * MINUTE - 1000,
  heardAt: NOW,
  ...fields
})

const streets = worker('streets', 'Baskets for tea', 12)
const four = [
  streets,
  worker('review', 'Review before the launch', 125),
  worker('start', 'A new start screen', 128, { model: 'claude-sonnet-5-6' }),
  worker('found', 'Found by search engines', 130, {
    agent: 'opencode',
    model: 'routerplus/deepseek-v4.1'
  })
]
const TOKENS = { streets: 1_800_000, review: 6_400_000, start: 4_100_000, found: 3_000_000 }

const card = (workers: readonly BusyWorker[], tokens: Record<string, number> = {}, width = 360) =>
  defineFixture({
    look: 'studio',
    width: width + 32,
    setup: () => stubRunningTokens(tokens),
    render: () => (
      <div className="bg-background p-4">
        <div
          style={{ width }}
          className="rounded-md border border-floating-border bg-floating-surface p-3 text-xs text-popover-foreground"
        >
          <BusyWorkerList bot={BOT} workers={orderBusyWorkers(workers)} />
        </div>
      </div>
    )
  })

export const one = card([streets], TOKENS)
export const several = card(four, TOKENS)
/** A server that does not tell tokens. */
export const older = card(four)
export const eight = card(
  [
    worker('home', 'Look at all the orders and say which one is ready', 3, { isOwn: true }),
    ...four,
    worker('trees', 'Photos that open in a click', 200),
    worker('sound', 'Colours of the label', 215),
    worker('boats', 'Lamps on the shelf', 240, { agent: 'codex', model: 'gpt-5.5' })
  ],
  { ...TOKENS, home: 90_000 }
)
/** No word for a while; two that do not say their model. */
export const unsure = card([
  worker('quiet', 'The long build of every shelf', 300, { heardAt: NOW - 40 * MINUTE }),
  worker('open', 'Found by search engines', 20, { agent: 'opencode', model: undefined }),
  worker('open2', 'Found by people', 25, { agent: 'opencode', model: undefined }),
  worker('bare', 'harbor-app', 0, {
    paneKey: undefined,
    agent: undefined,
    model: undefined,
    since: undefined
  })
])
export const narrow = card(
  [
    worker(
      'long',
      'A new start screen that shows every shelf with its own colours and signs',
      1500,
      {
        agent: 'opencode',
        model: 'openrouter/deepseek/deepseek-v4.1',
        heardAt: NOW - 95 * MINUTE
      }
    ),
    streets
  ],
  { long: 123_400_000 },
  240
)

/** One model from four providers, and old work that names none. */
export const providers = card(
  [
    worker('a', 'Baskets for tea', 12, {
      agent: 'opencode',
      model: 'relace/deepseek-ai/DeepSeek-V4.1-Flash-1214'
    }),
    worker('b', 'Review before the launch', 25, {
      agent: 'opencode',
      model: 'routerplus/deepseek-v4.1-flash-1214'
    }),
    worker('c', 'A new start screen', 48, {
      agent: 'opencode',
      model: 'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214'
    }),
    worker('d', 'Found by search engines', 130, {
      agent: 'opencode',
      model: 'opencode-go/deepseek-v4.1-flash'
    }),
    worker('e', 'Colours of the label', 300, { agent: 'opencode', model: 'deepseek-v4.1-flash' })
  ],
  { a: 1_800_000, b: 6_400_000, c: 4_100_000, d: 3_000_000, e: 210_000 }
)
