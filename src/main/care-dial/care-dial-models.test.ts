import { expect, it } from 'vitest'
import { CARE_SETUPS } from '#shared/care-dial/care-dial'
import requirements from '../agent-cli-update/agent-cli-model-requirements.json'

// A step that names a retired model would refuse every chat and worker started on it.
it('names only models that are still on the list, at levels they have', () => {
  const gone = Object.entries(CARE_SETUPS).flatMap(([agent, steps]) =>
    Object.entries(steps).flatMap(([step, { model, effort }]) => {
      const listed = requirements.models.find((row) => row.agent === agent && row.id === model)
      return listed && (!listed.efforts || listed.efforts.includes(effort))
        ? []
        : [`${agent} ${step}: ${model} ${effort}`]
    })
  )
  expect(gone).toEqual([])
})
