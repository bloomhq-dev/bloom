// Whose limits an automation of a project keeps: those of the bot that made it or last changed what
// it does. One of a bot itself runs in that bot's home, with that bot's choices.
import type { Automation, AutomationUpdateInput } from '#shared/automations/automation-definition'
import { mayChooseServices } from '../../../../bots/services/owner-devices'
import {
  isSameStarter,
  noteAutomation,
  noteMakerNotKept,
  starterNow,
  starterOfAutomation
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

/** Once it is made, and before a change, so that it never runs with new instructions under an old maker. */
export async function keepAutomationMaker(
  context: RpcContext,
  caller: string | undefined,
  automation: Changed,
  /** Absent for a new one. */
  updates?: AutomationUpdateInput
): Promise<void> {
  if (automation.bot || !isByCommand(context)) {
    return
  }
  const changes =
    !updates ||
    Object.entries(updates).some(
      ([field, value]) => value !== undefined && !TIME_AND_NAME.test(field)
    )
  if (!changes) {
    return
  }
  await context.runtime.parts.chatHost?.ensureStructuredAgentSessionHost()
  const evidence = context.orchestrationCompatibilityEvidence
  const starter = starterNow(true, {
    ...evidence,
    ...(caller ? { agentSessionId: caller } : {})
  })
  // An agent of the owner changing what a bot made does not make it the owner's.
  if (!starter) {
    return
  }
  const before = starterOfAutomation(automation.id)
  const ofTwo =
    before !== null &&
    updates !== undefined &&
    !isRewritten(automation, updates) &&
    !isSameStarter(before, starter)
  noteAutomation(automation.id, ofTwo ? 'unknown' : starter)
}
