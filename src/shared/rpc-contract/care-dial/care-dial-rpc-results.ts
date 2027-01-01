import type { CareChoice } from '../../care-dial/care-dial'

export type CareDialRpcResults = {
  /** What was chosen; it holds only while the model and effort still match (`careChoiceHolds`). */
  'careDial.get': { choice: CareChoice | null }
  'careDial.set': { choice: CareChoice | null }
}
