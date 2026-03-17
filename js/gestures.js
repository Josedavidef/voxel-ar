/**
 * gestures.js — Gesture detection from MediaPipe hand landmarks
 *
 * MediaPipe landmark indices (used throughout):
 *  0  WRIST
 *  1–4  THUMB   (CMC, MCP, IP, TIP)
 *  5–8  INDEX   (MCP, PIP, DIP, TIP)
 *  9–12 MIDDLE  (MCP, PIP, DIP, TIP)
 *  13–16 RING   (MCP, PIP, DIP, TIP)
 *  17–20 PINKY  (MCP, PIP, DIP, TIP)
 *
 * Each landmark has:
 *   x, y  — normalised [0,1] relative to image frame (origin top-left)
 *   z      — depth relative to wrist; more negative = further from camera
 *             (MediaPipe's Z is less accurate than X/Y but still useful)
 *
 * ── 3D coordinate mapping (explained) ──────────────────────────────────────
 *
 *  MediaPipe  →  Three.js scene
 *  ─────────────────────────────────────────────────────────────────────────
 *  x ∈ [0,1]   →  sceneX = (0.5 - x) * SPREAD_SCALE
 *                  (0.5-x flips so moving right hand right → +X in scene;
 *                   also compensates for mirror-mode camera)
 *
 *  y ∈ [0,1]   →  sceneY = (0.5 - y) * SPREAD_SCALE
 *                  (0.5-y inverts Y so moving hand up → +Y in scene)
 *
 *  z (relative) →  sceneZ = VOXEL_DEPTH + z * Z_SCALE
 *                  (adds subtle depth variation from wrist-relative Z)
 *
 *  Grid snapping: each axis is rounded to the nearest GRID_SNAP step so
 *  adjacent voxels align cleanly into a voxel grid.
 * ─────────────────────────────────────────────────────────────────────────
 */

import { CONFIG } from './config.js';

// ── Landmark index aliases for readability ────────────────────────────────────
const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_TIP: 12,
  RING_MCP: 13,  RING_TIP: 16,
  PINKY_MCP: 17, PINKY_TIP: 20,
};

// Fingertip / MCP pairs for open-palm detection
const FINGER_PAIRS = [
  [LM.INDEX_TIP,  LM.INDEX_MCP],
  [LM.MIDDLE_TIP, LM.MIDDLE_MCP],
  [LM.RING_TIP,   LM.RING_MCP],
  [LM.PINKY_TIP,  LM.PINKY_MCP],
];

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Euclidean distance between two landmarks in normalised [0,1] space.
 * Works in 2D (ignoring Z) which is sufficient for pinch detection.
 */
function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Snap a value to the nearest multiple of `step`.
 */
function snap(value, step) {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

// ── Gesture detectors ─────────────────────────────────────────────────────────

/**
 * Returns true when the index finger tip and thumb tip are close enough
 * to constitute a "pinch" gesture.
 * @param {Object[]} landmarks  Array of 21 MediaPipe landmark objects
 */
export function isPinching(landmarks) {
  if (!landmarks) return false;
  return dist2D(landmarks[LM.INDEX_TIP], landmarks[LM.THUMB_TIP]) < CONFIG.PINCH_THRESHOLD;
}

/**
 * Returns true when all four fingers are extended (palm facing camera).
 * We check that each fingertip's Y is above (lower Y = higher on screen)
 * its MCP knuckle by at least OPEN_PALM_THRESHOLD.
 * @param {Object[]} landmarks
 */
export function isOpenPalm(landmarks) {
  if (!landmarks) return false;
  const extendedCount = FINGER_PAIRS.filter(([tipIdx, mcpIdx]) => {
    // In normalised coords, Y=0 is at the top of the frame.
    // Fingertip above MCP → tip.y < mcp.y
    return (landmarks[mcpIdx].y - landmarks[tipIdx].y) > CONFIG.OPEN_PALM_THRESHOLD;
  }).length;
  return extendedCount >= 3; // 3+ fingers extended = open enough
}

/**
 * Returns the midpoint between index tip and thumb tip (the "pinch point").
 * Used as the 2D input coordinate for voxel placement.
 * @param {Object[]} landmarks
 * @returns {{ x: number, y: number, z: number }}
 */
export function getPinchPoint(landmarks) {
  const tip   = landmarks[LM.INDEX_TIP];
  const thumb = landmarks[LM.THUMB_TIP];
  return {
    x: (tip.x + thumb.x) / 2,
    y: (tip.y + thumb.y) / 2,
    z: (tip.z + thumb.z) / 2,
  };
}

/**
 * Maps a normalised MediaPipe point { x, y, z } to a Three.js world position.
 * See the module comment at the top for the full explanation.
 *
 * @param {{ x:number, y:number, z:number }} point   normalised landmark point
 * @returns {{ x:number, y:number, z:number }}        Three.js world coordinates
 */
export function toSceneCoords(point) {
  const Z_SCALE = 2.0; // amplify MediaPipe's subtle Z variation

  const rawX = (0.5 - point.x) * CONFIG.SPREAD_SCALE;
  const rawY = (0.5 - point.y) * CONFIG.SPREAD_SCALE;
  const rawZ  = CONFIG.VOXEL_DEPTH + point.z * Z_SCALE;

  return {
    x: snap(rawX, CONFIG.GRID_SNAP),
    y: snap(rawY, CONFIG.GRID_SNAP),
    z: snap(rawZ, CONFIG.GRID_SNAP),
  };
}

/**
 * Returns the wrist landmark { x, y } for a given hand.
 * Used to track hand displacement for rotation gestures.
 * @param {Object[]} landmarks
 */
export function getWrist(landmarks) {
  return landmarks ? { x: landmarks[LM.WRIST].x, y: landmarks[LM.WRIST].y } : null;
}

/**
 * Classify which hand is dominant (right) vs secondary (left).
 * MediaPipe provides `handedness` labels, but note:
 *   - On a front-facing (selfie) camera the label is mirrored vs physical
 *     hand, so "Right" from MediaPipe = the user's LEFT hand in the mirror.
 *   - We expose a config-level flip so users can swap if needed.
 *
 * Returns { dominant, secondary } each being a landmarks array or null.
 *
 * @param {Object[]} multiHandLandmarks  results.multiHandLandmarks
 * @param {Object[]} multiHandedness     results.multiHandedness
 */
export function classifyHands(multiHandLandmarks, multiHandedness) {
  let dominant = null;
  let secondary = null;

  if (!multiHandLandmarks || multiHandLandmarks.length === 0) {
    return { dominant, secondary };
  }

  multiHandLandmarks.forEach((landmarks, i) => {
    const label = multiHandedness[i]?.label; // "Left" or "Right"
    // MediaPipe labels are relative to the MIRROR image on selfie cam.
    // "Left" in MediaPipe = user's RIGHT physical hand → dominant (drawing).
    if (label === 'Left') {
      dominant = landmarks;
    } else {
      secondary = landmarks;
    }
  });

  return { dominant, secondary };
}
