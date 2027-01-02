import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { stageCredentialFile } from '../credentials/credential-file-io'
import type { SandboxProviderId } from './sandbox-provider'

const BaseSchema = lazyZodSchema(() =>
  z.object({
    provider: z.enum(['boxd', 'boat', 'instabox']),
    repoId: z.string(),
    ref: z.string(),
    projectRoot: z.string(),
    startSha: z.string(),
    accountAccess: z.boolean(),
    preparedAt: z.number(),
    /** The Bloom whose server it holds; absent when it holds none. */
    serverVersion: z.string().optional()
  })
)
const FileSchema = lazyZodSchema(() =>
  z.object({ installId: z.string(), bases: z.array(BaseSchema) })
)

export type PreparedBase = z.infer<typeof BaseSchema>
type BaseFile = z.infer<typeof FileSchema>

/** Which prepared machine each project has. Holds names only: no key, address or sign-in. */
export class SandboxBaseStore {
  private readonly file: string

  constructor(
    userDataPath: string,
    private readonly newInstallId: () => string
  ) {
    this.file = join(userDataPath, 'sandbox-bases.json')
  }

  async installId(): Promise<string> {
    const saved = await this.read()
    if (saved) {
      return saved.installId
    }
    const installId = this.newInstallId()
    await this.write({ installId, bases: [] })
    return installId
  }

  async find(provider: SandboxProviderId, repoId: string): Promise<PreparedBase | null> {
    const bases = (await this.read())?.bases ?? []
    return bases.find((base) => base.provider === provider && base.repoId === repoId) ?? null
  }

  async save(base: PreparedBase): Promise<void> {
    const installId = await this.installId()
    const others = ((await this.read())?.bases ?? []).filter(
      (each) => each.provider !== base.provider || each.repoId !== base.repoId
    )
    await this.write({ installId, bases: [...others, base] })
  }

  private async read(): Promise<BaseFile | null> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        return null
      }
      throw error
    }
    // A broken file must not read as "nothing prepared": a new install id would hide old machines.
    return FileSchema.parse(JSON.parse(text))
  }

  private async write(file: BaseFile): Promise<void> {
    await stageCredentialFile(this.file, `${JSON.stringify(file, null, 2)}\n`, { durable: true })
  }
}
