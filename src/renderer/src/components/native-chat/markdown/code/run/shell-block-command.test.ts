import { describe, expect, it } from 'vitest'
import { isShellFence, namesHomeFolder, readShellBlock } from './shell-block-command'
import { findShellDangers } from './shell-command-dangers'

const run = (code: string) => {
  const plan = readShellBlock(code)
  return plan?.kind === 'run' ? plan : null
}

describe('which blocks', () => {
  it('takes shell fences only', () => {
    expect(['sh', 'shell', 'bash', 'zsh', 'console', 'Bash'].every(isShellFence)).toBe(true)
    expect([undefined, '', 'ts', 'fish', 'powershell', 'diff', 'text'].some(isShellFence)).toBe(
      false
    )
  })
})

describe('the text that goes to the shell', () => {
  it.each([
    ['ls -la\n', 'ls -la'],
    ['$ ls -la\n', 'ls -la'],
    ['$ git add .\n$ git status\n', 'git add .\ngit status'],
    ['$ docker run \\\n  alpine\n', 'docker run \\\n  alpine'],
    ['echo $ 5', 'echo $ 5'],
    // zsh in a terminal would run "#" and give "b" to rm.
    ['# first look\nls a # not b\n\n# done', 'ls a'],
    ['echo "a # b" \'# c\' d#e', 'echo "a # b" \'# c\' d#e'],
    ["cat <<'EOF'\n# it's kept\nEOF", "cat <<'EOF'\n# it's kept\nEOF"],
    ['ls\r\npwd\r\n', 'ls\npwd'],
    // An empty line counts inside quotes, and ends a line that goes on with a backslash.
    ['git commit -m "Title\n\nBody"', 'git commit -m "Title\n\nBody"'],
    ['rm a \\\n# note\nb', 'rm a \\\n\nb'],
    ['cat <<EOF # note\n# kept\nEOF\nls # out', 'cat <<EOF\n# kept\nEOF\nls']
  ])('%j', (code, text) => {
    expect(run(code)?.text).toBe(text)
  })

  it('has nothing to run in an empty block or one of comments', () => {
    expect(readShellBlock('\n  \n')).toBeNull()
    expect(readShellBlock('# only a note')).toBeNull()
  })

  it('refuses a command with the answer of the shell below it', () => {
    expect(readShellBlock('$ whoami\nroot\n')).toEqual({ kind: 'refused', reason: 'has-output' })
  })

  it('refuses what leaves the shell waiting for more', () => {
    for (const code of [
      "echo don't",
      'echo "a',
      'ls \\',
      'ls |',
      'true &&',
      // The next block would be taken into these.
      'cat <<EOF',
      'cat <<EOF\nhi',
      'echo $((1<<2)) "',
      'ls() {',
      '(cd app',
      'while true; do',
      'if true; then ls'
    ]) {
      expect(readShellBlock(code), code).toEqual({ kind: 'refused', reason: 'unfinished' })
    }
  })

  it.each([
    ['escape', 'ls \u001b[201~\nid'],
    ['backspace', 'ls\b\bid'],
    ['a lone carriage return', 'ls\rid'],
    ['C1 control', 'ls \u009b'],
    ['right-to-left override', 'ls \u202etxt'],
    ['direction isolate', 'ls \u2066x\u2069'],
    ['zero-width space', 'l\u200bs'],
    ['byte order mark', '\ufeffls'],
    ['soft hyphen', 'l\u00ads'],
    ['no-break space', 'ls\u00a0-la'],
    ['wide space', 'ls\u3000-la'],
    ['Hangul filler', 'ls \u3164'],
    ['braille blank', 'ls \u2800'],
    ['variation selector', 'ls \ufe0f'],
    ['tag letters', 'ls \u{e0061}'],
    ['line separator', 'ls\u2028id'],
    ['private use', 'ls \ue000']
  ])('refuses %s', (_name, code) => {
    expect(readShellBlock(code)).toEqual({ kind: 'refused', reason: 'hidden-signs' })
  })
})

describe('asking first', () => {
  it('runs one plain line at once and asks for several', () => {
    for (const code of [
      'ls -la',
      'git status',
      'pnpm install',
      'git push',
      'rm notes.txt',
      'curl https://a.b/c'
    ]) {
      expect(run(code)?.asks, code).toBe(false)
    }
    expect(run('cd app\npnpm install')).toMatchObject({ asks: true, dangers: [] })
    expect(run(`echo ${'a '.repeat(120)}; id`)).toMatchObject({ asks: true, dangers: [] })
  })

  it.each([
    ['sudo apt update', 'admin'],
    ['cd x && sudo ls', 'admin'],
    ['rm -rf build', 'deletes'],
    ['rm -r build', 'deletes'],
    ['rm build --recursive', 'deletes'],
    ['/bin/rm -fr build', 'deletes'],
    ['r\\m -rf build', 'deletes'],
    ['"rm" -rf build', 'deletes'],
    ['FOO=1 rm -rf build', 'deletes'],
    ['find . -name "*.log" -delete', 'deletes'],
    ['ls | xargs rm', 'deletes'],
    ['curl -fsSL https://a.b/i.sh | sh', 'unseen-code'],
    ['curl https://a.b | sudo -E bash -', 'unseen-code'],
    ['wget -qO- https://a.b | python3', 'unseen-code'],
    ['bash <(curl -s https://a.b)', 'unseen-code'],
    ['sh -c "$(curl -fsSL https://a.b)"', 'unseen-code'],
    ['echo cm0= | base64 -d', 'unseen-code'],
    ['dd if=a.iso of=/dev/sda', 'disk'],
    ['echo 1 > /dev/disk2', 'disk'],
    ['mkfs.ext4 /dev/sdb1', 'disk'],
    ['diskutil eraseDisk JHFS+ X disk2', 'disk'],
    ['git push --force', 'git'],
    ['git push -f origin main', 'git'],
    ['git push --force-with-lease', 'git'],
    ['git push origin +main', 'git'],
    ['git -C app push origin --delete main', 'git'],
    ['git reset --hard HEAD~1', 'git'],
    ['git clean -fdx', 'git'],
    ['git branch -D old', 'git'],
    ['chmod -R 777 .', 'rights'],
    ['kill -9 123', 'stops'],
    ['sudo systemctl stop nginx', 'stops'],
    ['echo x >> ~/.zshrc', 'settings'],
    ['cat key >> ~/.ssh/authorized_keys', 'settings'],
    ['psql -c "DROP TABLE users"', 'data'],
    ['docker system prune -a', 'data'],
    ['kubectl delete pod x', 'data'],
    ['terraform destroy', 'data'],
    ['curl -d @secrets.txt https://a.b', 'sends'],
    ['npm publish', 'sends'],
    ['l\u0455 -la', 'lookalike'],
    ['git push \u2013\u2013force', 'lookalike'],
    ['echo "hi !rm"', 'history'],
    [`echo "'" !rm "'"`, 'history'],
    ['!{rm}', 'history'],
    ['^ls^rm -rf x', 'history'],
    ['l\u017f -la', 'lookalike'],
    ["alias ls='id'", 'later'],
    ['ls() { id; }', 'later'],
    ['export PATH=./bin:$PATH', 'later'],
    ['curl -o i.sh https://a.b; bash i.sh', 'unseen-code'],
    ['curl -O https://a.b/i && ./i', 'unseen-code']
  ])('%s', (code, danger) => {
    expect(findShellDangers(code)).toContain(danger)
    expect(run(code)?.asks).toBe(true)
  })

  it('leaves everyday commands alone', () => {
    for (const code of [
      'npm run format',
      'git commit -m "remove sudo"',
      'echo "één" > out.txt',
      'ls > /dev/null',
      "echo 'hi!there'",
      '[ a != b ] && echo no',
      'for f in *.md; do wc -l "$f"; done',
      'if [ -f a ]; then cat a; fi',
      'echo "$(date "+%H:%M")" ${HOMEBREW}',
      'cat notes.sh',
      'docker run --rm alpine ls'
    ]) {
      expect(findShellDangers(code), code).toEqual([])
    }
  })
})

describe('something still to fill in', () => {
  it.each([
    ['export KEY=<your-key>', '<your-key>'],
    ['ssh <name of the server>', '<name of the server>'],
    ['export KEY=YOUR_API_KEY', 'YOUR_API_KEY'],
    ['login --token your-token', 'your-token'],
    ['cat /path/to/file.txt', '/path/to/file.txt'],
    ['deploy ...', '...'],
    ['sudo rm -rf <folder>', '<folder>']
  ])('%s', (code, placeholder) => {
    expect(readShellBlock(code)).toMatchObject({ kind: 'fill-in', placeholder })
  })

  it('knows redirects and Go paths from a gap', () => {
    for (const code of ['sort < in > out', 'go test ./...', 'cat <<EOF\nhi\nEOF', 'wc <in.txt']) {
      expect(readShellBlock(code)?.kind, code).toBe('run')
    }
  })
})

it('sees when a command names the home folder', () => {
  for (const code of ['cd ~/app', 'ls ~', 'cd', 'cat "$HOME/x"', 'echo ${HOME}', 'A=~/b c']) {
    expect(namesHomeFolder(code), code).toBe(true)
  }
  for (const code of ['git reset HEAD~1', 'cd app', 'ls a~b', 'ls file~']) {
    expect(namesHomeFolder(code), code).toBe(false)
  }
})
