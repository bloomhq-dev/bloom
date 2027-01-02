import { ProvidersView } from './ProvidersView'
import { useProviderKeys } from './use-provider-keys'

export function ProvidersPane(): React.JSX.Element {
  return <ProvidersView {...useProviderKeys()} />
}
