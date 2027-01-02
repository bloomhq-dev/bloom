// Has Apple check the signed DMG, and puts Apple's answer in it: node notarize-dmg.mjs /path/Bloom-X.dmg
import { notarize } from '@electron/notarize'

await notarize({
  appPath: process.argv[2],
  appleId: process.env.APPLE_ID,
  appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
  teamId: process.env.APPLE_TEAM_ID
})
console.log('Apple checked the DMG, and its answer is in it.')
