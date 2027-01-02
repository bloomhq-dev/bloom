import type { AcpDialect } from '../acp/acp-dialects/acp-dialect'
import { acpErrorDataWords } from '../acp/transport/acp-errors'
import { managedChoice, modelOrigin } from '#shared/inference-providers/model-origin'

/** A failed turn says which provider refused it; another one never takes over. */
export function withProviderNamedFailures(
  agent: string,
  dialect: AcpDialect,
  currentModel: () => string | undefined
): AcpDialect {
  const provider = () => modelOrigin(agent, currentModel()).provider
  return {
    ...dialect,
    promptErrorDetail: (error) => {
      const said =
        dialect.promptErrorDetail?.(error) ?? acpErrorDataWords(error.data) ?? error.message
      const name = provider()?.name
      return name && !said.toLowerCase().includes(name.toLowerCase()) ? `${name}: ${said}` : said
    },
    // Bloom holds this key, so a refused one is not the agent being signed out.
    signsInElsewhere: () => managedChoice(agent, currentModel()).kind !== 'unmanaged'
  }
}
