// Packs Bloom as an app that is complete in itself, and puts it in a DMG. dmg.sh runs this.
// Everything about how the app is put together comes from Orca's own set-up; here is only what makes it Bloom.
const { execFileSync } = require('node:child_process')
const {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} = require('node:fs')
const { join, resolve } = require('node:path')
const orca = require('../../../config/electron-builder.config.cjs')
const { nameHelpers } = require('../helpers.cjs')

const id = 'blood.bloom.app'
// The data folder; start.cjs says why it is not the ID.
const data = 'blood.bloom'
const version = process.env.BLOOM_VERSION
const code = resolve(__dirname, '../../..')
const icon = join(__dirname, '../icon.icns')
// The light and dark icon of macOS 26 and newer, and the Dock's in dark mode; make-app.sh places the same three.
const icons = [
  { from: 'blood/mac/icon.car', to: 'Assets.car' },
  { from: 'blood/mac/icon-dark.png', to: 'icon-dark.png' }
]
const signed = process.env.ORCA_MAC_RELEASE === '1'

const named = (value) =>
  typeof value === 'string'
    ? value.replaceAll('Orca', 'Bloom').replaceAll('Application requests', 'Bloom requests')
    : value

/** Orca's launcher, for an app called Bloom that keeps its data apart. */
function writeLauncher(resources) {
  const file = join(resources, 'bin/orca')
  const text = readFileSync(file, 'utf8')
  const change = (from, to) => {
    if (!text.includes(from)) {
      throw new Error(`Orca's launcher changed; ${from} is not in it`)
    }
    return to
  }
  const program = change('ELECTRON="$CONTENTS/MacOS/Orca"', 'ELECTRON="$CONTENTS/MacOS/Bloom"')
  const own = `${program}
export ORCA_USER_DATA_PATH="\${ORCA_USER_DATA_PATH:-$HOME/Library/Application Support/${data}}"
export ORCA_BLOOD_USER_DIR="$HOME/.bloom" ORCA_BLOOD_COPY="$ORCA_USER_DATA_PATH" ORCA_DISABLE_BUN_AOT_RUNTIME=1`
  writeFileSync(
    file,
    text
      .replace('ELECTRON="$CONTENTS/MacOS/Orca"', () => own)
      .replaceAll('Orca.app path', 'Bloom.app path')
  )
}

function copyLicences(resources) {
  const to = join(resources, 'licenses')
  mkdirSync(to, { recursive: true })
  cpSync(join(code, 'LICENSE'), join(to, 'ORCA-LICENSE.txt'))
  cpSync(join(code, 'resources/licenses'), to, { recursive: true })
  cpSync(join(code, 'out/bloom-notices'), to, { recursive: true })
  cpSync(join(__dirname, 'FONT-LICENSES.txt'), join(to, 'FONT-LICENSES.txt'))
}

const plist = (file, ...args) => execFileSync('/usr/bin/plutil', [...args, file])

module.exports = {
  ...orca,
  appId: id,
  productName: 'Bloom',
  copyright: 'Bloom is a changed copy of Orca, (c) Lovecast Inc., under the MIT license',
  // No link scheme: orca:// belongs to an installed Orca.
  protocols: [],
  // package.json keeps Orca's version, because servers and phones compare it; people see Bloom's.
  buildVersion: version,
  extraMetadata: {
    ...orca.extraMetadata,
    name: 'bloom',
    productName: 'Bloom',
    description: 'Bloom',
    homepage: undefined,
    main: './start.cjs',
    bloom: { id, data, version }
  },
  directories: { ...orca.directories, output: process.env.BLOOM_DMG_OUT || 'dist-bloom' },
  files: [
    'package.json',
    'out/**/*',
    'resources/**/*',
    ...orca.files,
    '!out/bloom-notices{,/**/*}',
    '!**/*.map',
    { from: 'blood/mac/dmg', to: '.', filter: ['start.cjs'] }
  ],
  // Nothing is published, and the app gets no address to look for updates.
  publish: null,
  releaseInfo: undefined,
  beforePack: orca.beforePack,
  afterPack: async (context) => {
    const app = join(context.appOutDir, 'Bloom.app')
    const resources = join(app, 'Contents/Resources')
    const info = join(app, 'Contents/Info.plist')
    writeLauncher(resources)
    copyLicences(resources)
    plist(info, '-replace', 'CFBundleShortVersionString', '-string', version)
    if (existsSync(join(resources, 'app-update.yml'))) {
      throw new Error('the app has an address for updates')
    }
    await orca.afterPack(context)
    // electron-builder has named the helpers "Bloom Helper"; they get no icon from it.
    nameHelpers(app, 'Bloom', icon)
    // macOS lists these two by the name of their file. They are signed already, and moving keeps that.
    for (const helper of ['Computer Use', 'Menu Bar']) {
      renameSync(join(resources, `Orca ${helper}.app`), join(resources, `Bloom ${helper}.app`))
    }
  },
  mac: {
    ...orca.mac,
    // The helpers that run the agents are built for 13.5.
    minimumSystemVersion: '13.5',
    signIgnore: [
      ...orca.mac.signIgnore,
      '/Contents/Resources/Bloom (Computer Use|Menu Bar)\\.app(?:/|$)',
      // The seal of the app covers these; a signature for each would take eight minutes.
      '/Contents/Resources/node-compile-cache/',
      '\\.(?:pak|br|bcmap|m?js|webp|woff2?|ttf|otf|png|jpg|gif|ico|icns|wasm|pfb|mp3|wav|car|bin|dat|cache|gz|map)$'
    ],
    icon,
    target: [{ target: 'dmg', arch: ['arm64'] }],
    extendInfo: Object.fromEntries(
      Object.entries({ ...orca.mac.extendInfo, CFBundleIconName: 'bloom' }).map(([key, value]) => [
        key,
        named(value)
      ])
    ),
    extraResources: [
      ...orca.mac.extraResources.filter((each) => each.to !== 'Assets.car'),
      ...icons
    ],
    ...(signed ? {} : { identity: '-' })
  },
  dmg: {
    ...orca.dmg,
    sign: signed,
    title: `Bloom ${version}`,
    artifactName: `Bloom-${version}-\${arch}.\${ext}`,
    icon,
    background: join(__dirname, 'background.png'),
    iconSize: 104,
    window: { width: 560, height: 380 },
    contents: [
      { x: 150, y: 198 },
      { x: 410, y: 198, type: 'link', path: '/Applications' }
    ]
  }
}
