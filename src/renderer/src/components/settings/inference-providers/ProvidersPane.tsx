import { ProvidersView } from './ProvidersView'
import { useProviderAccounts } from './use-provider-accounts'

export function ProvidersPane(): React.JSX.Element {
  return <ProvidersView {...useProviderAccounts()} />
}
