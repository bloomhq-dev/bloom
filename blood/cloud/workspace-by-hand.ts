// A new workspace on "InstaBox" as a person makes it: with the dialog, and deleted again afterwards.
import type { Page } from '@playwright/test'
import { until } from '../test-copy'

type Stage = {
  page: Page
  repoId: string
  machineState: () => string | undefined
  /** Somebody writes a file on the machine and commits nothing. */
  unsaved: () => Promise<void>
  say: (text: string) => void
  check: (what: string, good: boolean, more?: string) => void
  shoot: (name: string) => Promise<void>
}

export async function workspaceByHand(stage: Stage): Promise<void> {
  const { page, repoId, say, check, shoot } = stage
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
  await shoot('w2-consent')
  check('choosing it asks first, and makes nothing', stage.machineState() === undefined)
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
  await until(stage.machineState, (state) => state === 'running', 90_000)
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
    60_000
  )
  check('the workspace is open', opened !== null)
  say(
    `${((Date.now() - began) / 1000).toFixed(0)} s after the task was sent: ${JSON.stringify(opened)}`
  )
  await shoot('w5-there')

  await stage.unsaved()
  await page.getByText('CPU', { exact: true }).last().click()
  await page.getByRole('tab', { name: /cloud/i }).click()
  await page.locator('[data-cloud-row]').first().waitFor({ timeout: 10_000 })
  await shoot('w6-what-runs')
  await page
    .getByRole('button', { name: /^Delete/ })
    .last()
    .click()
  const dialog = page.getByRole('dialog').last()
  await dialog.waitFor({ timeout: 8000 })
  await shoot('w7-asks')
  await dialog
    .getByRole('button', { name: /remove|delete/i })
    .last()
    .click({ timeout: 8000 })
  const left = await until(stage.machineState, (state) => state === undefined, 30_000)
  check('deleting the workspace deletes the machine', left === undefined)
  await shoot('w8-deleted')
}
