// What the InstaBox stand-in keeps and answers, and which sizes and fields it takes.
export type Plan = 'free' | 'pro'
export type InstaboxStandInMachine = {
  id: string
  name: string
  state: string
  metadata: Record<string, string>
  createdAt: string
  deleteAfterSeconds: number
  size: { vcpus: number; memMiB: number }
  tokens: Map<string, string>
  closed: boolean
  /** Names of the secrets it was given at its create. */
  secrets: readonly string[]
  leaseSeconds: number | null
}
export type Snapshot = {
  id: string
  name: string
  status: string
  error?: string
  from: string
  size: InstaboxStandInMachine['size']
}
export type Operation = {
  id: string
  machineId: string
  state: string
  error: unknown
  done: Promise<void>
}
export type Reply = { status: number; body?: unknown; headers?: Record<string, string> }
export type Body = Record<string, unknown>

export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly more: {
      retryable?: boolean
      retryAfterSeconds?: number
      operationId?: string
    } = {}
  ) {
    super(message)
  }
}

export function refused({ status, code, message, more }: Refusal): Reply {
  const { retryAfterSeconds } = more
  return {
    status,
    body: {
      error: {
        code,
        message,
        requestId: 'req_1',
        retryable: more.retryable ?? false,
        operationId: more.operationId ?? null,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {})
      }
    },
    ...(retryAfterSeconds ? { headers: { 'retry-after': String(retryAfterSeconds) } } : {})
  }
}

export const CREATE_FIELDS =
  'name metadata snapshotId templateId vcpus memMiB autoSuspendAfterSeconds deleteAfterSeconds vault secrets'.split(
    ' '
  )
export const SIZES: Record<Plan, [number, number][]> = {
  free: [[4, 8192]],
  pro: [
    [4, 8192],
    [2, 4096],
    [8, 16384]
  ]
}

/** Every change but these wants an Idempotency-Key. */
export const needsKey = (method: string, path: string): boolean =>
  method !== 'GET' && !/\/(exec|ssh-tokens|activity-leases)(\/|$)/.test(path)

export function knownFields(body: Body, fields: readonly string[]): void {
  for (const field of Object.keys(body)) {
    if (!fields.includes(field)) {
      throw new Refusal(400, 'unknown_field', `unknown field ${field}`)
    }
  }
}
