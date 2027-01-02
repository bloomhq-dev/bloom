import {
  ChatContextGetParams,
  ChatContextSetParams
} from '#shared/rpc-contract/chat-context/chat-context-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { chooseChatContext, readChatContext } from '../../../../chat-context/chat-context'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { defineMethod } from '../../core'

const settingsOf = (runtime: OrcaRuntimeService) => runtime.parts.host.store?.getSettings() ?? {}

export const CHAT_CONTEXT_METHODS = [
  defineMethod({
    name: 'chatContext.get',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: ChatContextGetParams,
    handler: ({ sessionId }, { runtime }): Promise<RpcResultByMethod['chatContext.get']> =>
      readChatContext(sessionId, settingsOf(runtime))
  }),
  defineMethod({
    name: 'chatContext.set',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: ChatContextSetParams,
    handler: (
      { sessionId, model, size },
      { runtime }
    ): Promise<RpcResultByMethod['chatContext.set']> =>
      chooseChatContext(sessionId, model, size, settingsOf(runtime))
  })
]
