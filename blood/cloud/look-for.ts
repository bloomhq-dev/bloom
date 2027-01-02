// Looks for a made-up secret in every place of a test copy that it may not reach.
import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@stablyai/playwright-test'

const filesIn = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, encoding: 'utf8' })
        .map((name) => path.join(folder, name))
        .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true)
    : []
export function lookFor(secrets: string[]) {
  const forms = (key: string): Buffer[] => [
    Buffer.from(key),
    Buffer.from(key, 'utf16le'),
    Buffer.from(Buffer.from(key).toString('base64').slice(0, -4))
  ]
  const holds = (bytes: Buffer): boolean =>
    secrets.flatMap(forms).some((form) => bytes.includes(form))

  async function pageHoldsIt(page: Page): Promise<string[]> {
    const cdp = await page.context().newCDPSession(page)
    const tree = await cdp.send('Accessibility.getFullAXTree')
    await cdp.detach()
    const seen = {
      'what a screen reader or an agent reads of the window': JSON.stringify(tree),
      'the page itself': await page.content(),
      'its text': await page.evaluate(() => document.body.innerText),
      'the saved state of the window': await page.evaluate(() =>
        JSON.stringify([localStorage, sessionStorage].map((kept) => Object.entries(kept)))
      ),
      'the store of the window': await page.evaluate(() => {
        const known = new WeakSet<object>()
        return JSON.stringify(window.__store?.getState(), (_name, value: unknown) => {
          if (typeof value !== 'object' || value === null) {
            return value
          }
          if (known.has(value)) {
            return undefined
          }
          known.add(value)
          return value instanceof Map || value instanceof Set ? [...value] : value
        })
      })
    }
    return Object.entries(seen)
      .filter(([, text]) => holds(Buffer.from(text)))
      .map(([where]) => where)
  }
  return { holds, pageHoldsIt, filesIn }
}
