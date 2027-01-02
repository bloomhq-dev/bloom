// Where work runs, with two stand-in providers: the list beside "Cloud machines" by pointer, click and keys,
// in a chat, in a bot's settings and for a new workspace.
//   blood/cloud/run.sh places [PICTURES]
import { rmSync } from 'node:fs'
import type { Locator } from '@playwright/test'
import {
  startBoxdStandIn,
  STAND_IN_KEY
} from '../../src/main/sandbox-providers/boxd/boxd-stand-in.test-fixture'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import { sleep, until } from '../test-copy'
import { makeStage } from './stage'

const never = (): never => {
  throw new Error('A machine was asked for.')
}
const noMachines = { create: never, home: never, command: never, remove: never } as never
const instabox = await startInstaboxStandIn(noMachines, 'pro')
const boxd = await startBoxdStandIn(noMachines)
const stage = makeStage(
  process.argv[2],
  () => ({ BLOOM_INSTABOX_STAND_IN: instabox.url, BLOOM_BOXD_STAND_IN: boxd.url }),
  ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost']
)
const { copy, say, check, shoot, work } = stage
/** What the page itself was scrolled by: nothing may move the window. */
const shift = (): Promise<string> =>
  copy.page!.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((each) => each.scrollTop > 0 && getComputedStyle(each).overflowY !== 'auto')
      .map((each) => `${each.tagName}.${each.className} ${each.scrollTop}`)
      .join(' ; ')
  )
const SIDE = { name: 'Cloud machines', exact: true }

try {
  await stage.open()
  const page = copy.page!
  const bot = await copy.makeBot('Poppy')
  page.setDefaultTimeout(8000)
  await stage.openPlaceToConnect()
  await stage.giveKey(INSTABOX_STAND_IN_KEY)
  await page.getByText('Connected', { exact: true }).waitFor()
  await shoot('0-one-connected')
  const connect = page.getByRole('button', { name: 'Connect', exact: true })
  await connect.click()
  await page.getByLabel('Your key').fill(STAND_IN_KEY)
  await connect.last().click()
  await page.getByText('Connected', { exact: true }).nth(1).waitFor()
  await page.getByRole('button', { name: 'Back to app' }).click()
  check('the second provider is the stand-in too', boxd.calls.includes('whoami'))
  const sessionId = await stage.sendToBot(bot, 'Good morning.')

  const side = page.getByRole('dialog', SIDE)
  const isShut = async (): Promise<boolean> =>
    await side.waitFor({ state: 'hidden', timeout: 2000 }).then(
      () => true,
      () => false
    )
  const isOpen = async (): Promise<boolean> =>
    await side.waitFor({ timeout: 2000 }).then(
      () => true,
      () => false
    )
  const boxOf = async (what: Locator) => (await what.boundingBox())!
  const centre = async (what: Locator) => {
    const { x, y, width, height } = await boxOf(what)
    return { x: x + width / 2, y: y + height / 2 }
  }
  const inSide = (): Promise<boolean> =>
    side.evaluate((list) => list.contains(document.activeElement))
  const settled = (): Promise<void> => sleep(300)

  /** From the row to the last row of the list in a straight line, over what lies between. */
  async function crossesSlowly(row: Locator, other: Locator, where: string): Promise<void> {
    const from = await centre(row)
    const last = side.getByText('Add another', { exact: true })
    const to = await centre(last)
    await page.mouse.move(from.x, from.y)
    // The far end of another row, towards the list, and only then the list.
    const between = await boxOf(other)
    const via = { x: between.x + between.width * 0.8, y: between.y + between.height / 2 }
    await page.mouse.move(via.x, via.y)
    for (let step = 1; step <= 20; step += 1) {
      await page.mouse.move(
        via.x + ((to.x - via.x) * step) / 20,
        via.y + ((to.y - via.y) * step) / 20
      )
      await sleep(25)
    }
    check(
      `${where}: it stays open while the pointer crosses another row to it`,
      await side.isVisible()
    )
  }

  // ---- in a chat
  const button = page.getByRole('button', { name: /^Workers run on/ }).first()
  await button.click()
  const menu = page.getByRole('group', { name: 'Workers run on' })
  const row = menu.getByRole('button', { name: /^Cloud machines/ })
  await row.waitFor()
  check(
    'chat: one row, without a provider under it, and no "Add another" in the menu itself',
    (await row.innerText()).trim() === 'Cloud machines' &&
      (await menu.getByRole('button').count()) === 2,
    await menu.innerText()
  )
  await row.hover()
  check('chat: pointing opens the list', await isOpen())
  await settled()
  const [menuBox, sideBox] = [await boxOf(menu), await boxOf(side)]
  check('chat: to the right', sideBox.x >= menuBox.x + menuBox.width, JSON.stringify(sideBox))
  say(`     ${(await side.innerText()).replaceAll('\n', ' | ')}`)
  const here = menu.getByRole('button', { name: /Starts at once/ })
  await crossesSlowly(row, here, 'chat')
  const away = await centre(here)
  await page.mouse.move(away.x - 60, away.y)
  await page.mouse.move(away.x - 62, away.y)
  check('chat: it closes once the pointer rests on another row', await isShut())
  await row.click()
  check('chat: a click opens it', await isOpen())
  await row.click()
  await settled()
  check('chat: a second click does not close it', await side.isVisible())
  await page.keyboard.press('Escape')
  check('chat: Escape closes the list only', (await isShut()) && (await menu.isVisible()))
  await page.mouse.move(5, 5)
  await row.focus()
  await page.keyboard.press('ArrowRight')
  check('chat: the right arrow opens it', (await isOpen()) && (await until(inSide, Boolean)))
  await page.keyboard.press('ArrowLeft')
  check(
    'chat: the left arrow closes it and is back at the row',
    (await isShut()) && (await row.evaluate((each) => each === document.activeElement))
  )
  await page.keyboard.press('Enter')
  check('chat: Enter opens it', (await isOpen()) && (await until(inSide, Boolean)))
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowDown')
  await settled()
  const names = (await side.getByRole('button').allInnerTexts()).map((text) => text.split('\n')[0])
  const at = await page.evaluate(() => document.activeElement?.textContent ?? '')
  check('chat: up and down go through the list', at.startsWith(names[1]!), at)
  await side.getByRole('button', { name: /^boxd/ }).click()
  await until(
    () => row.innerText(),
    (text) => text.includes('boxd')
  )
  await menu.page().getByRole('button', { name: 'Only the next job' }).click()
  const chosen = await until(
    () =>
      copy.rpc<{ on: string; nextOnly: boolean }>('cloudMachines.workersOn', { of: { sessionId } }),
    ({ on, nextOnly }) => on === 'boxd' && nextOnly,
    5000
  )
  check(
    'chat: the second provider is chosen, for only the next job, and stands under the row',
    chosen.on === 'boxd' && chosen.nextOnly,
    JSON.stringify(chosen)
  )
  await page.mouse.move(5, 5)
  await row.hover()
  await isOpen()
  await settled()
  check(
    'chat: the tick stands at the second provider',
    (await side.getByRole('button', { pressed: true }).innerText()).includes('boxd')
  )
  await shoot('1-chat')
  await side.getByRole('button', { name: 'Add another' }).click()
  await page.getByRole('button', { name: 'More about InstaBox' }).waitFor({ timeout: 10_000 })
  check(
    'chat: "Add another" closes the menu and opens Settings, Cloud machines',
    (await menu.count()) === 0 && (await side.count()) === 0
  )
  await shoot('2-settings-after-add-another')
  await page.getByRole('button', { name: 'Back to app' }).click()

  // ---- without room at the right
  await button.waitFor()
  const width = 940
  await page.setViewportSize({ width, height: 940 })
  await settled()
  await button.click()
  await row.hover()
  await isOpen()
  await settled()
  const [narrowMenu, narrowSide] = [await boxOf(menu), await boxOf(side)]
  check(
    'chat: without room at the right it opens to the left',
    narrowSide.x + narrowSide.width <= narrowMenu.x && narrowSide.x >= 0,
    JSON.stringify([width, narrowMenu, narrowSide])
  )
  await shoot('3-no-room-at-the-right')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 940 })

  // ---- in the bot's settings
  // The row is drawn on a canvas that takes the pointer.
  const poppy = await centre(page.getByRole('button', { name: /^Poppy/ }).first())
  await page.mouse.click(poppy.x, poppy.y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Bot settings…' }).click()
  const ofBot = page
    .locator('div')
    .filter({ hasText: /^Workers run on/ })
    .last()
    .locator('xpath=ancestor-or-self::*[.//button][1]')
    .getByRole('button')
    .last()
  await ofBot.scrollIntoViewIfNeeded()
  await ofBot.click()
  await row.hover()
  check('bot: pointing opens the list', await isOpen())
  await settled()
  await shoot('4-bot-settings')
  await side.getByRole('button', { name: /^boxd/ }).click()
  const forBot = await until(
    () => copy.rpc<{ on: string }>('cloudMachines.workersOn', { of: { botId: bot } }),
    ({ on }) => on === 'boxd',
    5000
  )
  check('bot: the second provider is chosen', forBot.on === 'boxd', JSON.stringify(forBot))

  // ---- a new workspace
  await copy.rpc('repo.add', { path: stage.project })
  const { repos } = await copy.rpc<{ repos: { id: string }[] }>('repo.list', {})
  const openComposer = (): Promise<void> =>
    page.evaluate((initialRepoId) => {
      window.__store
        ?.getState()
        .openModal('new-workspace-composer', { initialRepoId, startsWorkspace: true })
    }, repos[0]!.id)
  await openComposer()
  // A click while the page still opens makes the test program scroll the window to it.
  await sleep(700)
  const runOn = page.getByRole('combobox', { name: 'Run on', exact: true })
  await runOn.click()
  const list = page.getByRole('listbox', { name: 'Run targets' })
  const target = list.getByRole('option', { name: /^Cloud machines/ })
  await target.hover()
  check('workspace: pointing opens the list', await isOpen())
  await settled()
  await shoot('5-new-workspace')
  await crossesSlowly(target, list.getByRole('option').first(), 'workspace')
  await page.keyboard.press('Escape')
  check('workspace: Escape closes the list only', (await isShut()) && (await list.isVisible()))
  await page.mouse.move(5, 5)
  await target.hover()
  await isOpen()
  await page.keyboard.press('ArrowRight')
  check('workspace: the right arrow goes into it', await until(inSide, Boolean))
  await page.keyboard.press('ArrowLeft')
  check(
    'workspace: the left arrow goes back to the field',
    (await isShut()) && (await runOn.evaluate((each) => each === document.activeElement))
  )
  await page.keyboard.insertText('boxd')
  check(
    'workspace: typing still finds a provider by its name',
    await list
      .getByRole('option', { name: /^boxd/ })
      .waitFor({ timeout: 2000 })
      .then(
        () => true,
        () => false
      )
  )
  await runOn.fill('')
  await target.click()
  await isOpen()
  await side.getByRole('option', { name: /^boxd/ }).click()
  const question = page.getByText('Send the code of storefront to boxd?')
  await question.waitFor({ timeout: 10_000 })
  check('workspace: the second provider asks first, before code leaves', true)
  await shoot('6-the-question')
  await page.getByRole('button', { name: 'Send it', exact: true }).click()
  await question.waitFor({ state: 'hidden', timeout: 10_000 })
  await runOn.click()
  await until(
    () => target.innerText(),
    (text) => text.includes('boxd'),
    5000
  )
  check('workspace: then it stands under the row', (await target.innerText()).includes('boxd'))
  await target.hover()
  await isOpen()
  await settled()
  await shoot('7-new-workspace-chosen')
  check('nothing moved the window', (await shift()) === '', await shift())
  await side.getByRole('option', { name: 'Add another' }).click()
  await page.getByRole('button', { name: 'More about InstaBox' }).waitFor({ timeout: 10_000 })
  check('workspace: "Add another" opens Settings, Cloud machines', (await list.count()) === 0)
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
} finally {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  await instabox.stop()
  boxd.stop()
  rmSync(work, { recursive: true, force: true })
}
process.exit(stage.failed() === 0 ? 0 : 1)
