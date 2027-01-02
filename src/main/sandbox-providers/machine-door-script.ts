// SSH inside a provider's command channel. sshd runs once per connection as the machine's own user,
// so nothing listens on a port and no root is needed after preparation.
import { quotePosixShell } from '#shared/shell/launch/shell-argument-quoting'

const DOOR = '$HOME/.bloom-door'

/** Makes a fresh host key every time: a copy of a prepared machine must not share its identity. */
export function buildOpenDoorCommand(publicKey: string): string {
  return [
    'set -e',
    'umask 077',
    `d="${DOOR}"`,
    'rm -rf "$d" && mkdir -p "$d"',
    `ssh-keygen -q -t ed25519 -N '' -C bloom -f "$d/host"`,
    `printf '%s\\n' ${quotePosixShell(publicKey)} > "$d/keys"`,
    'cat > "$d/sshd_config" <<EOF',
    'HostKey $d/host',
    'AuthorizedKeysFile $d/keys',
    'AuthenticationMethods publickey',
    'PasswordAuthentication no',
    'UsePAM no',
    'StrictModes no',
    'AllowTcpForwarding yes',
    'AllowAgentForwarding no',
    'X11Forwarding no',
    'PidFile none',
    'LogLevel ERROR',
    'Subsystem sftp internal-sftp',
    'EOF',
    'id -un',
    'cat "$d/host.pub"'
  ].join('\n')
}

export const DOOR_CONNECTION_COMMAND = `exec "$(command -v sshd || echo /usr/sbin/sshd)" -i -f "${DOOR}/sshd_config"`

export function parseOpenDoorOutput(stdout: string): { username: string; hostKey: string } | null {
  const lines = stdout.trim().split('\n')
  const hostKey = lines.at(-1)?.trim() ?? ''
  const username = lines.at(-2)?.trim() ?? ''
  return /^[a-z_][a-z0-9_-]*$/.test(username) && /^ssh-ed25519 [A-Za-z0-9+/=]+/.test(hostKey)
    ? { username, hostKey: hostKey.split(' ').slice(0, 2).join(' ') }
    : null
}
