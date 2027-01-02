// A built-in provider behind the same four steps as a shell recipe, so records, crash recovery,
// sleep and wake with the workspace, and removal are the ones Orca already has.
import type { RecipeSteps } from '../environment-providers/recipe-steps'
import type {
  EphemeralVmRecipeCleanupResult,
  EphemeralVmRecipeContext
} from '#shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-runner'
import type { EphemeralVmRecipeResult } from '#shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import type { OrcaVmRecipe } from '#shared/workspace-setup/orca-yaml-hook-types'
import { errorMessage } from '#shared/errors/error-message'
import type { PreparedBase, SandboxBaseStore } from './sandbox-base-store'
import type { SandboxDoor, SandboxDoors } from './sandbox-doors'
import type { SandboxProjectSteps } from './sandbox-project-ready'
import { assertWithinLimits, type SandboxLimits } from './sandbox-limits'
import { sandboxMachineLabels, sandboxMachineName } from './sandbox-machine-names'
import {
  buildFindUnsavedWorkCommand,
  fetchUnsavedWork,
  parseUnsavedWork,
  resolveStart,
  sendProject,
  UNSAVED_WORK_TIMEOUT_MS
} from './sandbox-project-transfer'
import type { SandboxMachine, SandboxProvider } from './sandbox-provider'

export type SandboxRunnerServices = {
  provider: SandboxProvider
  doors: SandboxDoors
  store: SandboxBaseStore
  limits: SandboxLimits
  /** Names of secrets at the provider that new machines may use. */
  secrets?: readonly string[]
}

/** Deletes the machine by itself if Bloom stops before the workspace is on record as finished. */
const UNFINISHED_DELETE_AFTER_SECONDS = 15 * 60
/** Only counts once Bloom lets go: an open connection is traffic. */
const SLEEP_AFTER_IDLE_SECONDS = 15 * 60

type CreateArgs = Parameters<RecipeSteps['runCreate']>[0]
type CreateResult = Awaited<ReturnType<RecipeSteps['runCreate']>>
type StepArgs = Parameters<RecipeSteps['runSuspend']>[0]
type ResumeResult = Awaited<ReturnType<RecipeSteps['runResume']>>

const CHECKOUT_TIMEOUT_MS = 60_000
const NO_OUTPUT = { stdout: '', stderr: '', exitCode: null, signal: null }

export class SandboxRecipeRunner implements RecipeSteps {
  constructor(
    private readonly recipe: Pick<OrcaVmRecipe, 'id' | 'name' | 'checkoutMode'>,
    private readonly repoPath: string,
    private readonly services: () => Promise<SandboxRunnerServices>,
    /** Only a create needs it: the prepared machine is per project. */
    private readonly repoId?: string,
    private readonly project?: SandboxProjectSteps
  ) {}

  async runCreate(args: CreateArgs): Promise<CreateResult> {
    const context: EphemeralVmRecipeContext = {
      ...args.context,
      recipeId: this.recipe.id,
      repoPath: this.repoPath
    }
    let made: { machine: SandboxMachine; base: PreparedBase } | null = null
    try {
      if (!context.instanceId) {
        throw new Error('A machine needs a record before it is made.')
      }
      const { provider, doors, store, limits, secrets } = await this.services()
      const say = (words: string): void => args.onStderr?.(`${words}\n`)
      const base = this.project
        ? await this.project.ready(args.signal, say)
        : this.repoId
          ? await store.find(provider.id, this.repoId)
          : null
      if (!base) {
        throw new Error(`${this.recipe.name} has no prepared machine for this project yet.`)
      }
      const installId = await store.installId()
      const name = sandboxMachineName(context.instanceId)
      const [start, publicKey] = await Promise.all([
        resolveStart(this.repoPath, context.expectedRefHead ?? context.ref),
        doors.publicKeyFor(name),
        assertWithinLimits(provider, installId, limits)
      ])
      args.signal?.throwIfAborted()
      // From here a machine can exist, so the record has to stay whatever happens.
      args.onSpawn?.()
      say('Starting the machine')
      const machine = await provider.create(
        {
          name,
          from: { ref: base.ref },
          labels: sandboxMachineLabels(installId, name, 'workspace'),
          accountAccess: base.accountAccess,
          ...(secrets?.length ? { secrets } : {}),
          deleteAfterSeconds: UNFINISHED_DELETE_AFTER_SECONDS,
          sleepAfterIdleSeconds: SLEEP_AFTER_IDLE_SECONDS
        },
        args.signal
      )
      made = { machine, base }
      say('Connecting')
      const door = await doors.open(name, await provider.openSsh(machine.id, publicKey))
      if (start.sha !== base.startSha) {
        say('Bringing the newest commits')
        await sendProject(this.repoPath, door, base.projectRoot, start)
      }
      if (context.branch) {
        const made = await provider.run(
          machine.id,
          `cd ${quoted(base.projectRoot)} && git checkout -q -B ${quoted(context.branch)} ${start.sha}`,
          CHECKOUT_TIMEOUT_MS
        )
        if (made.exitCode !== 0) {
          throw new Error(
            `The branch could not be made on the machine. ${made.stderr.trim().slice(-300)}`
          )
        }
      }
      await this.project?.settle(this.repoPath, door, base.projectRoot)
      args.signal?.throwIfAborted()
      await provider.setDeleteTimer?.(machine.id, null)
      return {
        ok: true,
        context,
        result: this.toResult(machine, base.projectRoot, door),
        stdout: '',
        stderr: ''
      }
    } catch (error) {
      return {
        ok: false,
        context,
        ...NO_OUTPUT,
        error: args.signal?.aborted ? 'Provisioning cancelled.' : errorMessage(error),
        // With a result the caller deletes the machine at once and keeps the row if that fails.
        ...(made ? { recipeResult: this.toResult(made.machine, made.base.projectRoot, null) } : {})
      }
    }
  }

  async runSuspend(args: StepArgs): Promise<EphemeralVmRecipeCleanupResult> {
    return this.step(async ({ provider, doors }) => {
      const machine = await this.requireMachine(provider, args)
      await doors.closeSocket(machine.name)
      if (machine.state !== 'asleep') {
        await provider.sleep(machine.id)
      }
    })
  }

  async runResume(args: StepArgs): Promise<ResumeResult> {
    try {
      const { provider, doors } = await this.services()
      const machine = await this.requireMachine(provider, args)
      if (machine.state !== 'running') {
        await provider.wake(machine.id)
      }
      const publicKey = await doors.publicKeyFor(machine.name)
      const door = await doors.open(machine.name, await provider.openSsh(machine.id, publicKey))
      return {
        ok: true,
        skipped: false,
        context: args.context,
        result: this.toResult(machine, projectRootOf(args.recipeResult), door),
        stdout: '',
        stderr: ''
      }
    } catch (error) {
      return {
        ok: false,
        skipped: false,
        context: args.context,
        ...NO_OUTPUT,
        error: errorMessage(error)
      }
    }
  }

  /** Never deletes work nobody has: what is not in the base or pushed comes to this Mac first, and
   *  a machine that cannot be asked stays. */
  async runDestroy(args: StepArgs): Promise<EphemeralVmRecipeCleanupResult> {
    return this.step(async ({ provider, doors }) => {
      const name = nameFor(args.context)
      const machine = await provider.find(machineIdOf(args.recipeResult) ?? name)
      if (machine) {
        // Without a result the workspace never opened, so nobody can have worked there.
        if (args.recipeResult && 'connection' in args.recipeResult) {
          await this.rescue(provider, doors, machine, projectRootOf(args.recipeResult), args)
        }
        await provider.remove(machine.id)
      }
      await doors.forget(name)
    })
  }

  private async rescue(
    provider: SandboxProvider,
    doors: SandboxDoors,
    machine: SandboxMachine,
    projectRoot: string,
    args: StepArgs
  ): Promise<void> {
    if (machine.state !== 'running') {
      await provider.wake(machine.id)
    }
    const answer = await provider.run(
      machine.id,
      buildFindUnsavedWorkCommand(projectRoot),
      UNSAVED_WORK_TIMEOUT_MS
    )
    const unsaved = answer.exitCode === 0 ? parseUnsavedWork(answer.stdout) : null
    if (unsaved === null) {
      throw new Error(
        `The machine was kept, because Bloom could not check it for unsaved work. ${answer.stderr.trim().slice(-300)}`.trim()
      )
    }
    if (unsaved.length === 0) {
      return
    }
    const door =
      doors.get(machine.name) ??
      (await doors.open(
        machine.name,
        await provider.openSsh(machine.id, await doors.publicKeyFor(machine.name))
      ))
    const kept = await fetchUnsavedWork(this.repoPath, door, projectRoot, machine.name, unsaved)
    args.onStderr?.(`Unsaved work is kept in this project under:\n${kept.join('\n')}\n`)
  }

  private async requireMachine(provider: SandboxProvider, args: StepArgs): Promise<SandboxMachine> {
    const machine = await provider.find(machineIdOf(args.recipeResult) ?? nameFor(args.context))
    if (!machine) {
      throw new Error(`This machine no longer exists at ${this.recipe.name}.`)
    }
    return machine
  }

  private async step(
    run: (services: SandboxRunnerServices) => Promise<void>
  ): Promise<EphemeralVmRecipeCleanupResult> {
    try {
      await run(await this.services())
      return { ok: true, skipped: false, ...NO_OUTPUT }
    } catch (error) {
      return { ok: false, skipped: false, ...NO_OUTPUT, error: errorMessage(error) }
    }
  }

  private toResult(
    machine: SandboxMachine,
    projectRoot: string,
    door: SandboxDoor | null
  ): EphemeralVmRecipeResult {
    return {
      ...(this.recipe.checkoutMode === 'provisioned-root'
        ? { schemaVersion: 2 as const, checkoutMode: this.recipe.checkoutMode }
        : { schemaVersion: 1 as const }),
      connection: {
        type: 'ssh',
        projectRoot,
        target: {
          label: this.recipe.name,
          host: door?.host ?? machine.name,
          port: door?.port ?? 22,
          username: door?.username ?? '',
          ...(door
            ? {
                identityFile: door.identityFile,
                identitiesOnly: true,
                ...(door.proxyCommand ? { proxyCommand: door.proxyCommand } : {})
              }
            : {})
        }
      },
      userData: { machineId: machine.id, machineName: machine.name }
    }
  }
}

const quoted = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`

function nameFor(context: EphemeralVmRecipeContext): string {
  if (!context.instanceId) {
    throw new Error('This record does not say which machine it is about.')
  }
  return sandboxMachineName(context.instanceId)
}

function machineIdOf(result: EphemeralVmRecipeResult | undefined): string | null {
  const id = result?.userData?.machineId
  return typeof id === 'string' ? id : null
}

function projectRootOf(result: EphemeralVmRecipeResult | undefined): string {
  if (!result || !('connection' in result)) {
    throw new Error('This record does not say where the project is on the machine.')
  }
  return result.connection.projectRoot
}
