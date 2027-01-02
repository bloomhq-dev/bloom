// The file name of a small program; src/shared/bloom/program-name.ts is the same rule inside the app.
const programName = (name, platform = process.platform) =>
  platform === 'darwin' ? name.replace(/^orca-/, 'bloom-') : name

module.exports = { programName }
