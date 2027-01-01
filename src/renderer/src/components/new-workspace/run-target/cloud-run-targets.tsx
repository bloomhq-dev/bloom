// A cloud provider as a place of its own in "Run on", with the one question before code goes there.
import { useState } from 'react'
import { Cloud } from 'lucide-react'
import { CloudConsent } from '@/components/cloud-machines/CloudConsent'
import {
  askCloud,
  connectedProviders,
  useCloudMachines
} from '@/components/cloud-machines/use-cloud-machines'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  cloudProviderOfRecipe,
  type CloudProviderView
} from '#shared/cloud-machines/cloud-machines'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import {
  getProjectIdentityKey,
  isRepoKeyedProjectId
} from '#shared/project/host-setup/project-host-setup-projection'
import type { EphemeralVmRecipeOption, RunTargetHostOption } from './run-target-options'

type Consent = {
  asked: { provider: CloudProviderView; repoId: string; project: string; recipeId: string } | null
  onClose: () => void
  onAgreed: () => void
}

export function useCloudRunTargets({
  recipes,
  recipeValue,
  repoId,
  projectId,
  onRecipeChange
}: {
  recipes: readonly EphemeralVmRecipeOption[]
  recipeValue: string | null
  repoId: string | null
  projectId: string | null
  onRecipeChange?: (recipeId: string | null) => void
}): {
  options: RunTargetHostOption[]
  otherRecipes: EphemeralVmRecipeOption[]
  /** The row that is chosen, or null when this computer or a recipe is. */
  chosenId: string | null
  consent: Consent
} {
  const t = useTranslate()
  const providers = connectedProviders(useCloudMachines())
  const repo = useAppStoreKey('repos').find(({ id }) => id === repoId)
  const [asked, setAsked] = useState<Consent['asked']>(null)
  // The server there links its copy to the project here by the address at GitHub.
  const linkable =
    repo !== undefined &&
    (getProjectIdentityKey(repo).startsWith('github:') ||
      (projectId !== null && !isRepoKeyedProjectId(projectId)))

  const choose = async (recipeId: string, provider: CloudProviderView): Promise<void> => {
    if (!repo) {
      return
    }
    const { agreed } = await askCloud<{ agreed: object | null }>('cloudMachines.agreed', {
      provider: provider.id,
      repoId: repo.id
    })
    if (agreed) {
      onRecipeChange?.(recipeId)
    } else {
      setAsked({ provider, repoId: repo.id, project: repo.displayName, recipeId })
    }
  }

  const options = recipes.flatMap((recipe): RunTargetHostOption[] => {
    const provider = providers.find(({ id }) => id === cloudProviderOfRecipe(recipe.id))
    if (!provider) {
      return []
    }
    return [
      {
        id: recipe.id,
        hostId: LOCAL_EXECUTION_HOST_ID,
        label: provider.name,
        detail: !linkable
          ? t(
              'cloudMachines.targetNeedsGithub',
              'Needs a project with an address at GitHub. Workers can go there without.'
            )
          : provider.trouble
            ? t('cloudMachines.placeTrouble', 'Cannot be reached now')
            : t(
                'cloudMachines.target',
                'A machine of its own. About a minute, 3 the first time in a project.'
              ),
        available: linkable,
        group: 'ready',
        icon: <Cloud className="size-3.5 shrink-0 text-muted-foreground" />,
        twoLines: true,
        keepsRecipe: true,
        ...(linkable ? { onSelect: () => void choose(recipe.id, provider) } : {})
      }
    ]
  })
  return {
    options,
    otherRecipes: recipes.filter(({ id }) => cloudProviderOfRecipe(id) === null),
    chosenId: options.find(({ id }) => id === recipeValue)?.id ?? null,
    consent: {
      asked,
      onClose: () => setAsked(null),
      onAgreed: () => {
        if (asked) {
          onRecipeChange?.(asked.recipeId)
        }
        setAsked(null)
      }
    }
  }
}

export function CloudConsentDialog({ asked, onClose, onAgreed }: Consent): React.JSX.Element {
  const t = useTranslate()
  return (
    <Dialog open={asked !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm p-4" showCloseButton={false}>
        <DialogTitle className="sr-only">
          {t('cloudMachines.consentDialog', 'Before the code goes there')}
        </DialogTitle>
        <DialogDescription className="sr-only">{asked?.provider.name}</DialogDescription>
        {asked && (
          <CloudConsent
            provider={asked.provider}
            repoId={asked.repoId}
            project={asked.project}
            onAgreed={onAgreed}
            onCancel={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
