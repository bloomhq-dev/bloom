// The first file of the Bloom that is shared as a DMG: gives it a name, ID and folders of its own, then loads Orca.
// The person's home folder stays theirs, so their shell, keys and signed-in agents work.
const { app } = require('electron')
const {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync
} = require('node:fs')
const { homedir } = require('node:os')
const { join } = require('node:path')
const { bloom } = require('./package.json')

const home = homedir()
const env = process.env

/**
 * Not "Bloom": another maker's app can have that name. And no name that ends in ".app": macOS takes such a folder
 * for an app, and closes it for Bloom itself as soon as a signed program in it starts.
 */
function dataFolder(support) {
  const folder = join(support, bloom.data)
  const before = join(support, bloom.id)
  if (!existsSync(folder) && existsSync(before)) {
    try {
      renameSync(before, folder)
    } catch {
      return before
    }
    try {
      // Chats, bots and scripts remember files by the old name.
      symlinkSync(bloom.data, before)
    } catch {
      // Without the link the data is still all there.
    }
  }
  return folder
}

// macOS tells Electron the home folder of the account; with another HOME, everything has to go there.
if (app.getPath('home') !== home) {
  app.setPath('home', home)
  app.setPath('appData', join(home, 'Library/Application Support'))
}
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', dataFolder(join(home, 'Library/Application Support')))
}
const data = app.getPath('userData')
const user = join(home, '.bloom')
const logs = join(home, 'Library/Logs', bloom.id)
for (const folder of [data, user, logs]) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
}
app.setPath('logs', logs)

/** The folder for projects and workspaces. An install from before 2027.1.3 has no note, and keeps ~/orca. */
function homeFolder() {
  const note = join(data, 'home-folder')
  if (!existsSync(note) && !existsSync(join(data, 'orca-profile-index.json'))) {
    // A folder of that name can be the person's own, such as a checkout of Bloom.
    writeFileSync(note, existsSync(join(home, 'bloom')) ? 'bloom-app' : 'bloom')
  }
  return existsSync(note) ? readFileSync(note, 'utf8') : 'orca'
}
env.ORCA_BLOOD_HOME_FOLDER = homeFolder()

// Off for this app: everything that would fetch or install an Orca over it.
env.ORCA_BLOOD_COPY = data
env.ORCA_DISABLE_BUN_AOT_RUNTIME = '1'
env.ORCA_TELEMETRY_DISABLED = '1'

env.ORCA_BLOOD_VERSION = bloom.version
env.ORCA_BLOOD_USER_DIR = user
env.ORCA_BLOOD_PHONE_PORT = '6749'
env.ORCA_DEV_DOCK_TITLE = 'Bloom'
env.ORCA_DEV_MACOS_BUNDLE_ID = bloom.id
env.ORCA_CLI_INSTALL_PATH = existsSync('/usr/local/bin')
  ? '/usr/local/bin/bloom'
  : join(home, '.local/bin/bloom')

require('./out/main/index.js')
