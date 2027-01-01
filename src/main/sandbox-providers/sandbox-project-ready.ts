// What a machine needs of the project besides the provider: the person's yes, a prepared machine
// made once per project, and the files Git leaves out when they said those may go too.
import { persistedStore } from '../ssh/application/ssh-application-context'
import { copyEnvFiles } from '../cloud-machines/cloud-env-files'
import { readCloudSettings } from '../cloud-machines/cloud-settings'
import type { PreparedBase } from './sandbox-base-store'
import type { SandboxDoor } from './sandbox-doors'
import { prepareSandboxBase, type PreparationStep } from './sandbox-preparation'
import type { SandboxProviderId } from './sandbox-provider'
import { getSandboxProviderEntry } from './sandbox-provider-catalog'
import { installSandboxServer, sandboxServerVersion } from './sandbox-server-install'
import { getSandboxServices } from './sandbox-services'

/** Trying again does not help. */
export class SandboxNotPossibleError extends Error {}

type OnStep = (step: PreparationStep) => void
type Preparing = {
  done: Promise<PreparedBase>
  stop: AbortController
  waiting: Set<OnStep>
}
const preparing = new Map<string, Preparing>()

const WORDS: Record<PreparationStep, string> = {
  machine: 'Getting the project ready, once: about 3 minutes',
  tools: 'Looking for Git on the machine',
  project: 'Sending the project',
  server: "Putting Bloom's server on it",
  setup: 'Running the setup script',
  check: 'Checking that no sign-in is on it',
  save: 'Saving it for the next machines'
}
export const preparationWords = (step: PreparationStep): string => WORDS[step]

/** The same work for everyone who waits for it; it stops when the last of them no longer does. */
export async function ensureSandboxBase(args: {
  userDataPath: string
  provider: SandboxProviderId
  repoId: string
  signal?: AbortSignal
  onStep?: OnStep
}): Promise<PreparedBase> {
  const key = `${args.provider}:${args.repoId}`
  const onStep: OnStep = (step) => args.onStep?.(step)
  args.signal?.throwIfAborted()
  let mine = preparing.get(key)
  if (!mine) {
    const stop = new AbortController()
    const waiting = new Set<OnStep>()
    const done = prepareOnce(args, stop.signal, (step) => waiting.forEach((say) => say(step)))
    mine = { done, stop, waiting }
    preparing.set(key, mine)
    const forget = (): void => {
      preparing.delete(key)
    }
    done.then(forget, forget)
  }
  const { done, stop, waiting } = mine
  waiting.add(onStep)
  let leave = (): void => {}
  try {
    return await Promise.race([
      done,
      new Promise<never>((_resolve, reject) => {
        leave = () => reject(args.signal?.reason)
        args.signal?.addEventListener('abort', leave, { once: true })
      })
    ])
  } finally {
    args.signal?.removeEventListener('abort', leave)
    waiting.delete(onStep)
    if (waiting.size === 0) {
      stop.abort()
    }
  }
}

async function prepareOnce(
  args: { userDataPath: string; provider: SandboxProviderId; repoId: string },
  signal: AbortSignal,
  onStep: OnStep
): Promise<PreparedBase> {
  const repo = persistedStore?.getRepo(args.repoId)
  if (!repo) {
    throw new SandboxNotPossibleError('This project is not in Bloom any more.')
  }
  const services = await getSandboxServices(args.provider, args.userDataPath)
  const version = await sandboxServerVersion()
  if (!version) {
    throw new SandboxNotPossibleError(
      'This Bloom was built without its server for Linux, so it cannot use a cloud machine.'
    )
  }
  const base = await services.store.find(args.provider, args.repoId)
  if (base?.serverVersion === version) {
    return base
  }
  try {
    return await prepareSandboxBase({
      ...services,
      repoId: repo.id,
      repoPath: repo.path,
      originUrl: repo.gitRemoteIdentity?.remoteUrl ?? null,
      accountAccess: false,
      server: { version, install: (name, door) => installSandboxServer(name, door, signal) },
      signal,
      onStep
    })
  } catch (error) {
    // One from an older Bloom still works: each copy then gets the new server sent.
    if (!base || signal.aborted) {
      throw error
    }
    console.warn('[sandbox-providers] the prepared machine could not be renewed', error)
    return base
  }
}

/** What the runner asks for before and after it makes a machine for this project. */
export function sandboxProjectSteps(
  userDataPath: string,
  provider: SandboxProviderId,
  repoId: string
) {
  const agreed = async () => (await readCloudSettings(userDataPath)).agreed(provider, repoId)
  return {
    ready: async (
      signal: AbortSignal | undefined,
      say: (words: string) => void
    ): Promise<PreparedBase> => {
      if (!(await agreed())) {
        const { name } = getSandboxProviderEntry(provider)
        throw new SandboxNotPossibleError(
          `The code of this project would go to ${name}, another company. Choose ${name} again and say that it may.`
        )
      }
      return ensureSandboxBase({
        userDataPath,
        provider,
        repoId,
        ...(signal ? { signal } : {}),
        onStep: (step) => say(preparationWords(step))
      })
    },
    settle: async (repoPath: string, door: SandboxDoor, projectRoot: string): Promise<void> => {
      if ((await agreed())?.envFiles) {
        await copyEnvFiles(repoPath, door, projectRoot)
      }
    }
  }
}
export type SandboxProjectSteps = ReturnType<typeof sandboxProjectSteps>
