import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { parseSync, type Plugin } from 'vite'
import {
  bloomNameEdits,
  whyOrcaStays,
  withBloomName,
  type NameEdit
} from '../../src/shared/bloom/bloom-name'
import {
  FILES_LEFT,
  ONE_WORD,
  ONE_WORD_LEFT,
  RECOGNISED,
  SAME_BUILD
} from '../../src/shared/bloom/orca-stays'

// Puts Bloom's name in the texts that stand in the code, while building. The source stays as Orca wrote it.

type Node = { type: string; start: number; end: number; [key: string]: unknown }

/** Calls that look for a text, or make a path or a folder of it. */
const LOOKS_FOR =
  /(?:^|\.)(?:includes|startsWith|endsWith|indexOf|lastIndexOf|split|has|get|join|joinPath|resolve|reserveWorkspaceFolder|matchAll|match|test|search|querySelector\w*|getItem|setItem)$/
/** Code or a script inside a text, and marks by which Orca finds its own lines again. */
const CODE_OR_MARK =
  /^\s*(?:#(?!\d)|\/\/|\/\*|<!--|--(?:\s|$)|;|\*|REM\b|echo\b|printf\b|if (?:[[(!]|\w+ (?:in|is|not|==)\b.*:)|\{ ?echo)|=>|>&2|console\.|\bthrow new\b|\$\w+=|\\n'(?!$)|Managed by Orca|\(managed by Orca;|[Gg]enerated by Orca|BEGIN Orca|END Orca|\bORCA-[A-Z]/

/** SQL, a program or a script as a whole. */
const PROGRAM =
  /\bLIKE '|\binstr\(|\bCREATE (?:TABLE|INDEX|TRIGGER|VIRTUAL)\b|\bNew-[A-Z]\w+ -|\n\s*(?:const|let|var|function|export|import|if \(|return\b|async|for \(|\w+=\$\()/

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

/** A text that keeps the name Orca somewhere, and why; without a reason the check stops at it. */
export type LeftText = { at: number; text: string; why: string | null }
type Found = { edits: NameEdit[]; changes: string[]; left: LeftText[] }

const reasonIn = (list: readonly { why: string; where: readonly RegExp[] }[], text: string) =>
  list.find(({ where }) => where.some((pattern) => pattern.test(text)))?.why ?? null

// An escape stands against the next word: \\nOrca.
const words = (raw: string): string => raw.replace(/\\[nrt]/g, '  ')

/** A template as one text, with its values as {{host}} or {{value}}: "Orca on ${host}" is another computer's. */
function readTemplate(node: Node, code: string) {
  const expressions = node.expressions as Node[]
  let text = ''
  const pieces: { at: number; start: number; end: number }[] = []
  ;(node.quasis as Node[]).forEach((quasi, i) => {
    // Some parsers count the backtick or brace into the piece.
    const raw = (quasi.value as { raw: string }).raw
    const start = code.indexOf(raw, quasi.start)
    pieces.push({ at: text.length, start, end: start + raw.length })
    text += raw
    const expression = expressions[i]
    if (expression) {
      const named = /host|server|machine|distro|label/i.test(
        code.slice(expression.start, expression.end)
      )
      text += named ? '{{host}}' : '{{value}}'
    }
  })
  const inCode = (edit: NameEdit): NameEdit[] => {
    const piece = pieces.find(
      ({ at, start, end }) => edit.start >= at && edit.end <= at + end - start
    )
    return piece
      ? [
          {
            start: piece.start + edit.start - piece.at,
            end: piece.start + edit.end - piece.at,
            text: edit.text
          }
        ]
      : []
  }
  return { text, inCode }
}

/** A pattern that reads a text of this app takes either name: the text may come from an older or another Orca. */
function patternEdits(node: Node, code: string): NameEdit[] {
  const raw = code.slice(node.start, node.end)
  return [...raw.matchAll(/(?<!\\\[)\b(an )?Orca\b(?= )/g)].map(
    ({ 0: found, 1: article, index }) => ({
      start: node.start + index,
      end: node.start + index + found.length,
      text: `${article ? 'an? ' : ''}(?:Orca|Bloom)`
    })
  )
}

/**
 * Every text in one file that names Orca: what changes, by place, and what stays. `compared` holds texts the code looks
 * for somewhere; they keep their words unless this build holds both sides.
 */
export function bloomSourceTexts(
  file: string,
  code: string,
  compared: ReadonlySet<string> = new Set()
): Found {
  const edits: NameEdit[] = []
  const changes: string[] = []
  const left: LeftText[] = []
  if (!/orca/i.test(code)) {
    return { edits, changes, left }
  }
  const onPhone = file.startsWith('mobile/')
  const fileLeft = reasonIn(FILES_LEFT, `/${file}`)
  const oneWord = ONE_WORD.some((pattern) => pattern.test(`/${file}`))
  // One the rule would leave alone cannot come apart from its other side.
  const recognised = [...compared].filter(
    (text) => !text.startsWith('const ') && withBloomName(text) !== text
  )
  const isMark = (name: string): boolean =>
    compared.has(`const ${name}`) && !SAME_BUILD.constants.includes(name)
  const { program } = parseSync(file, code)

  const read = (
    at: number,
    text: string,
    { looking = false, word = false, marked = false, whole = false },
    inCode: (edit: NameEdit) => NameEdit[] = (edit) => [
      { ...edit, start: at + edit.start, end: at + edit.end }
    ]
  ): void => {
    const spoken = words(text)
    if (!/\b(?:Orca|ORCA)\b/.test(spoken) && bloomNameEdits(spoken, onPhone).length === 0) {
      return
    }
    const stay = (why: string | null): void => void left.push({ at, text, why })
    const plain = spoken.replace(/^['"]/, '')
    if (fileLeft) {
      stay(fileLeft)
    } else if (CODE_OR_MARK.test(whole ? spoken : plain) || PROGRAM.test(spoken)) {
      stay('a line of code, or a mark by which the app finds its own lines')
    } else if (bloomNameEdits(spoken, onPhone).length === 0) {
      const reasons = whyOrcaStays(spoken, onPhone)
      const all = [...spoken.matchAll(/\bOrca\b/g)].every(({ index }) => reasons.has(index))
      stay(all ? [...reasons.values()][0] : null)
    } else if (SAME_BUILD.texts.some((each) => each.test(text))) {
      edits.push(...bloomNameEdits(spoken, onPhone).flatMap(inCode))
      changes.push(text)
    } else if (!word && !/\s/.test(text.trim())) {
      stay(
        looking
          ? 'a folder, a key or a name the code looks for'
          : reasonIn(ONE_WORD_LEFT, `/${file}`)
      )
    } else if (!word && (marked || looking || recognised.some((each) => text.includes(each)))) {
      stay(reasonIn(RECOGNISED, text))
    } else {
      edits.push(...bloomNameEdits(spoken, onPhone).flatMap(inCode))
      changes.push(text)
      for (const why of new Set(whyOrcaStays(spoken, onPhone).values())) {
        stay(why)
      }
    }
  }

  const visit = (value: unknown, looking: boolean, translating: boolean, marked = false): void => {
    if (Array.isArray(value)) {
      value.forEach((each) => visit(each, looking, translating, marked))
      return
    }
    if (
      !isNode(value) ||
      /^(?:TaggedTemplate|TS(?:Literal|Type|Interface|Enum)|Import|Export(?:All|Named)Decl)/.test(
        value.type
      )
    ) {
      if (isNode(value) && value.type === 'ExportNamedDeclaration') {
        visit(value.declaration, false, false)
      }
      return
    }
    switch (value.type) {
      case 'JSXText':
        read(value.start, code.slice(value.start, value.end), { word: true })
        return
      case 'Literal':
        if (value.regex) {
          if (!fileLeft) {
            edits.push(...patternEdits(value, code))
          }
        } else if (typeof value.value === 'string') {
          const word = translating || (oneWord && !looking)
          read(value.start, code.slice(value.start, value.end), { looking, word, marked })
        }
        return
      case 'TemplateLiteral': {
        const { text, inCode } = readTemplate(value, code)
        const word = translating || (oneWord && !looking)
        read(value.start, text, { looking, word, marked, whole: true }, inCode)
        visit(value.expressions, false, false)
        return
      }
      case 'BinaryExpression':
        visit([value.left, value.right], /^[!=]==?$/.test(value.operator as string), false)
        return
      case 'SwitchCase':
        visit(value.test, true, false)
        visit(value.consequent, false, false)
        return
      case 'VariableDeclarator':
        visit(value.init, false, false, isMark((value.id as Node).name as string))
        return
      case 'Property':
        visit(value.value, false, translating, marked)
        return
      case 'CallExpression':
      case 'NewExpression': {
        const callee = value.callee as Node
        const name = code.slice(callee.start, callee.end)
        visit(callee, false, false)
        // In the app these are lines in a log; on the command line they are the answer.
        if (name.startsWith('console.') && !file.startsWith('src/cli/')) {
          return
        }
        const translates = /(?:^|\.)(?:t|\w*[tT]ranslate\w*)$/.test(name)
        // The first word of a translation is its key.
        const args = value.arguments as unknown[]
        visit(translates ? args.slice(1) : args, LOOKS_FOR.test(name), translates)
        return
      }
      default:
        for (const [key, each] of Object.entries(value)) {
          if (key !== 'type' && key !== 'start' && key !== 'end') {
            visit(each, looking && value.type === 'ConditionalExpression', translating, marked)
          }
        }
    }
  }
  visit(program, false, false)
  return { edits, changes, left }
}

/** What the code looks for in a text that names Orca; such a text keeps its words everywhere. */
export function comparedTexts(file: string, code: string): string[] {
  if (!/\bOrca\b/.test(code)) {
    return []
  }
  const found: string[] = []
  const add = (value: unknown): void => {
    const text = isNode(value) && value.type === 'Literal' ? value.value : null
    if (typeof text === 'string' && /\bOrca\b/.test(text) && /\s/.test(text)) {
      found.push(text)
    }
  }
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    if (!isNode(value)) {
      return
    }
    if (value.type === 'BinaryExpression' && /^[!=]==?$/.test(value.operator as string)) {
      add(value.left)
      add(value.right)
    } else if (value.type === 'SwitchCase') {
      add(value.test)
    } else if (value.type === 'CallExpression') {
      const callee = value.callee as Node
      if (
        /\.(?:includes|startsWith|endsWith|indexOf|has)$/.test(code.slice(callee.start, callee.end))
      ) {
        ;(value.arguments as unknown[]).forEach(add)
      }
    }
    Object.values(value).forEach(visit)
  }
  visit(parseSync(file, code).program)
  return found
}

/** Constants the code looks for by name: `text.startsWith(NAME)`, `text === NAME`. */
const LOOKED_FOR_BY_NAME =
  /(?:\.(?:includes|startsWith|endsWith|indexOf|replaceAll)\(\s*|[!=]==\s*)([A-Z][A-Z\d]*_[A-Z\d_]+)\b(?!\.length)/g
/** A quick look, since only a few files need the slow one. */
const LOOKED_FOR =
  /(?:(?:includes|startsWith|endsWith|indexOf|has)\(|[!=]==|\bcase\b)\s*(?:'[^'\n]{0,300}\bOrca\b|"[^"\n]{0,300}\bOrca\b)/

// Walks by hand: a recursive readdir follows the links in node_modules in circles.
function sourceFiles(folder: string, kind = /(?<!\.test|\.fixture)\.[cm]?tsx?$/): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((each) => {
    const path = join(folder, each.name)
    if (each.isDirectory()) {
      return each.name === 'node_modules' ? [] : sourceFiles(path, kind)
    }
    return kind.test(each.name) ? [path] : []
  })
}

/** Every text and constant under src that the code recognises. */
export function allComparedTexts(root = resolve('.')): Set<string> {
  const found = new Set<string>()
  const folders = ['cli', 'main', 'preload', 'renderer', 'shared']
  for (const file of folders.flatMap((folder) => sourceFiles(join(root, 'src', folder)))) {
    const code = readFileSync(file, 'utf8')
    for (const [, name] of code.matchAll(LOOKED_FOR_BY_NAME)) {
      found.add(`const ${name}`)
    }
    if (code.includes('Orca') && LOOKED_FOR.test(code)) {
      comparedTexts(file, code).forEach((text) => found.add(text))
    }
  }
  return found
}

export function applyEdits(code: string, edits: readonly NameEdit[]): string {
  let result = ''
  let at = 0
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    result += code.slice(at, edit.start) + edit.text
    at = edit.end
  }
  return result + code.slice(at)
}

/** One file of this folder with Bloom's name, or null where nothing changes. */
export function withBloomNamesInSource(
  id: string,
  code: string,
  compared: ReadonlySet<string>
): string | null {
  const file = relative(resolve('.'), id.replace(/\?.*$/, '')).split(sep).join('/')
  if (!/^(?:mobile\/)?(?:src|app|web-entry)\/.*\.[cm]?tsx?$/.test(file)) {
    return null
  }
  const { edits } = bloomSourceTexts(file, code, compared)
  return edits.length > 0 ? applyEdits(code, edits) : null
}

/**
 * The compiled command line, which Vite does not build: rewrites its files in place. The app loads some of them too,
 * from folders in out/main; what stands in out/main itself and in its chunks comes from Vite.
 */
export function putBloomNamesInCli(outDir: string): void {
  const compared = allComparedTexts()
  const main = join(outDir, 'main')
  const loadedByApp = readdirSync(main, { withFileTypes: true })
    .filter((each) => each.isDirectory() && each.name !== 'chunks')
    .map((each) => join(main, each.name))
  for (const folder of [join(outDir, 'cli'), join(outDir, 'shared'), ...loadedByApp]) {
    for (const file of sourceFiles(folder, /\.js$/)) {
      const code = readFileSync(file, 'utf8')
      const source = relative(outDir, file).split(sep).join('/')
      const { edits } = bloomSourceTexts(`src/${source.replace(/\.js$/, '.ts')}`, code, compared)
      if (edits.length > 0) {
        writeFileSync(file, applyEdits(code, edits))
      }
    }
  }
}

/** The title of a page, which shows before its script sets a better one. */
export const withBloomNameInTitle = (html: string): string =>
  html.replace(/<title>[^<]*<\/title>/, (title) => withBloomName(title))

let compared: ReadonlySet<string> | undefined
export const comparedOnce = (): ReadonlySet<string> => (compared ??= allComparedTexts())

/** Before every other plugin, so that it reads the source as it is written. */
export function createBloomNameSourcePlugin(): Plugin {
  return {
    name: 'bloom-name-source',
    enforce: 'pre',
    transform(code, id) {
      if (!/orca/i.test(code)) {
        return null
      }
      const named = withBloomNamesInSource(id, code, comparedOnce())
      return named === null ? null : { code: named, map: null }
    },
    transformIndexHtml: { order: 'pre', handler: withBloomNameInTitle }
  }
}
