import { appStoreActions } from '@/store/actions'

export function openCloudSettings(): void {
  appStoreActions.openSettingsPage()
  appStoreActions.openSettingsTarget({ pane: 'cloud-machines', repoId: null })
  // A new workspace is chosen in a window of its own.
  appStoreActions.closeModal()
}
