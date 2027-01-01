import { readFile } from 'node:fs/promises'
import { basename, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

// The page that Bloom serves to a phone says Bloom for the app on the computer; the app's own build does not read this.

const projectDir = fileURLToPath(new URL('../../../..', import.meta.url))
const plugins = join(projectDir, 'config', 'build-plugins')
const load = async (name) => (await runnerImport(join(plugins, name))).module
let loading
const rules = () =>
  (loading ??= Promise.all([load('bloom-name-source.ts'), load('bloom-name-catalogs.ts')]))

/** The text of one source file, with Bloom's name where it names this app. */
export async function withBloomNameInPage(path, code) {
  if (!/orca/i.test(code)) {
    return code
  }
  const [source] = await rules()
  return source.withBloomNamesInSource(path, code, source.comparedOnce()) ?? code
}

export async function withBloomNameInPageCatalog(file, catalog) {
  const [, catalogs] = await rules()
  return catalogs.withBloomNames(basename(file, '.json'), catalog, true)
}

const loaderOf = (path) => (path.endsWith('.tsx') ? 'tsx' : 'ts')

/** Last, for what no other plugin has read: the shared code of the app, and the English texts inside the page. */
export const bloomNamePagePlugin = {
  name: 'bloom-name-page',
  setup(build) {
    build.onLoad({ filter: /\.(?:tsx?|json)$/ }, async ({ path }) => {
      const file = relative(projectDir, path).split(sep).join('/')
      if (/^(?:mobile\/)?(?:src|app|web-entry)\/.*\.tsx?$/.test(file)) {
        const code = await readFile(path, 'utf8')
        const named = await withBloomNameInPage(path, code)
        return named === code ? undefined : { contents: named, loader: loaderOf(path) }
      }
      if (/^mobile\/src\/i18n\/(?:locales\/[\w-]+|en-runtime-required)\.json$/.test(file)) {
        const catalog = JSON.parse(await readFile(path, 'utf8'))
        const locale = file.includes('/locales/') ? path : 'en.json'
        return {
          contents: JSON.stringify(await withBloomNameInPageCatalog(locale, catalog)),
          loader: 'json'
        }
      }
      return undefined
    })
  }
}
