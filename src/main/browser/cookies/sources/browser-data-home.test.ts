import { userInfo } from 'node:os'
import { expect, it } from 'vitest'
import { browserDataHome } from './browser-data-home'

// A wrong answer here shows a person's real sign-ins to a test or to an app an agent started.
it('leaves the app home only inside Bloom itself', () => {
  const bloom = { ORCA_BLOOD_COPY: '/apps/Bloom', HOME: '/apps/Bloom/home' }
  const app = '/apps/Bloom/Bloom.app/Contents/MacOS/Electron'
  const onMac = process.platform === 'darwin'
  expect(browserDataHome(bloom, app)).toBe(onMac ? userInfo().homedir : bloom.HOME)
  expect(browserDataHome({ ...bloom, ORCA_BROWSER_DATA_HOME: '/made-up' }, app)).toBe(
    onMac ? '/made-up' : bloom.HOME
  )

  expect(browserDataHome(bloom, '/apps/Bloom/tools/node/bin/node')).toBe(bloom.HOME)
  expect(browserDataHome(bloom, '/work/Electron.app/Contents/MacOS/Electron')).toBe(bloom.HOME)
  expect(browserDataHome({ ...bloom, HOME: '/tmp/test-home' }, app)).toBe('/tmp/test-home')
  expect(browserDataHome({ HOME: bloom.HOME }, app)).toBe(bloom.HOME)
})
