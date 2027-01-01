import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { NativeChatLeftOffPin } from './NativeChatLeftOffPin'

const at = Date.parse('2026-12-04T15:14:00Z')
const noop = (): void => {}

const pin = (width: number, came: { count: number; more: boolean }) =>
  defineFixture({
    width,
    render: () => (
      <div className="native-chat-appearance relative h-32 overflow-hidden bg-chat-pane px-4 pt-3 text-sm text-chat-foreground [container-type:inline-size]">
        <p>
          The reconnect path retries the relay handshake before it replays buffered output, so a
          stalled socket shows up as a slow first frame rather than a dropped session. Releasing the
          lock on disconnect fixes the overnight case.
        </p>
        <NativeChatLeftOffPin at={at} shown going={false} came={came} onGo={noop} onClose={noop} />
      </div>
    )
  })

export const wide = pin(640, { count: 8, more: false })
/** The sign and the count alone. */
export const narrow = pin(320, { count: 8, more: false })
/** It began before the loaded rows. */
export const longAgo = pin(640, { count: 240, more: true })
