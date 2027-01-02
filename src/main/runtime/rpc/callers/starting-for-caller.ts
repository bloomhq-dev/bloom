import {
  isStartingFor,
  noteStartedFor,
  starterNow,
  starterOfCommand,
  startingFor
} from '../../../bots/services/bot-that-started'
import { readAgentSessionRecordStore } from '../../orchestration/addressing/session-lineage/structured-session-lineage'
import type { RpcContext } from '../core'
import { isPersonRpcCaller } from './rpc-caller-identity'

/** Runs what may start an agent, so that one a bot's command starts gets what that bot may. */
export async function startingForCaller<T>(
  context: RpcContext,
  start: () => Promise<T>
): Promise<T> {
  if (context.plugin !== undefined || isPersonRpcCaller(context) || isStartingFor()) {
    return start()
  }
  const place = context.orchestrationCompatibilityEvidence
  if (place?.agentSessionId) {
    await context.runtime.parts.chatHost?.ensureStructuredAgentSessionHost()
  }
  return startingFor(starterOfCommand(place), start)
}

/** For a chat a command makes without the launch; one that is there already keeps its starter. */
export async function noteChatOfCommand(context: RpcContext, sessionId: string): Promise<void> {
  if (context.plugin !== undefined || isPersonRpcCaller(context)) {
    return
  }
  await context.runtime.parts.chatHost.ensureStructuredAgentSessionHost()
  if (!readAgentSessionRecordStore()?.getRecord(sessionId)) {
    noteStartedFor(sessionId, starterNow(true, context.orchestrationCompatibilityEvidence))
  }
}
