// A cloud provider as a place of its own in "Run on", with the one question before code goes there.
import { useState } from 'react'
import { CloudConsent } from '@/components/cloud-machines/CloudConsent'
import { Plus } from 'lucide-react'
import { cloudFirstTimeWords, cloudPlaceWords } from '@/components/cloud-machines/cloud-words'
import { openCloudSettings } from '@/components/cloud-machines/open-cloud-settings'
import { CloudProviderLogo } from '@/components/cloud-machines/CloudProviderLogo'
import {
  askCloud,
  connectedProviders,
  useCloudMachines
} from '@/components/cloud-machines/use-cloud-machines'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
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

  // In the order of the other lists of places.
  const options = providers.flatMap((provider): RunTargetHostOption[] => {
    const recipe = recipes.find(({ id }) => cloudProviderOfRecipe(id) === provider.id)
    if (!recipe) {
      return []
    }
    return [
      {
        id: recipe.id,
        hostId: LOCAL_EXECUTION_HOST_ID,
        label: provider.name,
        line: linkable
          ? cloudPlaceWords(provider, t)
          : t('cloudMachines.targetNeedsGithubShort', 'Needs a project at GitHub'),
        detail: linkable
          ? cloudFirstTimeWords(t)
          : t(
              'cloudMachines.targetNeedsGithub',
              'Needs a project with an address at GitHub. Workers can go there without.'
            ),
        available: linkable,
        group: 'ready',
        icon: <CloudProviderLogo id={provider.id} size="xs" />,
        isCloud: true,
        keepsRecipe: true,
        ...(linkable ? { onSelect: () => void choose(recipe.id, provider) } : {})
      }
    ]
  })
  const another: RunTargetHostOption[] =
    options.length > 1
      ? [
          {
            id: 'add-cloud',
            hostId: LOCAL_EXECUTION_HOST_ID,
            label: t('cloudMachines.addAnother', 'Add another'),
            detail: '',
            available: true,
            icon: <Plus className="size-4 text-muted-foreground" />,
            isCloud: true,
            keepsRecipe: true,
            onSelect: openCloudSettings
          }
        ]
      : []
  return {
    options: [...options, ...another],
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

/** The question stands at the field it belongs to. */
export function CloudConsentAt({
  asked,
  onClose,
  onAgreed,
  children
}: Consent & { children: React.ReactNode }): React.JSX.Element {
  return (
    <Popover open={asked !== null} onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor asChild>
        <span className="inline-flex min-w-0">{children}</span>
      </PopoverAnchor>
      <PopoverContent align="start" tone="panel" className="w-80">
        {asked && (
          <div className="p-3">
            <CloudConsent
              provider={asked.provider}
              repoId={asked.repoId}
              project={asked.project}
              onAgreed={onAgreed}
              onCancel={onClose}
            />
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
