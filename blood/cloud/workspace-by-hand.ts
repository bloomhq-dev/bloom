// A new workspace on "InstaBox" as a person makes it: with the dialog, and deleted again afterwards.
import { until } from '../test-copy'
import type { Stage } from './stage'

type Round = {
  stage: Stage
  repoId: string
  /** Of the machine of the workspace, not of the one that prepares the project. */
  machineState: () => Promise<string | undefined>
  onMachine: (command: string) => Promise<string>
  /** How long a step may take there. */
  patienceMs: number
}

export async function workspaceByHand(round: Round): Promise<void> {
  const { repoId, machineState, onMachine, patienceMs } = round
  const { say, check, shoot, copy } = round.stage
  const page = copy.page!
  await page.evaluate((initialRepoId) => {
    window.__store
      ?.getState()
      .openModal('new-workspace-composer', { initialRepoId, startsWorkspace: true })
  }, repoId)
  const where = page.getByRole('combobox', { name: 'Run on', exact: true })
  await where.waitFor({ timeout: 20_000 })
  await where.click()
  await shoot('w1-where')
  await page.getByRole('option', { name: /InstaBox/ }).click()
  await page.getByRole('button', { name: 'Send it', exact: true }).waitFor()
  await shoot('w2-consent')
  check('choosing it asks first, and makes nothing', (await machineState()) === undefined)
  await page.getByRole('button', { name: 'Send it', exact: true }).click()
  await shoot('w3-chosen')
  const task = page
    .getByRole('textbox', { name: /task/i })
    .or(page.locator('[contenteditable="true"]:visible, textarea:visible'))
    .first()
  await task.click()
  await page.keyboard.insertText('Write the returns form')
  await page.keyboard.press('Enter')
  const began = Date.now()
  await until(machineState, (state) => state === 'running', patienceMs)
  await shoot('w4-making')
  const opened = await until(
    () =>
      page.evaluate(() => {
        const state = window.__store?.getState()
        const rows = Object.values(state?.worktreesByRepo ?? {}).flat()
        const row = rows.find(({ hostId }) => hostId?.startsWith('runtime:'))
        const pending = Object.values(state?.pendingWorktreeCreations ?? {})
        return row && pending.length === 0 ? { branch: row.branch, name: row.displayName } : null
      }),
    (row) => row !== null,
    patienceMs
  )
  check('the workspace is open', opened !== null)
  say(
    `${((Date.now() - began) / 1000).toFixed(0)} s after the task was sent: ${JSON.stringify(opened)}`
  )
  await shoot('w5-there')

  // Somebody writes a file there and commits nothing.
  await onMachine('echo later > ~/storefront/later.txt')
  const files = await onMachine('ls -A ~/storefront')
  check('the .env file stayed home', !files.split('\n').includes('.env'), files)
  await page.getByText('CPU', { exact: true }).last().click()
  await page.getByRole('tab', { name: /cloud/i }).click()
  await page.locator('[data-cloud-row]').first().waitFor({ timeout: 20_000 })
  await shoot('w6-what-runs')
  await page.locator('[data-cloud-row]').getByRole('button', { name: 'Sleep', exact: true }).click()
  const asleep = await until(machineState, (state) => state !== 'running', patienceMs)
  check('it sleeps', asleep === 'asleep' || asleep === 'suspended', asleep)
  await shoot('w6-asleep')
  await page
    .locator('[data-cloud-row]')
    .getByRole('button', { name: /^Delete/ })
    .click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Delete this machine?' }).last()
  await dialog.waitFor({ timeout: 8000 })
  await shoot('w7-asks')
  await dialog
    .getByRole('button', { name: /remove|delete/i })
    .last()
    .click({ timeout: 8000 })
  const left = await until(machineState, (state) => state === undefined, patienceMs)
  check('deleting the workspace deletes the machine', left === undefined)
  await shoot('w8-deleted')
}
