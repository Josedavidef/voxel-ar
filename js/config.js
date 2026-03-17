/**
 * config.js — All tunable constants for the WebAR Voxel Drawing App.
 * Centralising them here makes it easy to calibrate gesture sensitivity
 * and visual style without touching core logic.
 */

export const CONFIG = {
  // ── Gesture thresholds ──────────────────────────────────────────────────────

  /**
   * Pinch detection: normalised distance between INDEX_FINGER_TIP (landmark 8)
   * and THUMB_TIP (landmark 4). MediaPipe returns coords in [0,1] relative to
   * the image frame, so 0.06 ≈ 6% of screen width — comfortably "pinching".
   */
  PINCH_THRESHOLD: 0.06,

  /**
   * Open-palm detection: the mean y-distance between each fingertip and its
   * corresponding MCP joint (knuckle). When the hand is flat/open the tips are
   * well above the knuckles. Values above this threshold → open palm.
   */
  OPEN_PALM_THRESHOLD: 0.08,

  /**
   * How many consecutive frames both palms must be open before triggering
   * the "clear all voxels" gesture — prevents accidental erasure.
   */
  CLEAR_HOLD_FRAMES: 30,

  // ── 3D Scene mapping ────────────────────────────────────────────────────────

  /**
   * The side-length of each voxel cube in Three.js world units (metres-ish).
   */
  VOXEL_SIZE: 0.18,

  /**
   * Fixed Z-depth at which voxels are placed (in front of the camera).
   * Negative = into the screen from the camera's point of view.
   */
  VOXEL_DEPTH: -3.0,

  /**
   * How hand x/y coords [0,1] expand into scene units.
   * SPREAD_SCALE 3 → hand travels ±1.5 units on each axis.
   */
  SPREAD_SCALE: 3.2,

  /**
   * Grid snapping: voxels snap to a grid of this resolution in world units.
   * Set to 0 to disable snapping (continuous placement).
   */
  GRID_SNAP: 0.18,

  // ── Rotation & orbit ────────────────────────────────────────────────────────

  /**
   * Multiplier that converts left-hand wrist delta (in normalised units)
   * to radians of rotation applied to the voxel group per frame.
   */
  ROTATION_SENSITIVITY: 4.0,

  // ── Visual style ────────────────────────────────────────────────────────────

  /** Neon cyan — skeleton connection lines */
  COLOR_LINE: '#00ffff',
  /** Neon magenta — fingertip landmark dots */
  COLOR_TIP: '#ff00ff',
  /** Neon white/blue — other landmark dots */
  COLOR_DOT: '#aaddff',
  /** Glow spread radius for skeleton canvas (px) */
  GLOW_BLUR: 18,

  /** Palette for voxel colours — cycles as user draws */
  VOXEL_PALETTE: [
    0x00ffff, // cyan
    0xff00ff, // magenta
    0x00ff88, // neon green
    0xffaa00, // amber
    0x8844ff, // violet
    0xff4466, // hot pink
  ],
};
