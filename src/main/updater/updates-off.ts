import { forOthers } from '#shared/bloom/bloom-build'

/** Bloom is only ever replaced by a build of Bloom: its starter says so, and so does the build itself when it starts without one. */
export const UPDATES_OFF = Boolean(process.env.ORCA_BLOOD_COPY) || forOthers
