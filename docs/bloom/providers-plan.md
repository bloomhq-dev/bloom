# Providers in Bloom: plan

## What is there

- OpenCode (`opencode`, `opencode2`) names every model `<provider>/<model>`. Bloom keeps that string in session options, worker receipts, bot launches and Team roles; OpenCode writes provider and model with every request, and the day-book copies both. So the provider is already in the records; what lacks is one place that reads it.
- Chats start over ACP (`src/main/acp/launch/acp-structured-launch-resolution.ts`); terminals through `opencode-model-startup-plan.ts`.
- Keys sit in sealed files (`encrypted-api-key-file-store.ts`): Keychain on the Mac, the sealed store of the server on Linux. Other machines are reached with runtime RPC over the paired connection.
- RouterPlus and OpenCode Go are set up inside OpenCode itself. They stay so.

## Foundation: `src/shared/inference-providers`

- One list: id, name, letter/logo, runtime, OpenCode provider id, allowed models, whether Bloom holds the key.
- `modelOrigin(agent, model)` gives runtime + provider + model; provider `null` is "not known". Nothing is guessed from a model's name.
- Managed by Bloom: `relace` (one model), `vercel-token-pass` (the nine models of the pass). A plain `vercel/...` choice stays what it is: the AI Gateway.

## Starting

- A managed model adds an inline OpenCode config: endpoint, key by environment variable, exact model id in every layer, other models off, and a policy that lets this process use only this provider.
- Token Pass: `providerOptions.gateway.only = ["token-pass"]` in every request.
- Refused before a start: a model outside the list, no key on that machine, OpenCode older than 2, a terminal.
- Another provider picked in a running chat starts OpenCode again with that provider's setup.
- Unmanaged models start byte for byte as before.

## Keys

- `inferenceProviders.status / saveKey / forgetKey` on each machine; the app gives a key to the machines the owner ticks. Never written without sealing.

## Screens

- One `ProviderLine` (logo, provider, model) for selectors, Team, bots, workers, sessions and Usage. Settings gets Providers.
- Usage: each provider of OpenCode its own row; old work without one under "Provider not known".

## Order

Foundation and tests, pictures with made-up data, starting, keys, screens, `worker-start`.
