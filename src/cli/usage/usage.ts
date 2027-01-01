import { isMethodUnknown } from '#shared/older-versions/hosts-before'
import { getProviderDisplayName } from '#shared/agent-usage/display/usage-provider-windows'
import { getOptionalStringFlag } from '../arguments/flags'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'

type UsageTracking = { keepsTrack: boolean; agents: string[]; limits: string[] }

function wantedTracking(track: string | undefined): boolean | null {
  if (track !== undefined && track !== 'on' && track !== 'off') {
    throw new RuntimeClientError('invalid_argument', '--track takes on or off.')
  }
  return track === undefined ? null : track === 'on'
}

const formatTracking = ({ keepsTrack, agents, limits }: UsageTracking): string =>
  [
    `Keep track of tokens: ${keepsTrack ? `on (${agents.join(', ')})` : 'off'}`,
    `Limits known: ${limits.join(', ') || 'none'}`
  ].join('\n')

export const USAGE_HANDLERS: Record<string, CommandHandler> = {
  usage: async ({ flags, client, json }) => {
    const wanted = wantedTracking(getOptionalStringFlag(flags, 'track'))
    try {
      if (wanted !== null) {
        await client.call('usagePage.setReading', { on: wanted })
      }
      const response = await client.call('usagePage.read', { period: 'now' })
      const agents = response.result.agentsOn ?? []
      const result: UsageTracking = {
        keepsTrack: agents.length > 0,
        agents,
        limits: response.result.limits.map(({ reading }) =>
          getProviderDisplayName(reading.provider)
        )
      }
      printResult({ ...response, result }, json, formatTracking)
    } catch (error) {
      if (isMethodUnknown(error)) {
        throw new RuntimeClientError(
          'incompatible_runtime',
          'This computer has a version without Stats & usage. Update it and try again.'
        )
      }
      throw error
    }
  }
}
