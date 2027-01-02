import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildSwiftCliHelper } from './swift-cli-helper-macos.mjs'

export function menuBarBuildIdentity(repoRoot) {
  const hash = createHash('sha256')
  for (const file of [
    'native/menu-bar-macos/main.swift',
    'config/scripts/native-build/macos/build-menu-bar-macos.mjs',
    'config/scripts/native-build/macos/swift-cli-helper-macos.mjs',
    'resources/build/icon.icns'
  ]) {
    hash.update(readFileSync(path.join(repoRoot, file)))
  }
  return hash.digest('hex')
}

export function menuBarAppFiles(appPath) {
  return ['MacOS/bloom-menu-bar', 'Info.plist', 'Resources/icon.icns'].map((file) =>
    path.join(appPath, 'Contents', file)
  )
}

export function buildDevMenuBarApp(parentAppPath, parentBundleId) {
  buildMenuBarApp({
    appPath: path.join(parentAppPath, 'Contents/Resources/Orca Menu Bar.app'),
    bundleId: `${parentBundleId}.menu-bar`,
    singleArch: true
  })
}

export function buildMenuBarApp({
  appPath,
  bundleId = `${process.env.ORCA_MACOS_BUNDLE_ID ?? 'com.stablyai.orca'}.menu-bar`,
  singleArch = false
} = {}) {
  if (process.platform !== 'darwin') {
    return
  }
  const root = path.resolve(import.meta.dirname, '../../../..')
  appPath ??= path.join(root, 'native/menu-bar-macos/.build/release/Orca Menu Bar.app')
  const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version.split(
    /[+-]/
  )[0]
  const executable = path.join(appPath, 'Contents/MacOS/bloom-menu-bar')
  buildSwiftCliHelper({
    nativeDir: 'menu-bar-macos',
    executable: 'bloom-menu-bar',
    minimumMacOSVersion: '13.4',
    argv: [...(singleArch ? ['--single-arch'] : []), '--output', executable]
  })
  // Without one, macOS lists the helper with an empty icon, also under "Allow in the Menu Bar".
  mkdirSync(path.join(appPath, 'Contents/Resources'), { recursive: true })
  copyFileSync(
    path.join(root, 'resources/build/icon.icns'),
    path.join(appPath, 'Contents/Resources/icon.icns')
  )
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]
    )
  writeFileSync(
    path.join(appPath, 'Contents/Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>bloom-menu-bar</string>
<key>CFBundleIconFile</key><string>icon.icns</string>
<key>CFBundleIdentifier</key><string>${escape(bundleId)}</string>
<key>CFBundleName</key><string>${escape(process.env.ORCA_MACOS_APP_NAME ?? 'Orca')} Menu Bar</string>
<key>CFBundleDisplayName</key><string>${escape(process.env.ORCA_MACOS_APP_NAME ?? 'Orca')} Menu Bar</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>${escape(version)}</string>
<key>CFBundleShortVersionString</key><string>${escape(version)}</string>
<key>LSMinimumSystemVersion</key><string>13.4</string>
<key>LSUIElement</key><true/>
</dict></plist>\n`
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  buildMenuBarApp()
}
