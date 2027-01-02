// Whose limits an automation of a project keeps: those of the bot that made it or last changed what
// it does. One of a bot itself runs in that bot's home, with that bot's choices.
import { isDeepStrictEqual } from 'node:util'
import type { Automation, AutomationUpdateInput } from '#shared/automations/automation-definition'
import { mayChooseServices } from '../../../../bots/services/owner-devices'
import {
  isSameStarter,
  noteAutomation,
  noteMakerNotKept,
  starterNow,
  starterOfAutomation,
  type Starter
} from '../../../../bots/services/bot-that-started'
import type { RpcContext } from '../../core'
import { isPersonRpcCaller } from '../../callers/rpc-caller-identity'
import { TIME_AND_NAME } from './runs-in-caller-chat'

type Changed = Pick<Automation, 'id' | 'bot' | 'prompt'>

const isByCommand = (context: RpcContext): boolean =>
  context.plugin === undefined && !isPersonRpcCaller(context)

const isRewritten = (automation: Changed, updates: AutomationUpdateInput): boolean =>
  updates.prompt !== undefined && updates.prompt !== automation.prompt

/** After a change: instructions the owner wrote anew are theirs; any other leaves the limits. */
export function automationRewrittenByOwner(
  context: RpcContext,
  before: Changed,
  updates: AutomationUpdateInput
): void {
  if (
    !before.bot &&
    !isByCommand(context) &&
    isRewritten(before, updates) &&
    mayChooseServices(context)
  ) {
    noteAutomation(before.id, null)
  }
}

/** Keeps the maker of a new one. Without that note it would count as the owner's, so it goes again. */
export async function keepMakerOfNew(
  context: RpcContext,
  caller: string | undefined,
  automation: Changed,
  remove: () => Promise<unknown>
): Promise<void> {
  try {
    await keepAutomationMaker(context, caller, automation)
  } catch (error) {
    noteMakerNotKept(automation.id)
    await remove().catch((failure: unknown) =>
      console.warn('[bot-services] an automation without a known maker is still there', failure)
    )
    throw error
  }
}

/** Changes under way, by automation: while another one is, its note stays. */
const changing = new Map<string, number>()

/** Changes one that is there, with its maker kept first; a change that fails leaves the limits as they were. */
export async function changeWithMaker<T>(
  context: RpcContext,
  caller: string | undefined,
  automation: Changed,
  updates: AutomationUpdateInput,
  change: () => Promise<T>
): Promise<T> {
  const { id } = automation
  const asItWas = structuredClone(automation)
  changing.set(id, (changing.get(id) ?? 0) + 1)
  let before: Starter | undefined
  try {
    before = await keepAutomationMaker(context, caller, automation, updates)
    return await change()
  } catch (error) {
    if (before !== undefined && changing.get(id) === 1) {
      putBack(context, asItWas, before)
    }
    throw error
  } finally {
    const others = (changing.get(id) ?? 1) - 1
    if (others > 0) {
      changing.set(id, others)
    } else {
      changing.delete(id)
    }
  }
}

/** Only while the automation itself is as it was: a change can fail after it was saved. */
function putBack(context: RpcContext, automation: Changed, before: Starter): void {
  try {
    const now = context.runtime.parts.commands.automations.show(automation.id)
    if (isDeepStrictEqual(now, automation)) {
      noteAutomation(automation.id, before)
    }
  } catch (error) {
    console.warn('[bot-services] an automation keeps the limits of a change that failed', error)
  }
}

/** Once it is made, and before a change, so that it never runs with new instructions under an old maker.
 *  Answers who it was before, if that changed. */
export async function keepAutomationMaker(
  context: RpcContext,
  caller: string | undefined,
  automation: Changed,
  /** Absent for a new one. */
  updates?: AutomationUpdateInput
): Promise<Starter | undefined> {
  if (automation.bot || !isByCommand(context)) {
    return undefined
  }
  const changes =
    !updates ||
    Object.entries(updates).some(
      ([field, value]) => value !== undefined && !TIME_AND_NAME.test(field)
    )
  if (!changes) {
    return undefined
  }
  await context.runtime.parts.chatHost?.ensureStructuredAgentSessionHost()
  const evidence = context.orchestrationCompatibilityEvidence
  const starter = starterNow(true, {
    ...evidence,
    ...(caller ? { agentSessionId: caller } : {})
  })
  // An agent of the owner changing what a bot made does not make it the owner's.
  if (!starter) {
    return undefined
  }
  const before = starterOfAutomation(automation.id)
  const ofTwo =
    before !== null &&
    updates !== undefined &&
    !isRewritten(automation, updates) &&
    !isSameStarter(before, starter)
  const after = ofTwo ? 'unknown' : starter
  noteAutomation(automation.id, after)
  return isSameStarter(before, after) ? undefined : before
}
