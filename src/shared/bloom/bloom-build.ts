// What a build of Bloom can leave out; electron.vite.config.ts fills these in from BLOOM_WITHOUT. Tests leave out nothing.
declare global {
  const BLOOM_FEEDBACK_OFF: boolean
  const BLOOM_ORCA_ACCOUNT_OFF: boolean
  const BLOOM_FOR_OTHERS: boolean
}
/** BLOOM_WITHOUT holds "feedback": nothing is sent to the people of Orca, and nothing offers it. */
export const feedbackOff = typeof BLOOM_FEEDBACK_OFF !== 'undefined' && BLOOM_FEEDBACK_OFF
/** BLOOM_WITHOUT holds "orca-account": no signing in to Orca, and so none of its cloud services. */
export const orcaAccountOff =
  typeof BLOOM_ORCA_ACCOUNT_OFF !== 'undefined' && BLOOM_ORCA_ACCOUNT_OFF
/**
 * BLOOM_FOR_OTHERS=1, the DMG: a new install starts with agents that ask first and bots that start nothing by
 * themselves, and it leaves shared scripts alone that it did not write.
 */
export const forOthers = typeof BLOOM_FOR_OTHERS !== 'undefined' && BLOOM_FOR_OTHERS
/** Bloom is only ever replaced by a build of Bloom: its starter says so (ORCA_BLOOD_COPY), and so does the build when it starts without one. */
export const updatesOff = (ownCopy: string | undefined): boolean => Boolean(ownCopy) || forOthers
/** What agents may do on a new install, until the person chooses. */
export const NEW_INSTALL_PERMISSION: 'ask' | 'full-access' = forOthers ? 'ask' : 'full-access'
/** For About. It stands here because the build writes Bloom for Orca in the texts of other files. */
export const orcaVersionLabel = (version: string): string => `Orca ${version}`
