/**
 * hologram.js — Neon hand skeleton renderer (2D Canvas overlay)
 *
 * Draws glowing cyan/magenta landmark points and connecting lines
 * on top of the black background every animation frame.
 *
 * MediaPipe Hands connection pairs (21 landmarks, 0-indexed):
 * We manually define the bone connections so this module has no extra deps.
 */

import { CONFIG } from './config.js';

// ── Skeleton connection pairs (landmark index pairs) ──────────────────────────
const CONNECTIONS = [
  // Palm
  [0, 1], [1, 2], [2, 3], [3, 4],        // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],        // Index
  [0, 9], [9, 10], [10, 11], [11, 12],   // Middle
  [0, 13], [13, 14], [14, 15], [15, 16], // Ring
  [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
  [5, 9], [9, 13], [13, 17],             // Knuckle ridge
];

// Fingertip indices — drawn in a different colour
const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

/**
 * Clear the skeleton canvas and redraw all detected hands.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Object}            results  - Raw MediaPipe Hands results object
 * @param {boolean}           isPinching  - If dominant hand is pinching (for visual feedback) 
 * @param {boolean}           isBothOpen  - If both hands open (clear state)
 */
export function drawHands(canvas, results, isPinching = false, isBothOpen = false) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // Clear the entire overlay canvas each frame
  ctx.clearRect(0, 0, W, H);

  if (!results?.multiHandLandmarks?.length) return;

  results.multiHandLandmarks.forEach((landmarks, handIdx) => {
    const handedness = results.multiHandedness?.[handIdx]?.label;
    const isDominant = handedness === 'Left'; // mirror: MediaPipe "Left" = user's right hand

    // ── Choose colours based on hand role and state ─────────────────────────
    let lineColor = CONFIG.COLOR_LINE;
    let glowColor = CONFIG.COLOR_LINE;

    if (isDominant && isPinching) {
      lineColor = '#ff00ff';
      glowColor = '#ff00ff';
    } else if (isBothOpen) {
      lineColor = '#ff4466';
      glowColor = '#ff4466';
    }

    // ── Draw connection lines ────────────────────────────────────────────────
    ctx.save();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = lineColor;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = CONFIG.GLOW_BLUR;

    for (const [a, b] of CONNECTIONS) {
      const lmA = landmarks[a];
      const lmB = landmarks[b];
      ctx.beginPath();
      // MediaPipe x is mirrored for front camera; flip back to match natural view
      ctx.moveTo((1 - lmA.x) * W, lmA.y * H);
      ctx.lineTo((1 - lmB.x) * W, lmB.y * H);
      ctx.stroke();
    }

    // ── Draw landmark dots ───────────────────────────────────────────────────
    landmarks.forEach((lm, idx) => {
      const cx = (1 - lm.x) * W;
      const cy = lm.y * H;
      const isTip = FINGERTIPS.has(idx);
      const radius = isTip ? 6 : 3.5;
      const dotColor = isTip ? CONFIG.COLOR_TIP : CONFIG.COLOR_DOT;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.shadowColor = dotColor;
      ctx.shadowBlur = CONFIG.GLOW_BLUR * (isTip ? 1.5 : 0.8);
      ctx.fill();
    });

    ctx.restore();
  });

  // ── Pinch indicator: bright ring around the pinch midpoint ───────────────
  if (isPinching && results.multiHandLandmarks.length > 0) {
    const lms = results.multiHandLandmarks.find((_, i) =>
      results.multiHandedness?.[i]?.label === 'Left'
    );
    if (lms) {
      const tip   = lms[8]; // INDEX_TIP
      const thumb = lms[4]; // THUMB_TIP
      const mx = ((1 - tip.x) + (1 - thumb.x)) / 2 * W;
      const my = (tip.y + thumb.y) / 2 * H;

      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, 14, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff00ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#ff00ff';
      ctx.shadowBlur = 24;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Resize the skeleton canvas to match the window.
 * Should be called on window resize and once at startup.
 * @param {HTMLCanvasElement} canvas
 */
export function resizeSkeleton(canvas) {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
}
