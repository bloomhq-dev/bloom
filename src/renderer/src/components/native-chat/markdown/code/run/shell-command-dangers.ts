/** Why a command is shown once more before it runs. A help for the eye, not a guard: see the limits below. */
export type ShellDanger =
  | 'admin'
  | 'deletes'
  | 'unseen-code'
  | 'disk'
  | 'git'
  | 'rights'
  | 'stops'
  | 'settings'
  | 'data'
  | 'sends'
  | 'lookalike'
  | 'history'
  | 'later'

/*
 * Limits. It reads words, not what they do: a script, a Makefile, an alias, an npm or python program, a
 * variable or an encoded text can do all of this without a word of it here.
 */

// A command word: at the start, after a separator, or after a word that runs its arguments; with or without a path.
const START =
  '(?:^|[\\n;&|({`!]|\\b(?:then|do|else|exec|command|builtin|nohup|time|nice|env|xargs|sudo|doas)\\b)\\s*(?:-\\S+\\s+|\\w+=\\S*\\s+)*(?:[\\w.~/-]*/)?'
const SHELLS =
  '(?:ba|z|da|k|fi|a)?sh|python[\\d.]*|perl|ruby|node|bun|deno|php|osascript|lua|pwsh|tclsh'
const word = (names: string, rest = '(?![\\w-])'): RegExp =>
  new RegExp(`${START}(?:${names})${rest}`, 'i')
/** `names` with one of `flags` further on in the same command. */
const withFlag = (names: string, flags: string): RegExp =>
  word(names, `(?![\\w-])[^\\n;&|]*?\\s(?:${flags})`)

const RULES: readonly (readonly [ShellDanger, readonly RegExp[]])[] = [
  ['admin', [word('sudo|doas|su|pkexec|run0|runas')]],
  [
    'deletes',
    [
      withFlag('rm', '-[a-z]*[rf]|--recursive|--force|[^\\s]*\\*'),
      word('shred|srm|unlink|trash'),
      withFlag('find|fd', '-delete|-exec(?:dir)?|-ok|-x|-X'),
      withFlag('rsync', '--delete\\S*|--remove-source-files'),
      word('truncate'),
      word('xargs', '[^\\n;&|]*\\brm\\b')
    ]
  ],
  [
    'unseen-code',
    [
      new RegExp(
        `\\|&?\\s*(?:sudo\\s+(?:-\\S+\\s+)*)?(?:env\\s+)?(?:[\\w./~-]*/)?(?:${SHELLS})(?![\\w-])`,
        'i'
      ),
      new RegExp(`(?:${SHELLS}|source|\\.)\\s+(?:-\\S+\\s+)*[<$"']*\\(\\s*(?:curl|wget)`, 'i'),
      /[$<]\(\s*(?:curl|wget)\b|`\s*(?:curl|wget)\b/i,
      word('eval'),
      /\bbase64\s+(?:-d|-D|--decode)\b/,
      new RegExp(
        `\\b(?:curl|wget)\\b[\\s\\S]*(?:\\bchmod\\s+\\S*x|(?:&&|[;\\n])\\s*(?:\\.{1,2}/|(?:[\\w./~-]*/)?(?:${SHELLS}|source)(?![\\w-])))`,
        'i'
      )
    ]
  ],
  [
    'disk',
    [
      withFlag('dd', 'of='),
      word(
        'mkfs(?:\\.\\w+)?|fdisk|sfdisk|gdisk|sgdisk|parted|wipefs|mkswap|diskutil|hdiutil|cryptsetup|format'
      ),
      />\s*\/dev\/(?!null\b|stdout\b|stderr\b|tty\b)/
    ]
  ],
  [
    'git',
    [
      withFlag(
        'git',
        'push\\b[^\\n;&|]*?\\s(?:-[a-z]*[fd]\\b|--force\\S*|--mirror|--delete|--prune|\\+\\S|:\\S)'
      ),
      withFlag('git', 'reset\\b[^\\n;&|]*--hard|clean\\b|filter-branch|filter-repo|rebase\\b'),
      withFlag('git', 'branch\\b[^\\n;&|]*?\\s(?:-D|-[a-z]*f\\b|--delete)'),
      withFlag(
        'git',
        'stash\\s+(?:drop|clear)|checkout\\b[^\\n;&|]*\\s(?:--|-f|\\.)(?:\\s|$)|restore\\b|worktree\\s+remove'
      ),
      withFlag('git', 'reflog\\s+(?:expire|delete)|update-ref\\b|gc\\b[^\\n;&|]*--prune'),
      withFlag('gh', '(?:repo|release|secret|issue)\\s+delete')
    ]
  ],
  [
    'rights',
    [
      withFlag(
        'chmod|chown|chgrp|chflags|setfacl',
        '-[a-z]*R|--recursive|0?[0-7]?777|[+]s|a\\+\\S*w'
      )
    ]
  ],
  [
    'stops',
    [
      word('kill|killall|pkill|shutdown|reboot|halt|poweroff|init'),
      withFlag(
        'systemctl|service|launchctl',
        '(?:stop|disable|mask|restart|kill|bootout|unload|remove)\\b'
      ),
      /:\s*\(\s*\)\s*\{/
    ]
  ],
  [
    'settings',
    [
      /(?:>|\btee\b[^\n;&|]*\s)\s*\S*(?:\/etc\/|\/usr\/|\/boot\/|\/System\/|\/Library\/|\.ssh\b|\.(?:zsh|bash)\w*|\.z?profile|\.gitconfig|\.npmrc|config\.fish)/,
      /(?:^|[\s=/])(?:\.ssh\/|authorized_keys\b)/,
      word(
        'crontab|visudo|passwd|usermod|useradd|userdel|defaults|csrutil|spctl|iptables|ufw|nft|sysctl|chsh'
      ),
      word('history', '\\s+-c')
    ]
  ],
  [
    'data',
    [
      /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA|USER|INDEX)|TRUNCATE\s+(?:TABLE\s+)?\w|DELETE\s+FROM)\b/i,
      withFlag(
        'docker|podman|docker-compose',
        '(?:\\S*prune|rmi?|down\\b[^\\n;&|]*\\s(?:-v|--volumes)|volume\\s+rm|--privileged)(?![\\w-])'
      ),
      withFlag('kubectl|helm|oc', '(?:delete|uninstall|drain)\\b'),
      withFlag('terraform|tofu|pulumi|cdk', '(?:destroy|apply|up|deploy)\\b'),
      withFlag(
        'aws|gcloud|az|wrangler|heroku|fly|flyctl|vercel',
        '\\S*(?:delete|destroy|rm|rb|remove|terminate)\\S*'
      ),
      word('dropdb|flushall|redis-cli', '(?![\\w-])[^\\n;&|]*')
    ]
  ],
  [
    'sends',
    [
      withFlag(
        'curl',
        '-[a-zA-Z]*[TFd]|--(?:data|form|upload-file|json)\\S*|(?:-X\\s*|--request[ =])(?!GET\\b|HEAD\\b)'
      ),
      withFlag('wget', '--(?:post|body|method)\\S*'),
      withFlag(
        'npm|pnpm|yarn|bun|cargo|gem|twine|poetry|uv',
        '(?:publish|unpublish|upload|push|yank)\\b'
      ),
      word('scp|sftp|nc|ncat|netcat|socat|telnet')
    ]
  ],
  [
    'later',
    [
      // After one of these, the next block can run something else than it says.
      word('alias|trap|bindkey|function'),
      /(?:^|[\n;&|({])\s*[\w.-]+\s*\(\s*\)/,
      /(?:^|[\s;&|(])(?:PATH|BASH_ENV|PROMPT_COMMAND|LD_PRELOAD|DYLD_\w+|GIT_SSH\w*)\+?=/
    ]
  ]
]

/** As the shell reads it: quotes and backslashes gone, a continued line one line. */
function unquoted(text: string): string {
  return text
    .replace(/\\\n/g, ' ')
    .replace(/\$\{?IFS\}?/g, ' ')
    .replace(/["'\\]/g, '')
}

/** Empty when no rule knows the command, which does not say that it is safe. */
export function findShellDangers(text: string): ShellDanger[] {
  const readings = [text, unquoted(text)]
  const found = RULES.filter(([, patterns]) =>
    patterns.some((pattern) => readings.some((reading) => pattern.test(reading)))
  ).map(([danger]) => danger)
  // Letters of other scripts, a dotless i, a long s and typographic quotes and dashes pass for plain ones.
  if (/[^\n\t\x20-\x7e\u00c0-\u017f]|[\u0131\u0138\u017f]/.test(text)) {
    found.push('lookalike')
  }
  // bash and zsh put an older command where "!word" stands, also in double quotes, and for a line with "^old^new".
  const plainQuotes = /["\\]/.test(text) ? text : text.replace(/'[^'\n]*'/g, '')
  if (/!(?![\s=("]|$)|^\s*\^/m.test(plainQuotes)) {
    found.push('history')
  }
  return found
}
