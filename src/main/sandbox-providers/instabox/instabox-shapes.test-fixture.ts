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
