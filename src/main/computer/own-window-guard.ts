import { RuntimeClientError } from './runtime-client-error'
import { callComputerSidecarListWindows } from './sidecar-transport/sidecar-client'

/** Set by the process that has the window; this file also runs where there is none. */
let isSecretInWindow = (): boolean => false
export function closeOwnWindowWhen(isSecret: () => boolean): void {
  isSecretInWindow = isSecret
}

/** While a token or a new key may show in Bloom, an agent can neither look at Bloom's window nor type in it. */
export async function refuseOwnWindowWithSecret({ app }: { app: string }): Promise<void> {
  if (
    isSecretInWindow() &&
    (await callComputerSidecarListWindows({ app })).app.pid === process.pid
  ) {
    throw new RuntimeClientError(
      'app_blocked',
      'The person has a private terminal or a page with a new key open in Bloom, so its window is closed to agents until they are done. Do not look for another way to see it.'
    )
  }
}
