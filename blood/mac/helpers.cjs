// Electron's helper processes under the app's own name and with its icon, as Activity Monitor and iStat Menus
// list them. make-app.sh runs it on Bloom, Bloom Dev and the test copies; dmg/electron-builder.cjs on the DMG's app.
//   node blood/mac/helpers.cjs APP NAME ICON.icns
// Electron looks for "NAME Helper" when there is no "Electron Helper", NAME being the app's CFBundleName, so this
// has to be that name. The bundle IDs stay as they are: macOS's permissions hang on them.
const { execFileSync } = require('node:child_process')
const { copyFileSync, existsSync, mkdirSync, renameSync } = require('node:fs')
const { join } = require('node:path')

const KINDS = ['', ' (GPU)', ' (Plugin)', ' (Renderer)']

const plutil = (file, key, value) =>
  execFileSync('/usr/bin/plutil', ['-replace', key, '-string', value, file])

function nameHelpers(app, name, icon, setKey = plutil) {
  const frameworks = join(app, 'Contents', 'Frameworks')
  for (const kind of KINDS) {
    const shown = `${name} Helper${kind}`
    // Electron's own name in its bare app; electron-builder has renamed the ones in the DMG already.
    const stock = `Electron Helper${kind}`
    const found = existsSync(join(frameworks, `${stock}.app`)) ? stock : shown
    const contents = join(frameworks, `${found}.app`, 'Contents')
    if (!existsSync(contents)) {
      throw new Error(`There is no ${found}.app in ${app}`)
    }
    if (found !== shown) {
      renameSync(join(contents, 'MacOS', found), join(contents, 'MacOS', shown))
    }
    for (const [key, value] of [
      ['CFBundleExecutable', shown],
      ['CFBundleName', shown],
      ['CFBundleDisplayName', shown],
      ['CFBundleIconFile', 'icon.icns']
    ]) {
      setKey(join(contents, 'Info.plist'), key, value)
    }
    mkdirSync(join(contents, 'Resources'), { recursive: true })
    copyFileSync(icon, join(contents, 'Resources', 'icon.icns'))
    if (found !== shown) {
      renameSync(join(frameworks, `${found}.app`), join(frameworks, `${shown}.app`))
    }
  }
}

module.exports = { nameHelpers }

if (require.main === module) {
  nameHelpers(...process.argv.slice(2, 5))
}
