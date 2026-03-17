/**
 * handTracker.js — MediaPipe Hands wrapper
 *
 * Responsibilities:
 *  1. Request camera access via getUserMedia
 *  2. Initialise the MediaPipe Hands solution (loaded via CDN globally)
 *  3. Feed video frames continually via requestAnimationFrame
 *  4. Expose the latest detection results for other modules to consume
 *
 * We use a simple shared-state pattern (module-level variable) rather than
 * event emitters to keep the code flat and easy to read.
 *
 * ── Note on latestResults export ────────────────────────────────────────────
 * ES module live-binding only works when you `export let` and then reassign
 * *inside the same module*. Other modules that import it get the live value.
 * We also expose a `getLatestResults()` getter as a safer alternative.
 */

// ── Shared state read by other modules every frame ──────────────────────────
export let latestResults = null;

// Internal setter — updates the module-level export binding
function setLatestResults(r) { latestResults = r; }

// ── Internal refs ────────────────────────────────────────────────────────────
let _hands   = null;
let _video   = null;
let _running = false;

/**
 * Initialise MediaPipe Hands and start the camera.
 * @param {HTMLVideoElement} videoEl  - The hidden <video> element
 * @param {Function}         onReady - Called once the camera stream is live
 */
export async function initHandTracker(videoEl, onReady) {
  _video = videoEl;

  // ── 1. Configure MediaPipe Hands ─────────────────────────────────────────
  // `Hands` is injected into window by the MediaPipe CDN script.
  _hands = new window.Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`,
  });

  _hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,      // 0=lite, 1=full — full gives better Z estimates
    minDetectionConfidence: 0.75,
    minTrackingConfidence: 0.6,
  });

  // ── 2. Result callback ────────────────────────────────────────────────────
  _hands.onResults((results) => {
    latestResults = results;  // live ES module binding update
  });

  // ── 3. Camera stream ──────────────────────────────────────────────────────
  // Try front camera (selfie / desktop webcam), fall back to any.
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'user' },
        width:  { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });
  } catch (_e) {
    // Fall back to any available camera
    stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }

  _video.srcObject = stream;
  await new Promise((resolve) => { _video.onloadedmetadata = resolve; });
  await _video.play();

  _running = true;
  onReady();
  _loop();
}

/**
 * Continuous frame-feeding loop.
 * MediaPipe is async — we send the current video frame and MediaPipe will
 * call our onResults callback when it finishes processing (usually <16 ms).
 */
async function _loop() {
  if (!_running) return;
  if (_video.readyState >= 2) {
    // readyState >= 2 = HAVE_CURRENT_DATA — safe to read the frame
    await _hands.send({ image: _video });
  }
  requestAnimationFrame(_loop);
}

/** Stop tracking and release camera resources. */
export function stopHandTracker() {
  _running = false;
  if (_video?.srcObject) {
    _video.srcObject.getTracks().forEach((t) => t.stop());
  }
}
