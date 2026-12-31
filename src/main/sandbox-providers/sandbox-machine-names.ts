import { createHash } from 'node:crypto'

/** On every machine Bloom makes, so forgotten ones can be told from the person's own machines. */
export const LABEL_OWNER = 'bloom-install'
export const LABEL_MACHINE = 'bloom-machine'
export const LABEL_ROLE = 'bloom-role'
export type SandboxMachineRole = 'workspace' | 'prepare'

/** Derived from the record's id, so a crash between "create" and its answer still finds the machine.
 *  No project name: at boxd the name is a public web address. */
export function sandboxMachineName(instanceId: string): string {
  return `bloom-${createHash('sha256').update(instanceId).digest('hex').slice(0, 16)}`
}

export function sandboxMachineLabels(
  installId: string,
  name: string,
  role: SandboxMachineRole
): Record<string, string> {
  return { [LABEL_OWNER]: installId, [LABEL_MACHINE]: name, [LABEL_ROLE]: role }
}
