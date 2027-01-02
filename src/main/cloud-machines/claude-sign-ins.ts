// How Claude's sign-in goes on the machines, from what each machine says of its own turns. A token that is there is
// not one that works, and InstaBox cannot tell.
import { z } from 'zod'
import type { CloudProviderId } from '#shared/cloud-machines/cloud-machines'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { classifyClaudeTerminalAuthFailure } from '../claude/structured/journal/claude-auth-error-classification'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { CloudSettings } from './cloud-settings'

const CALL_TIMEOUT_MS = 30_000
/** Enough for the end of one turn. */
const LAST_ITEMS = 20

const EndedTurn = lazyZodSchema(() =>
  z.object({
    agentType: z.literal('claude'),
    orcaSessionId: z.string().optional(),
    mainAgent: z.object({
      state: z.literal('done'),
      outcome: z.enum(['success', 'failure']),
      stateStartedAt: z.number(),
      failure: z.object({ error: z.string(), message: z.string().optional() }).optional()
    })
  })
)
type EndedTurn = z.infer<typeof EndedTurn>

const LastItems = lazyZodSchema(() =>
  z.object({
    page: z.object({
      items: z.array(
        z.object({
          body: z.object({
            failure: z
              .object({
                kind: z.string(),
                detail: z.object({ text: z.string() }).optional().catch(undefined)
              })
              .optional()
              .catch(undefined)
          })
        })
      )
    })
  })
)

/** Whether Claude's servers refused the sign-in itself. A machine without any sign-in, a limit or an outage says
 *  nothing of the token. */
export function saysSignInRefused(text: string): boolean {
  const kind = classifyClaudeTerminalAuthFailure({ error: 'authentication_failed', message: text })
  return (
    !/not logged in/i.test(text) &&
    (kind === 'signedOut' ||
      (kind === 'auth_unconfirmed' &&
        /\b401\b|invalid bearer token|token (?:has |was )?(?:been )?(?:expired|revoked)/i.test(
          text
        )))
  )
}

export class ClaudeSignIns {
  /** Up to where each machine was read; only so that an old failure is not asked for again. */
  private readonly readUntil = new Map<string, number>()

  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly settings: CloudSettings
  ) {}

  /** From the rows of `worktree.ps`. True when this look is the first to see that the token is refused. */
  async look(
    provider: CloudProviderId,
    environmentId: string,
    worktrees: readonly unknown[]
  ): Promise<boolean> {
    let isNew = false
    for (const turn of endedTurns(worktrees)) {
      const { secrets, claudeSignIn: known } = this.settings.of(provider)
      const { stateStartedAt: at, outcome } = turn.mainAgent
      if (
        secrets.length === 0 ||
        at <= Math.max(known?.at ?? 0, this.readUntil.get(environmentId) ?? 0)
      ) {
        continue
      }
      const failed =
        outcome === 'failure' && saysSignInRefused(await this.whyOf(environmentId, turn))
      this.readUntil.set(environmentId, at)
      // A later turn that went well on any machine had the same token.
      if (failed || (known?.failed && outcome === 'success')) {
        await this.note(provider, failed, at)
        isNew ||= failed && known?.failed !== true
      }
    }
    return isNew
  }

  /** What a machine says of an earlier turn no longer counts. */
  replaced(provider: CloudProviderId): Promise<void> {
    return this.note(provider, false, Date.now())
  }

  private note(provider: CloudProviderId, failed: boolean, at: number): Promise<void> {
    return this.settings.setProvider(provider, {
      ...this.settings.of(provider),
      claudeSignIn: { at, failed }
    })
  }

  /** A terminal's row carries Claude's own words; for a chat they stand in its history. */
  private async whyOf(environmentId: string, turn: EndedTurn): Promise<string> {
    if (turn.mainAgent.failure) {
      const { error, message } = turn.mainAgent.failure
      return error === 'authentication_failed' ? (message ?? '') : ''
    }
    if (!turn.orcaSessionId) {
      return ''
    }
    const answer = LastItems.safeParse(
      await this.runtime.parts.orchestration.callOrchestrationWorkerServer(
        environmentId,
        'agentSession.history',
        { sessionId: turn.orcaSessionId, direction: 'tail', limit: LAST_ITEMS },
        CALL_TIMEOUT_MS
      )
    )
    const failures = answer.success
      ? answer.data.page.items.flatMap(({ body }) => body.failure ?? [])
      : []
    return failures.findLast(({ kind }) => kind !== 'providerRetrying')?.detail?.text ?? ''
  }
}

function endedTurns(worktrees: readonly unknown[]): EndedTurn[] {
  return worktrees
    .flatMap((row) =>
      row && typeof row === 'object' && 'agents' in row && Array.isArray(row.agents)
        ? row.agents
        : []
    )
    .flatMap((agent: unknown) => {
      const turn = EndedTurn.safeParse(agent)
      return turn.success ? [turn.data] : []
    })
    .toSorted((a, b) => a.mainAgent.stateStartedAt - b.mainAgent.stateStartedAt)
}
