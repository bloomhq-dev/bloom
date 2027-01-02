// Stand-ins for the programs of Claude's three steps. Each is a small script; what ran is written down.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/** A file `refuse` in the folder lets the first step fail, `refuse-keep` the third. */
export function ownPrograms(steps: string, token: string) {
  const at = (name: string): string => path.join(steps, name)
  const ran = (): string[] =>
    existsSync(at('ran.txt')) ? readFileSync(at('ran.txt'), 'utf8').trim().split('\n') : []

  mkdirSync(at('bin'), { recursive: true })
  const script = (name: string, text: string): void =>
    writeFileSync(at(name), `#!/bin/sh\n${text}`, { mode: 0o755 })
  script(
    'bash',
    `case "$2" in
    'claude setup-token' | 'npx instabox@latest'*)
      echo "$1 $2" >> ${at('ran.txt')}
      PATH=${at('bin')}:/usr/bin:/bin exec /bin/sh -c "$2" ;;
    *) exec /bin/bash "$@" ;;
  esac
  `
  )
  script(
    'bin/claude',
    `echo 'Opening browser to sign in…'
  [ -e ${at('refuse')} ] && { echo 'Sign-in was cancelled.'; exit 1; }
  echo $$ > ${at('pid.txt')}
  stty size > ${at('size.txt')}
  printf 'Paste the code here if asked > '; read -r code
  printf '\\nYour token, valid for 1 year:\\n\\n\\033[33m%s\\033[0m\\n\\nKeep it safe. You cannot see it again.\\n' "$(printf %s ${Buffer.from(
    token
  )
    .toString('base64')
    .match(/.{1,20}/g)!
    .join("''")} | base64 -d)"
  `
  )
  script(
    'bin/npx',
    `[ "$1" = instabox@latest ] || exit 9
  if [ "$2" = --no-skills ]; then echo 'Signed in as Sam.'; echo 'InstaBox is ready.'; exit 0; fi
  [ -e ${at('refuse-keep')} ] && { echo 'InstaBox could not save it.'; exit 1; }
  printf 'Value for %s: ' "$4"; stty -echo; read -r value; stty echo
  printf %s "$value" | (sha256sum 2>/dev/null || shasum -a 256) | cut -d' ' -f1 > ${at('kept.txt')}
  echo "\${#value}" > ${at('long.txt')}
  echo; echo 'Saved for Claude.'
  `
  )
  return { at, ran }
}
