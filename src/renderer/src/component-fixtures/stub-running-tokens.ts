import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'

/** What a computer says its running chats used, by chat id; the others it does not know. */
export function stubRunningTokens(tokens: Readonly<Record<string, number>>): void {
  const byPane = new Map(Object.entries(tokens).map(([id, used]) => [chatPaneKey(id), used]))
  const { runtime } = window.api
  const fallback = runtime.call
  Reflect.set(window.api, 'runtime', {
    ...runtime,
    call: async (request: Parameters<typeof fallback>[0]) => {
      const { params } = request
      if (
        request.method !== 'jobCosts.soFar' ||
        !params ||
        typeof params !== 'object' ||
        !('workers' in params) ||
        !Array.isArray(params.workers)
      ) {
        return fallback(request)
      }
      const workers: { paneKey: string }[] = params.workers
      return {
        ok: true,
        result: { tokens: workers.map(({ paneKey }) => byPane.get(paneKey) ?? null) }
      }
    }
  })
}
