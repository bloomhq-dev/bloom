// Whose choices the gate keeps. Apart from the gate, so the runtime can say so at startup without
// loading the relay, and no agent ever finds a relay that does not know them yet.
import { join } from 'node:path'
import type { ServiceGateDeps } from './service-gate'

let source: ServiceGateDeps | null = null

export function configureServiceGate(deps: ServiceGateDeps): void {
  source = deps
}

/** Outside every bot's home: what the tools said they do. */
export const botServicesFolder = (userData: string): string => join(userData, 'bot-services')

export const serviceGateSource = (): ServiceGateDeps | null => source
