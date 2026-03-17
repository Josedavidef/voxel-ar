/**
 * app.js — Main orchestrator for the WebAR Voxel Drawing App
 *
 * This module wires together all other modules and runs the main loop.
 */

import { CONFIG }                from './config.js';
import * as HT                   from './handTracker.js';
import { drawHands, resizeSkeleton } from './hologram.js';
import { initRenderer }          from './renderer.js';
import {
  isPinching,
  isOpenPalm,
  getPinchPoint,
  toSceneCoords,
  getWrist,
  classifyHands,
} from './gestures.js';

// initHandTracker is accessed through the namespace import to avoid
// stale-binding issues with the live `latestResults` export.
const { initHandTracker } = HT;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const videoEl          = document.getElementById('video-feed');
const skeletonCanvas   = document.getElementById('skeleton-canvas');
const threeCanvas      = document.getElementById('three-canvas');
const gestureLabel     = document.getElementById('gesture-label');
const voxelCountLabel  = document.getElementById('voxel-count');
const colorSwatch      = document.getElementById('color-swatch');
const loadingOverlay   = document.getElementById('loading-overlay');
const loadingSub       = document.getElementById('loading-sub');
const clearFlash       = document.getElementById('clear-flash');

// ── App state ─────────────────────────────────────────────────────────────────
let voxelGrid       = null;
let sceneController = null;

/** Previous wrist position of the secondary (right / MediaPipe "Left") hand */
let prevSecondaryWrist = null;

/** Counter for how many frames both palms have been held open (clear gesture) */
let clearHoldFrames = 0;

/** Whether the clear gesture was already triggered this hold */
let clearTriggered = false;

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  // Resize skeleton canvas to fill window
  resizeSkeleton(skeletonCanvas);
  window.addEventListener('resize', () => resizeSkeleton(skeletonCanvas));

  // Set up Three.js scene
  const { voxelGrid: vg, sceneController: sc } = initRenderer(threeCanvas);
  voxelGrid       = vg;
  sceneController = sc;

  // Update colour swatch to initial palette colour
  updateSwatch();

  // Request camera and start MediaPipe
  loadingSub.textContent = 'REQUESTING CAMERA ACCESS…';
  try {
    await initHandTracker(videoEl, onTrackerReady);
  } catch (err) {
    loadingSub.textContent = `ERROR: ${err.message}`;
    loadingSub.style.color = '#ff4466';
  }
}

function onTrackerReady() {
  // Fade out loading overlay
  loadingOverlay.classList.add('hidden');
  // Start main loop
  requestAnimationFrame(tick);
}

// ── Main loop ─────────────────────────────────────────────────────────────────

/**
 * tick() runs every animation frame (~60 fps on most devices).
 *
 * Order of operations:
 *  1. Read latest MediaPipe results (set by handTracker.js asynchronously)
 *  2. Classify hands into dominant (right, draws) and secondary (left, orbits)
 *  3. Draw holographic skeleton overlay
 *  4. Process gestures
 *  5. Render Three.js scene
 */
function tick() {
  requestAnimationFrame(tick);

  // Pull the latest results from the live-binding export on the HT namespace.
  // We MUST read through the namespace object (HT.latestResults) so we always
  // get the current value set by the MediaPipe callback in handTracker.js.
  const results = HT.latestResults;

  // Classify hands
  const { dominant, secondary } = results
    ? classifyHands(results.multiHandLandmarks, results.multiHandedness)
    : { dominant: null, secondary: null };

  const pinching     = isPinching(dominant);
  const domOpen      = isOpenPalm(dominant);
  const secOpen      = isOpenPalm(secondary);
  const bothOpen     = domOpen && secOpen && dominant !== null && secondary !== null;

  // ── 1. Draw skeleton overlay ───────────────────────────────────────────────
  drawHands(skeletonCanvas, results, pinching, bothOpen);

  // ── 2. Clear gesture (both palms open, held) ───────────────────────────────
  if (bothOpen) {
    clearHoldFrames++;
    if (clearHoldFrames >= CONFIG.CLEAR_HOLD_FRAMES && !clearTriggered) {
      triggerClear();
      clearTriggered = true;
    }
    // Show progress in HUD
    const pct = Math.min(100, Math.round((clearHoldFrames / CONFIG.CLEAR_HOLD_FRAMES) * 100));
    setLabel(`CLEAR ${pct}%`, 'warn');
  } else {
    clearHoldFrames = 0;
    clearTriggered  = false;
  }

  // ── 3. Dominant hand: pinch-to-draw voxels ────────────────────────────────
  if (!bothOpen) {
    if (dominant && pinching) {
      const pinchPt  = getPinchPoint(dominant);
      const scenePos = toSceneCoords(pinchPt);
      voxelGrid.addVoxel(scenePos.x, scenePos.y, scenePos.z);
      updateSwatch();
      updateCount();
      setLabel('● DRAW', 'draw');
    } else if (dominant && !secondary) {
      setLabel('READY — PINCH TO DRAW', '');
    }

    // ── 4. Secondary hand: open-palm drag → rotate voxel group ───────────────
    if (secondary && !secOpen) {
      // Hand is NOT open — reset tracking so we don't get jump when opened again
      prevSecondaryWrist = null;
      if (!pinching) setLabel('OPEN LEFT HAND TO ROTATE', '');
    }

    if (secondary && secOpen) {
      const wrist = getWrist(secondary);
      if (prevSecondaryWrist) {
        const dx = wrist.x - prevSecondaryWrist.x;
        const dy = wrist.y - prevSecondaryWrist.y;
        // Only rotate if there's meaningful movement (avoids jitter)
        if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
          sceneController.rotateBy(dx, dy);
          setLabel('↻ ROTATING', '');
        }
      }
      prevSecondaryWrist = wrist;
    } else {
      prevSecondaryWrist = null;
    }

    // ── HUD when no hands visible ─────────────────────────────────────────────
    if (!dominant && !secondary) {
      setLabel('SHOW HANDS TO START', '');
    }
  }

  // ── 5. Render Three.js ─────────────────────────────────────────────────────
  sceneController.render();
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function triggerClear() {
  voxelGrid.clearAll();
  updateCount();
  updateSwatch();

  // Red flash overlay
  clearFlash.classList.add('active');
  setTimeout(() => clearFlash.classList.remove('active'), 200);

  setLabel('✕ CLEARED', 'warn');
  setTimeout(() => setLabel('READY — PINCH TO DRAW', ''), 1500);
}

/**
 * Update the gesture label text and colour class.
 * @param {string} text
 * @param {string} cls   '' | 'warn' | 'ok' | 'draw'
 */
function setLabel(text, cls) {
  gestureLabel.textContent = text;
  gestureLabel.className = cls;
}

function updateCount() {
  voxelCountLabel.textContent = `VOXELS: ${voxelGrid.count}`;
}

function updateSwatch() {
  const hex = '#' + voxelGrid.currentColor.toString(16).padStart(6, '0');
  colorSwatch.style.background = hex;
  colorSwatch.style.boxShadow  = `0 0 10px ${hex}`;
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
init();
