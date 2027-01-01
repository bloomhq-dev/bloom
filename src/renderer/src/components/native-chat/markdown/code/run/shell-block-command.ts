import { findShellDangers, type ShellDanger } from './shell-command-dangers'

const SHELL_FENCES = new Set(['sh', 'shell', 'bash', 'zsh', 'console'])
/** Longer than anyone reads in a small popover. */
const MAX_COMMAND_LENGTH = 8_000
/** One line longer than this is not read in passing. */
const LONG_LINE = 200

export type ShellBlockRefusal = 'hidden-signs' | 'has-output' | 'unfinished' | 'too-long'

export type ShellBlockCommand =
  | { kind: 'refused'; reason: ShellBlockRefusal }
  /** Something in it is still to fill in: it goes in the terminal without Enter. */
  | { kind: 'fill-in'; text: string; placeholder: string }
  /** `text` is exactly what goes to the shell; `asks` when a person should read it once more. */
  | { kind: 'run'; text: string; asks: boolean; dangers: ShellDanger[]; namesHome: boolean }

export function isShellFence(language: string | undefined): boolean {
  return language !== undefined && SHELL_FENCES.has(language.trim().toLowerCase())
}

/**
 * Signs a person cannot see, or that turn the reading order: control characters, zero-width and
 * direction signs, odd spaces, blanks that count as letters, and code points without a meaning.
 */
const HIDDEN_SIGNS =
  /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/u

export function hasHiddenSigns(text: string): boolean {
  return HIDDEN_SIGNS.test(text.replace(/[\n\t]/g, ''))
}

const PROMPT = /^\s*\$ /

/** Without the "$ " a page puts before a command; null when answers of the shell stand between. */
function withoutPrompts(text: string): string | null {
  const lines = text.split('\n')
  if (!lines.some((line) => PROMPT.test(line))) {
    return text
  }
  let continued = false
  const commands: string[] = []
  for (const line of lines) {
    const prompted = PROMPT.test(line)
    if (!prompted && !continued && line.trim() !== '' && !/^\s*#/.test(line)) {
      return null
    }
    commands.push(prompted ? line.replace(PROMPT, '') : line)
    continued = line.endsWith('\\')
  }
  return commands.join('\n')
}

type Scan = {
  text: string
  /** Something is still open at the end, so the shell would wait and take the next command into this one. */
  unfinished: boolean
}

// <<EOF, <<-'EOF'; not <<< and not a shift in $(( )).
const HERE_DOCUMENT = /^<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|\\?([A-Za-z_][\w.-]*))/

/** The body of a here-document, its last word included; null when that word never comes. */
function hereDocumentEnd(text: string, from: number, word: string, tabs: boolean): number | null {
  for (let start = from; start <= text.length;) {
    const found = text.indexOf('\n', start)
    const end = found === -1 ? text.length : found
    const line = text.slice(start, end)
    if ((tabs ? line.replace(/^\t+/, '') : line) === word) {
      return end
    }
    start = end + 1
  }
  return null
}

const BLOCK_WORDS =
  /(?<=^|[;\n&|({]|\b(?:then|do|else|elif|if|while|until)\b)\s*(if|case|for|while|until|select|fi|esac|done)\b/g
const BLOCK_ENDS = new Set(['fi', 'esac', 'done'])

/** `bare`: the command with every quoted sign blanked. */
function leavesOpen(bare: string): boolean {
  const count = (sign: string): number => bare.split(sign).length - 1
  let blocks = 0
  for (const [, name] of bare.matchAll(BLOCK_WORDS)) {
    blocks += BLOCK_ENDS.has(name ?? '') ? -1 : 1
  }
  return (
    blocks > 0 ||
    count('(') > count(')') ||
    count('{') > count('}') ||
    /(?:\\|\||&&)\s*$/.test(bare)
  )
}

/** Takes out comments: zsh in a terminal runs "# note" as a command and hands it to the one before. */
function withoutComments(text: string): Scan {
  let out = ''
  let bare = ''
  let quote = ''
  let ansi = false
  let bodies: { word: string; tabs: boolean }[] = []
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? ''
    if (char === '\\' && (quote !== "'" || ansi)) {
      out += char + (text[index + 1] ?? '')
      bare += text[index + 1] === undefined ? char : 'xx'
      index += 1
      continue
    }
    if (quote) {
      if (char === quote) {
        quote = ''
      }
      out += char
      bare += 'x'
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      ansi = char === "'" && text[index - 1] === '$'
      out += char
      bare += 'x'
      continue
    }
    if (char === '#' && /^$|[\s;&|()]/.test(text[index - 1] ?? '')) {
      const end = text.indexOf('\n', index)
      index = (end === -1 ? text.length : end) - 1
      out = out.replace(/[ \t]+$/, '')
      // A line of only a comment goes whole, unless it is what ends a "\" line above it.
      if (/(?:^|[^\\]\n|^\n)$/.test(out)) {
        index += 1
      }
      continue
    }
    if (char === '<' && text[index - 1] !== '<' && !/\(\([^()]*$/.test(bare)) {
      const [whole, dash, ...words] = HERE_DOCUMENT.exec(text.slice(index)) ?? []
      if (whole) {
        bodies.push({ word: words.find(Boolean) ?? '', tabs: dash === '-' })
        out += whole
        bare += 'x'.repeat(whole.length)
        index += whole.length - 1
        continue
      }
    }
    out += char
    bare += char
    if (char === '\n' && bodies.length > 0) {
      for (const { word, tabs } of bodies) {
        const end = hereDocumentEnd(text, index + 1, word, tabs)
        if (end === null) {
          return { text, unfinished: true }
        }
        out += text.slice(index + 1, end + 1)
        index = end
      }
      bare += '\n'
      bodies = []
    }
  }
  return { text: out, unfinished: quote !== '' || bodies.length > 0 || leavesOpen(bare) }
}

const PLACEHOLDERS = [
  // <your-key>, <name of the server>; not <<EOF, and not "< in > out".
  /(?<![<\w])<[A-Za-z][^<>\n]*(?<=\S)>/,
  /\b(?:YOUR|MY|INSERT|REPLACE)[_-][A-Z0-9_-]+\b/,
  /\byour[-_][\w-]+/i,
  /\/path\/to\/[\w./-]*/,
  /\bx{4,}\b/i,
  /…/,
  /(?<=^|\s)\.\.\.(?=\s|$)/m
]

function firstPlaceholder(text: string): string | null {
  for (const pattern of PLACEHOLDERS) {
    const found = pattern.exec(text)
    if (found) {
      return found[0]
    }
  }
  return null
}

/** Names the home folder, which for a terminal in Bloom on a Mac can be Bloom's own. */
export function namesHomeFolder(text: string): boolean {
  return /(?:^|[\s=:"'(])~(?=$|[\s/;&|)"'])|\$\{?HOME\b|(?:^|[;&|]\s*)cd\s*(?=$|[;&|])/m.test(text)
}

/** What a Run button may do with a block; null when there is nothing in it to run. */
export function readShellBlock(code: string): ShellBlockCommand | null {
  const source = code.replace(/\r\n/g, '\n')
  if (source.trim() === '') {
    return null
  }
  if (hasHiddenSigns(source)) {
    return { kind: 'refused', reason: 'hidden-signs' }
  }
  if (source.length > MAX_COMMAND_LENGTH) {
    return { kind: 'refused', reason: 'too-long' }
  }
  const commands = withoutPrompts(source)
  if (commands === null) {
    return { kind: 'refused', reason: 'has-output' }
  }
  const scan = withoutComments(commands)
  const text = scan.text.trim()
  if (text === '') {
    return null
  }
  if (scan.unfinished) {
    return { kind: 'refused', reason: 'unfinished' }
  }
  const placeholder = firstPlaceholder(text)
  if (placeholder) {
    return { kind: 'fill-in', text, placeholder }
  }
  const dangers = findShellDangers(text)
  return {
    kind: 'run',
    text,
    asks: text.includes('\n') || text.length > LONG_LINE || dangers.length > 0,
    dangers,
    namesHome: namesHomeFolder(text)
  }
}
