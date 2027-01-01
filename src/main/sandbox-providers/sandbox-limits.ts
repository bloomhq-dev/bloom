import { EnvironmentProviderError } from '../environment-providers/environment-provider-driver'
import { LABEL_OWNER } from './sandbox-machine-names'
import type { SandboxMachine, SandboxProvider } from './sandbox-provider'

export type SandboxLimits = {
  maxMachines: number
  /** Whole units of the provider's currency per calendar month; null for no limit. */
  maxPerMonth: number | null
}

export const DEFAULT_SANDBOX_LIMITS: SandboxLimits = { maxMachines: 10, maxPerMonth: 20 }

const startOfMonth = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()))

/** Checked before anything is made. The money figure lags up to about 25 minutes at boxd, so this
 *  stops the next machine, not a running one; the stop for a running one is at the provider. */
export async function assertWithinLimits(
  provider: SandboxProvider,
  installId: string,
  limits: SandboxLimits,
  now = new Date()
): Promise<void> {
  const [machines, spend] = await Promise.all([
    provider.list({ [LABEL_OWNER]: installId }),
    limits.maxPerMonth === null ? null : provider.spend?.(startOfMonth(now))
  ])
  if (machines.length >= limits.maxMachines) {
    throw new EnvironmentProviderError(
      'limit_reached',
      `Bloom already has ${machines.length} machines there, which is your limit. Delete one, or raise the limit.`,
      'machine_limit'
    )
  }
  if (spend && limits.maxPerMonth !== null && spend.total >= limits.maxPerMonth) {
    throw new EnvironmentProviderError(
      'limit_reached',
      `This month's ${spend.currency} ${limits.maxPerMonth} is used up. Raise the limit to start another machine.`,
      'spend_limit'
    )
  }
}

export type SandboxMachineRow = SandboxMachine & {
  /** No workspace in Bloom belongs to it: made by a create that never finished, or left behind. */
  forgotten: boolean
  spent: number | null
}

export async function listSandboxMachines(
  provider: SandboxProvider,
  installId: string,
  knownMachineNames: ReadonlySet<string>,
  now = new Date()
): Promise<{ rows: SandboxMachineRow[]; currency: 'EUR' | 'USD' | null; total: number | null }> {
  const [machines, spend] = await Promise.all([
    provider.list({ [LABEL_OWNER]: installId }),
    // The list matters more than the amounts: without them it still shows what runs.
    provider.spend?.(startOfMonth(now)).catch(() => null)
  ])
  return {
    rows: machines.map((machine) => ({
      ...machine,
      forgotten: !knownMachineNames.has(machine.name),
      spent: spend?.byMachine.get(machine.id) ?? null
    })),
    currency: spend?.currency ?? null,
    total: spend?.total ?? null
  }
}
