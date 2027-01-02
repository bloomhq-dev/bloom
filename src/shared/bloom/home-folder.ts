/** The folder in the person's home that holds their projects and workspaces; start.cjs of the DMG chooses it. */
export function homeFolderName(): string {
  return (typeof process !== 'undefined' && process.env?.ORCA_BLOOD_HOME_FOLDER) || 'orca'
}
