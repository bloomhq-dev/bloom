import { useMemo } from 'react'
import { Check, Folder, GitBranch, GitCommitHorizontal, Server } from 'lucide-react'
import { useShallow } from '@/store/shallow'
import { toast } from 'sonner'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { useAppStore } from '@/store'
import { Button } from '@/components/ui/button'
import { detachedHeadTooltip } from '@/components/source-control/detached-head-labels'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { WorkersOnButton } from '@/components/cloud-machines/WorkersOnButton'
import { usePublishedMachineName } from '@/components/machine-identity/use-published-machine-name'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { getWorktreeGitIdentityDisplay } from '../../../../../../shared/worktree/row-display/git-identity-display'
import { parseExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import {
  createNativeChatComposerWorkspaceSelector,
  type NativeChatComposerWorkspaceTarget
} from './native-chat-composer-workspace'
import { WORKER_DOCK_SURFACE_CLASS } from '../../tools/tasks/dock/WorkerDockPill'
import { NativeChatComposerBranchPicker } from './NativeChatComposerBranchPicker'
import { NativeChatSlackMirrorItem } from '../../slack-mirror/NativeChatSlackMirrorItem'
import { NativeChatAntigravityAuthChip } from '../../antigravity-auth/NativeChatAntigravityAuthChip'

// Trim to cap height so flex centering aligns glyphs with icons; clip x only to keep descenders.
const DETAIL_TEXT =
  'min-w-0 overflow-x-clip text-ellipsis text-2xs whitespace-nowrap [text-box:trim-both_cap_alphabetic]'
// Short of room, names give way to their icons, whose tooltips still say them.
const NAME_TEXT = `${DETAIL_TEXT} @max-[9rem]:hidden`
const DETAIL_BUTTON =
  'h-5.5 min-w-0 shrink justify-start @max-[9rem]:shrink-0 @max-[9rem]:has-[>svg]:px-1'

export function NativeChatComposerWorkspace({
  terminalTabId,
  structuredTransport,
  pendingCreationId,
  isWorking = false
}: {
  terminalTabId: string
  pendingCreationId?: string
  structuredTransport?: NativeChatComposerWorkspaceTarget
  isWorking?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { worktreeId, runtimeEnvironmentId } = structuredTransport ?? {}
  const creationId = pendingCreationId ?? structuredTransport?.pendingCreationId
  const hasTransport = structuredTransport !== undefined
  const selector = useMemo(
    () =>
      createNativeChatComposerWorkspaceSelector(
        terminalTabId,
        hasTransport
          ? { worktreeId, runtimeEnvironmentId: runtimeEnvironmentId ?? null }
          : undefined,
        creationId
      ),
    [terminalTabId, worktreeId, runtimeEnvironmentId, hasTransport, creationId]
  )
  const {
    worktreeId: rowWorktreeId,
    repoId,
    hostId,
    machine,
    checkout,
    path,
    branch,
    head
  } = useAppStore(useShallow(selector))
  const parsedHost = hostId ? parseExecutionHostId(hostId) : null
  const probedMachineName = useRuntimeHostStatusSelector(
    parsedHost?.kind === 'runtime' ? parsedHost.environmentId : null,
    (entry) => entry?.status?.machineName?.trim() || null
  )
  const displayedMachine =
    parsedHost?.kind === 'runtime' && machine === parsedHost.environmentId
      ? (probedMachineName ?? machine)
      : machine

  const identity = getWorktreeGitIdentityDisplay({ branch, head })
  const label =
    identity?.kind === 'branch'
      ? identity.branchName
      : identity
        ? t(
            'components.native-chat.composerWorkspace.detachedCommit',
            'Commit {{head}} (not a branch)',
            {
              head: identity.shortHead
            }
          )
        : undefined
  const identityCopyValue = identity?.kind === 'branch' ? identity.branchName : head
  const onCopyError = () => {
    toast.error(t('components.native-chat.composerWorkspace.copyFailed', 'Failed to copy'))
  }
  const identityCopy = useClipboardTextCopyFeedback(identityCopyValue ?? '', { onCopyError })
  const copiedLabel = t('components.native-chat.copyMessage.copied', 'Copied')
  const copyIdentityButton =
    identity && label ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost-inset"
            size="xs"
            className={DETAIL_BUTTON}
            aria-label={t(
              'components.native-chat.composerWorkspace.copyIdentity',
              'Copy {{value0}}',
              { value0: label }
            )}
            onClick={() => void identityCopy.copyText()}
          >
            {identityCopy.status === 'copied' ? (
              <Check className="size-3 text-status-success" aria-hidden />
            ) : identity.kind === 'branch' ? (
              <GitBranch className="size-3" aria-hidden />
            ) : (
              <GitCommitHorizontal className="size-3" aria-hidden />
            )}
            <span className={`${NAME_TEXT} font-mono`}>{label}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {identity.kind === 'detached' ? detachedHeadTooltip(t, identity.shortHead) : label}
        </TooltipContent>
      </Tooltip>
    ) : null

  return (
    <div
      data-native-chat-composer-labels=""
      className={cn(
        WORKER_DOCK_SURFACE_CLASS,
        'flex h-6.5 w-fit max-w-full min-w-0 items-center gap-0.5 overflow-hidden rounded-xl px-1 text-2xs text-muted-foreground shadow-sm @max-[3.25rem]:hidden'
      )}
    >
      {hostId && displayedMachine !== undefined && (
        <MachineLabel
          name={displayedMachine}
          local={hostId === 'local'}
          // A branch needs the room more: the machine goes to its icon first.
          textClassName={
            identity || (creationId && !rowWorktreeId)
              ? `${DETAIL_TEXT} @max-[17rem]:hidden`
              : NAME_TEXT
          }
        />
      )}
      {checkout && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className={cn(
                DETAIL_BUTTON,
                'flex max-w-[14rem] items-center gap-1 rounded-md px-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset'
              )}
            >
              <Folder className="size-3 shrink-0" aria-hidden />
              <span className={NAME_TEXT}>{checkout}</span>
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {path ?? checkout}
          </TooltipContent>
        </Tooltip>
      )}
      <span role="status" className="sr-only">
        {identityCopy.status === 'copied' && copiedLabel}
      </span>
      <NativeChatSlackMirrorItem className={DETAIL_BUTTON} textClassName={NAME_TEXT} />
      {identity && (
        <div className="flex min-w-0 shrink items-center @max-[9rem]:shrink-0">
          {identity.kind === 'branch' &&
          rowWorktreeId &&
          repoId &&
          hostId &&
          path &&
          // Direct SSH ids aren't served by the git switch route; those keep click-to-copy.
          parseExecutionHostId(hostId)?.kind !== 'ssh' ? (
            <NativeChatComposerBranchPicker
              worktreeId={rowWorktreeId}
              worktreePath={path}
              hostId={hostId}
              repoId={repoId}
              branch={identity.branchName}
              turnActive={isWorking}
              className={DETAIL_BUTTON}
              textClassName={NAME_TEXT}
              fallback={copyIdentityButton}
            />
          ) : (
            copyIdentityButton
          )}
        </div>
      )}
      {structuredTransport?.sessionId && runtimeEnvironmentId == null && !creationId && (
        <WorkersOnButton
          sessionId={structuredTransport.sessionId}
          repoId={identity ? repoId : undefined}
          project={checkout}
          className={DETAIL_BUTTON}
          textClassName={NAME_TEXT}
        />
      )}
      <NativeChatAntigravityAuthChip className={DETAIL_BUTTON} textClassName={NAME_TEXT} />
    </div>
  )
}

function MachineLabel({
  name,
  local,
  textClassName
}: {
  name: string
  local: boolean
  textClassName: string
}): React.JSX.Element {
  const published = usePublishedMachineName(name)
  const shown = local ? (published ?? name) : name
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Focusable, so the keyboard reaches the name when only the icon fits. */}
        <span
          role="img"
          aria-label={shown}
          tabIndex={0}
          className="flex h-5.5 max-w-[10rem] min-w-0 shrink items-center @max-[4.75rem]:hidden gap-1 rounded-md px-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset @max-[9rem]:shrink-0 @max-[9rem]:px-1"
        >
          <Server className="size-3 shrink-0" aria-hidden />
          <span className={textClassName}>{shown}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {shown}
      </TooltipContent>
    </Tooltip>
  )
}
