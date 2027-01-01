/** YouTube asks for at least this, both ways. */
export const PLAYER_MIN_PAGE = 200
/** YouTube's own narrow layout fits from about this width; narrower, the page shows with smaller letters. */
export const PLAYER_PAGE_WIDTH = 556
/** The least room YouTube leaves for what stands around its video before it makes the video smaller. */
const AROUND_VIDEO = 169

/** So high that the video is as wide as the panel. */
export const defaultPageHeight = (width: number): number => {
  const page = Math.max(width, PLAYER_PAGE_WIDTH)
  const height = ((page * 9) / 16 + AROUND_VIDEO) * (width / page)
  return Math.max(PLAYER_MIN_PAGE, Math.ceil(height) + 1)
}
