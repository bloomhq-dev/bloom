// The same facts seen from the service: which bots have it, and what each may do with it.
import type { BotServiceView } from '#shared/bots/services/bot-services'
import type { BotServicesRead } from './services-reads'

export type ServiceAtBot = { read: BotServicesRead; service: BotServiceView }
export type ServiceGroup = { name: string; detail: string; at: ServiceAtBot[] }

/** One name is one service for the owner; a bot whose address differs says so on its own line. */
export function servicesByName(reads: readonly BotServicesRead[]): ServiceGroup[] {
  const groups = new Map<string, ServiceGroup>()
  for (const read of reads) {
    for (const service of read.view?.services ?? []) {
      const key = service.name.toLowerCase()
      const group = groups.get(key) ?? { name: service.name, detail: service.detail, at: [] }
      group.at.push({ read, service })
      groups.set(key, group)
    }
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export const isUsed = ({ level }: BotServiceView): boolean => level !== 'nothing'
export const offTools = ({ tools, level }: BotServiceView) =>
  level === 'nothing' || level === 'before' ? [] : (tools ?? []).filter((tool) => tool.off)
