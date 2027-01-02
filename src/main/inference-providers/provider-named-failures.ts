import type { AcpDialect } from '../acp/acp-dialects/acp-dialect'
import { AcpAuthRequiredError, acpErrorDataWords } from '../acp/transport/acp-errors'
import { managedChoice, modelOrigin } from '#shared/inference-providers/model-origin'

/** A failed turn says which provider refused it; another one never takes over. */
export function withProviderNamedFailures(
  agent: string,
  dialect: AcpDialect,
  currentModel: () => string | undefined
): AcpDialect {
  const held = () => managedChoice(agent, currentModel()).kind !== 'unmanaged'
  const named = (said: string) => {
    const name = modelOrigin(agent, currentModel()).provider?.name
    return name && !said.toLowerCase().includes(name.toLowerCase()) ? `${name}: ${said}` : said
  }
  return {
    ...dialect,
    promptErrorDetail: (error) =>
      error instanceof AcpAuthRequiredError && held()
        ? named('the key was refused. Replace it in Settings, Providers.')
        : named(
            dialect.promptErrorDetail?.(error) ?? acpErrorDataWords(error.data) ?? error.message
          ),
    // OpenCode tries the same provider again; the notice says which one it waits for.
    providerRetry: (update) => {
      const retry = dialect.providerRetry?.(update)
      return retry?.cause ? { ...retry, cause: named(retry.cause) } : retry
    },
    // Bloom holds this key, so a refused one is not the agent being signed out.
    signsInElsewhere: held
  }
}
