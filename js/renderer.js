/**
 * renderer.js — Three.js 3D scene, voxel grid, and scene controller
 *
 * Architecture:
 *  - VoxelGrid  : manages the voxel mesh collection; deduplicates via a Map
 *  - SceneController : exposes rotation/orbit controls for the left hand
 *  - initRenderer : one-time Three.js setup (scene, camera, lights, renderer)
 *
 * Three.js is loaded via CDN and available as window.THREE.
 */

import { CONFIG } from './config.js';

// ── Module-level Three.js objects ────────────────────────────────────────────
let _scene, _camera, _renderer, _voxelGroup, _lights;

// ── VoxelGrid ─────────────────────────────────────────────────────────────────

/**
 * VoxelGrid manages all placed voxel meshes.
 * Uses a string key `"x,y,z"` to prevent duplicate voxels at the same position.
 */
export class VoxelGrid {
  constructor() {
    /** @type {Map<string, THREE.Mesh>} */
    this._map = new Map();
    this._colorIndex = 0;
  }

  /**
   * Add a voxel at the given scene coordinates.
   * No-op if a voxel already exists there (avoids z-fighting and waste).
   *
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number|null} colorOverride  hex colour, or null to use palette cycling
   */
  addVoxel(x, y, z, colorOverride = null) {
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    if (this._map.has(key)) return; // already exists → skip

    const color = colorOverride ?? CONFIG.VOXEL_PALETTE[this._colorIndex % CONFIG.VOXEL_PALETTE.length];
    this._colorIndex++;

    const geometry = new THREE.BoxGeometry(
      CONFIG.VOXEL_SIZE * 0.92,   // slight gap between adjacent voxels
      CONFIG.VOXEL_SIZE * 0.92,
      CONFIG.VOXEL_SIZE * 0.92,
    );

    // Standard material with emissive glow so the voxel looks lit/holographic
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.6,
      transparent: true,
      opacity: 0.88,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;

    // Wireframe outline for the voxel grid aesthetic
    const edgesGeo = new THREE.EdgesGeometry(geometry);
    const edgesMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
    });
    const wireframe = new THREE.LineSegments(edgesGeo, edgesMat);
    mesh.add(wireframe);

    _voxelGroup.add(mesh);
    this._map.set(key, mesh);
  }

  /**
   * Remove all voxels from the scene.
   */
  clearAll() {
    this._map.forEach((mesh) => {
      // Dispose geometry + material to free GPU memory
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
      _voxelGroup.remove(mesh);
    });
    this._map.clear();
    this._colorIndex = 0;
  }

  /** Total voxel count */
  get count() { return this._map.size; }

  /** Cycle to next colour in the palette */
  nextColor() {
    this._colorIndex++;
  }

  /** Current active colour hex */
  get currentColor() {
    return CONFIG.VOXEL_PALETTE[this._colorIndex % CONFIG.VOXEL_PALETTE.length];
  }
}

// ── SceneController ───────────────────────────────────────────────────────────

/**
 * SceneController handles rotation of the voxel group via the secondary hand.
 */
export class SceneController {
  /**
   * Rotate the voxel group by a delta from the left hand wrist movement.
   *
   * @param {number} dx  normalised hand X displacement (this frame vs last frame)
   * @param {number} dy  normalised hand Y displacement
   */
  rotateBy(dx, dy) {
    // dx → Y-axis rotation (horizontal hand movement turns the group left/right)
    // dy → X-axis rotation (vertical hand movement tilts up/down)
    _voxelGroup.rotation.y += dx * CONFIG.ROTATION_SENSITIVITY;
    _voxelGroup.rotation.x += dy * CONFIG.ROTATION_SENSITIVITY;
  }

  /**
   * Reset the voxel group rotation to face the camera.
   */
  resetRotation() {
    _voxelGroup.rotation.set(0, 0, 0);
  }

  /**
   * Call every frame to render the scene.
   */
  render() {
    if (_renderer && _scene && _camera) {
      _renderer.render(_scene, _camera);
    }
  }
}

// ── initRenderer ──────────────────────────────────────────────────────────────

/**
 * One-time Three.js setup.
 *
 * @param {HTMLCanvasElement} canvas  The Three.js output canvas
 * @returns {{ voxelGrid: VoxelGrid, sceneController: SceneController }}
 */
export function initRenderer(canvas) {
  // ── Renderer ────────────────────────────────────────────────────────────────
  _renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,           // transparent background (shows skeleton behind)
    antialias: true,
    powerPreference: 'high-performance',
  });
  _renderer.setSize(window.innerWidth, window.innerHeight);
  _renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  _renderer.shadowMap.enabled = true;
  _renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  _renderer.setClearColor(0x000000, 0); // fully transparent

  // ── Scene ────────────────────────────────────────────────────────────────────
  _scene = new THREE.Scene();

  // ── Camera ───────────────────────────────────────────────────────────────────
  _camera = new THREE.PerspectiveCamera(
    60,                                           // FOV
    window.innerWidth / window.innerHeight,       // aspect
    0.01,                                         // near
    100,                                          // far
  );
  _camera.position.set(0, 0, 0); // camera at origin, looking down -Z

  // ── Lights ───────────────────────────────────────────────────────────────────
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
  _scene.add(ambientLight);

  // Main neon-coloured point light
  const pointLight = new THREE.PointLight(0x00ffff, 2, 20);
  pointLight.position.set(2, 3, -1);
  pointLight.castShadow = true;
  _scene.add(pointLight);

  // Secondary fill light (magenta, opposite side)
  const fillLight = new THREE.PointLight(0xff00ff, 1.5, 20);
  fillLight.position.set(-2, -1, -2);
  _scene.add(fillLight);

  // ── Voxel group (all voxels are children of this group for easy rotation) ───
  _voxelGroup = new THREE.Group();
  _scene.add(_voxelGroup);

  // ── Subtle grid helper for spatial orientation ───────────────────────────────
  const gridHelper = new THREE.GridHelper(6, 20, 0x003333, 0x001111);
  gridHelper.position.z = CONFIG.VOXEL_DEPTH;
  gridHelper.rotation.x = Math.PI / 2; // face the camera
  gridHelper.material.opacity = 0.25;
  gridHelper.material.transparent = true;
  // Don't add to voxelGroup so it doesn't rotate with voxels
  _scene.add(gridHelper);

  // ── Handle resize ─────────────────────────────────────────────────────────────
  window.addEventListener('resize', () => {
    _camera.aspect = window.innerWidth / window.innerHeight;
    _camera.updateProjectionMatrix();
    _renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return {
    voxelGrid: new VoxelGrid(),
    sceneController: new SceneController(),
  };
}
