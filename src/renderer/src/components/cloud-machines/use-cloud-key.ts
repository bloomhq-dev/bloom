// The key of a provider, from its field to the keychain. It is never put in React's state, which writes a
// field's value into the page where a snapshot of the page finds it.
import { useRef, useState } from 'react'
import { errorMessage } from '#shared/errors/error-message'
import type { CloudProviderId } from '#shared/cloud-machines/cloud-machines'
import { askCloud } from './use-cloud-machines'

const SHORTEST_KEY = 8

export type CloudKey = ReturnType<typeof useCloudKey>

export function useCloudKey(provider: CloudProviderId, onConnected?: () => void) {
  const field = useRef<HTMLInputElement>(null)
  const [filled, setFilled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const typed = (): string => field.current?.value.trim() ?? ''
  return {
    field,
    busy,
    why,
    ready: filled && !busy,
    onInput: () => {
      setWhy(null)
      setFilled(typed().length >= SHORTEST_KEY)
    },
    onSubmit: (event: React.FormEvent): void => {
      event.preventDefault()
      const key = typed()
      if (busy || key.length < SHORTEST_KEY) {
        return
      }
      setBusy(true)
      setWhy(null)
      askCloud('cloudMachines.connect', { provider, key })
        .then(() => {
          if (field.current) {
            field.current.value = ''
          }
          setFilled(false)
          onConnected?.()
        })
        .catch((error: unknown) => setWhy(errorMessage(error)))
        .finally(() => setBusy(false))
    }
  }
}
