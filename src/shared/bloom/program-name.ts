/** Activity Monitor shows these names, so on a Mac the small programs carry Bloom's; config/bloom-program-name.cjs names the files. */
export function programName(name: string, platform: string = process.platform): string {
  return platform === 'darwin' ? name.replace(/^orca-/, 'bloom-') : name
}

/** True for both names: a program of an earlier version can still run. */
export function isProgram(file: string, name: string): boolean {
  return file === name || file === programName(name, 'darwin')
}
