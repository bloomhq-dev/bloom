// What Bloom shows and keeps about machines at another company: InstaBox first, boxd next to it.
export const CLOUD_PROVIDERS = ['instabox', 'boxd'] as const
export type CloudProviderId = (typeof CLOUD_PROVIDERS)[number]

/** InstaBox's own name for the token of Claude that the person keeps there. Bloom never has its value. */
export const CLAUDE_TOKEN_SECRET = 'CLAUDE_CODE_OAUTH_TOKEN'

export const DEFAULT_CLOUD_LIMITS = { maxMachines: 10, maxPerMonth: 20 }
export const MOST_CLOUD_MACHINES = 100
export const SLEEP_AFTER_QUIET_MINUTES = 15

/** Where the workers of a chat or a bot run: `here`, `server:<id>`, or a provider. */
export type WorkersOn = 'here' | `server:${string}` | CloudProviderId

/** A new workspace there is a recipe of this name; see sandbox-switch.ts. */
export const cloudProviderOfRecipe = (
  recipeId: string | null | undefined
): CloudProviderId | null => CLOUD_PROVIDERS.find((id) => recipeId === `sandbox-${id}`) ?? null

export const isCloudProvider = (value: unknown): value is CloudProviderId =>
  CLOUD_PROVIDERS.some((id) => id === value)

export const CLOUD_PROVIDER_NAMES: Record<CloudProviderId, string> = {
  instabox: 'InstaBox',
  boxd: 'boxd'
}

/** The provider of a machine's server, by the name its recipe gave it. */
export const cloudProviderOfName = (name: string): CloudProviderId | null =>
  CLOUD_PROVIDERS.find((id) => CLOUD_PROVIDER_NAMES[id] === name) ?? null

export const CLOUD_JOB_STATES = [
  'waiting',
  'starting',
  'working',
  'asks',
  'done',
  'failed',
  'stopped'
] as const
export type CloudJobState = (typeof CLOUD_JOB_STATES)[number]

/** What a job that is starting does now, in the order it happens. */
export const CLOUD_JOB_STEPS = ['prepare', 'machine', 'connect', 'project', 'agent'] as const
export type CloudJobStep = (typeof CLOUD_JOB_STEPS)[number]

export type CloudMachineView = {
  provider: CloudProviderId
  /** The provider's own ID. */
  id: string
  name: string
  state: 'starting' | 'running' | 'asleep' | 'failed'
  since: number | null
  spent: number | null
  /** The job or workspace it belongs to; null for one nobody in Bloom knows. */
  title: string | null
  jobId: string | null
  /** The server of a workspace the person opened there; deleting that deletes the machine. */
  environmentId: string | null
}

export type CloudJobView = {
  id: string
  provider: CloudProviderId
  title: string
  repoId: string
  project: string
  /** Waits until the person agrees to send this project there. */
  needsOk: boolean
  /** The chat that asked for it; an older host does not say. */
  chat?: string | null
  agent: string | null
  state: CloudJobState
  step: CloudJobStep | null
  createdAt: number
  changedAt: number
  /** The branch its work comes home as, and whether it is there. */
  branch: string
  home: { commits: number } | null
  machine: 'none' | 'awake' | 'asleep' | 'gone'
  machineId: string | null
  environmentId: string | null
  workspaceId: string | null
  dispatchId: string | null
  taskId: string
  why: string | null
  spent: number | null
}

export type CloudProviderView = {
  id: CloudProviderId
  name: string
  /** It was only tried against a stand-in so far. */
  untried: boolean
  keyPage: string
  website: string
  connected: boolean
  limits: { maxMachines: number; maxPerMonth: number | null }
  /** The rest comes from the provider itself; null when it was not asked or did not answer. */
  account: {
    label: string
    plan: 'free' | 'paid' | null
    /** How many the plan allows; null for no limit it tells. */
    planMachines: number | null
    /** Whether the token of Claude is kept there, by its name; null when it cannot be seen. */
    claudeToken: boolean | null
    /** Claude refused that token on a machine, and nothing went well or was replaced since. */
    claudeRefused?: true
  } | null
  /** Why it did not answer, in words for a person. */
  trouble: { kind: 'key' | 'unreachable' | 'other'; text: string } | null
  currency: 'EUR' | 'USD' | null
  spent: number | null
}

export type CloudView = {
  providers: CloudProviderView[]
  jobs: CloudJobView[]
  machines: CloudMachineView[]
}

export const isCloudJobOpen = (state: CloudJobState): boolean =>
  state === 'waiting' || state === 'starting' || state === 'working' || state === 'asks'
