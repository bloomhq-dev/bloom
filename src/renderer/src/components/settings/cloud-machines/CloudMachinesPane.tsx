// Settings, Cloud machines: one card per provider, with its key, its limits and how Claude signs in there.
import { useCloudMachines } from '@/components/cloud-machines/use-cloud-machines'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { CloudProviderCard } from './CloudProviderCard'

export function CloudMachinesPane(): React.JSX.Element {
  const { providers, machines } = useCloudMachines(true)
  return (
    <div className="space-y-6">
      {providers.length === 0 ? <LoadingSpinner /> : null}
      {providers.map((provider) => (
        <CloudProviderCard
          key={provider.id}
          provider={provider}
          machines={machines.filter((machine) => machine.provider === provider.id).length}
        />
      ))}
    </div>
  )
}
