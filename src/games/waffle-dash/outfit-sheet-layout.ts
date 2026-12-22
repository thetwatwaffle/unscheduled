// Layout of a dressed-runner sheet. Shared by the game and by the renderer in scripts/waffle-dash-outfits,
// so a sheet is always read the way it was drawn.
export const DRESS_SHEET = {
  cols: 6,
  rows: 4,
  /** Cell size in pixels. */
  cw: 384,
  ch: 480,
  /** Pixels per figure unit (a figure is 30 units to its half-width). */
  scale: 4,
  /** Figure units from the top of a cell down to the runner's anchor point. */
  anchorY: 65,
  stand: 0,
  run: 1,
  boost: 9,
  runFrames: 8,
  sticky: 17,
  stickyFrames: 2,
  dizzy: 19,
  ouch: 20,
} as const;
/** One standing picture per outfit, side by side, for the shop's try-on. */
export const PREVIEW_CELL = 480;
