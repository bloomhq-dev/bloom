// What each bot may do with its services, saved a second time apart from its record (the profile's
// `botServices`, by bot id). A build from before the choice saves records without it but leaves a
// profile key it doesn't know, so after a rollback and back nobody has more than the owner gave.
import type { Bot } from '../../bot-types'
import { isPlainRecord } from '../../validation/plain-record'
import { BotServicesSchema, NO_BOT_SERVICES } from './bot-services'

export type BotServicesStore = Record<string, unknown>

/** A record that lost its choice gets it back; one that can't be read here is nothing, never all. */
export function withStoredBotServices(bot: Bot, store: unknown): Bot {
  if (bot.services !== undefined || store === undefined) {
    return bot
  }
  if (isPlainRecord(store) && !Object.hasOwn(store, bot.id)) {
    return bot
  }
  const kept = BotServicesSchema.safeParse(isPlainRecord(store) ? store[bot.id] : undefined)
  return { ...bot, services: kept.success ? kept.data : NO_BOT_SERVICES }
}

/** The store after these bots are saved. An entry only goes with its bot (`removeBotServices`). */
export function keepBotServices(
  bots: readonly Bot[],
  store: unknown
): BotServicesStore | undefined {
  const chosen = bots.flatMap(({ id, services }) => (services ? [[id, services] as const] : []))
  if (chosen.length === 0) {
    return isPlainRecord(store) ? store : undefined
  }
  return { ...(isPlainRecord(store) ? store : {}), ...Object.fromEntries(chosen) }
}

export function removeBotServices(store: unknown, botId: string): BotServicesStore | undefined {
  if (!isPlainRecord(store)) {
    return undefined
  }
  const { [botId]: _gone, ...rest } = store
  return Object.keys(rest).length > 0 ? rest : undefined
}
