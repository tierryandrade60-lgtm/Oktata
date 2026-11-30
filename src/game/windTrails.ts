import * as THREE from 'three';
import { getPixelBeamScrollTexture } from './robloxVfxCore';

const TRAIL_COUNT = 12;
const SEGMENTS_PER_TRAIL = 18;
const VERTS_PER_TRAIL = (SEGMENTS_PER_TRAIL + 1) * 2;
const TOTAL_VERTS = TRAIL_COUNT * VERTS_PER_TRAIL;

const MAX_VISIBLE_RADIUS = 16.5;
const SPAWN_MIN_RADIUS = 2.8;
const SPAWN_MAX_RADIUS = 13.5;

interface TrailSlot {
  active: boolean;
  age: number;
  duration: number;
  cooldown: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  dirAngle: number;
  length: number;
  width: number;
  curveAmp1: number;
  curveAmp2: number;
  curveFreq1: number;
  curveFreq2: number;
  vertAmp: number;
  phase: number;
  maxAlpha: number;
}

/**
 * Stylized Pixel/Roblox atmospheric wind current ribbons rendered in a single Mesh draw call.
 * Generates tapered, smoothly curving translucent air-stream ribbons locally around the player.
 */
export class WindTrailSystem {
  public readonly lines: THREE.Mesh;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly positions: Float32Array;
  private readonly alphas: Float32Array;
  private readonly slots: TrailSlot[] = [];

  // Pre-allocated scratch helpers (zero GC in loop)
  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMatrix = new THREE.Matrix4();
  private readonly _sphere = new THREE.Sphere();
  private readonly _camFwd = new THREE.Vector3();
  private readonly _pt = new THREE.Vector3();
  private readonly _next = new THREE.Vector3();
  private readonly _tan = new THREE.Vector3();
  private readonly _side = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.positions = new Float32Array(TOTAL_VERTS * 3);
    this.alphas = new Float32Array(TOTAL_VERTS);
    const uvs = new Float32Array(TOTAL_VERTS * 2);
    const indices: number[] = [];

    for (let i = 0; i < TRAIL_COUNT; i++) {
      this.slots.push({
        active: false,
        age: 0,
        duration: 3.0,
        cooldown: 0.15 + i * 0.24,
        anchorX: 0,
        anchorY: 1,
        anchorZ: 0,
        dirAngle: 0,
        length: 4.5,
        width: 0.08,
        curveAmp1: 0.45,
        curveAmp2: 0.2,
        curveFreq1: 1.0,
        curveFreq2: 2.0,
        vertAmp: 0.22,
        phase: 0,
        maxAlpha: 0.24,
      });

      const vBase = i * VERTS_PER_TRAIL;
      for (let s = 0; s <= SEGMENTS_PER_TRAIL; s++) {
        const u = s / SEGMENTS_PER_TRAIL;
        const uvIdx = (vBase + s * 2) * 2;
        uvs[uvIdx] = u;
        uvs[uvIdx + 1] = 0;
        uvs[uvIdx + 2] = u;
        uvs[uvIdx + 3] = 1;
      }
      for (let s = 0; s < SEGMENTS_PER_TRAIL; s++) {
        const a = vBase + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setAttribute('aAlpha', this.alphaAttr);
    this.geometry.setIndex(indices);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tMap: { value: getPixelBeamScrollTexture() },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        varying vec2 vUv;

        void main() {
          vAlpha = aAlpha;
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap;
        varying float vAlpha;
        varying vec2 vUv;

        void main() {
          if (vAlpha <= 0.003) discard;
          vec4 tex = texture2D(tMap, vec2(vUv.x * 1.4, vUv.y));
          float a = vAlpha * tex.a;
          if (a <= 0.003) discard;
          gl_FragColor = vec4(0.90, 0.96, 1.0, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });

    this.lines = new THREE.Mesh(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 3;
  }

  private sampleTrailPoint(
    slot: TrailSlot,
    s: number,
    out: THREE.Vector3,
  ): void {
    const cosD = Math.cos(slot.dirAngle);
    const sinD = Math.sin(slot.dirAngle);
    const perpX = -sinD;
    const perpZ = cosD;

    const along = (s - 0.5) * slot.length;
    const lateral =
      Math.sin(s * Math.PI * slot.curveFreq1 + slot.phase) * slot.curveAmp1 +
      Math.cos(s * Math.PI * slot.curveFreq2 - slot.phase * 0.7) * slot.curveAmp2;
    const vertical =
      Math.sin(s * Math.PI * 1.4 + slot.phase * 1.3) * slot.vertAmp +
      Math.cos(s * Math.PI * 0.8 + slot.phase) * (slot.vertAmp * 0.45);

    out.set(
      slot.anchorX + cosD * along + perpX * lateral,
      slot.anchorY + vertical,
      slot.anchorZ + sinD * along + perpZ * lateral,
    );
  }

  private spawnTrail(
    slot: TrailSlot,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
  ): void {
    camera.getWorldDirection(this._camFwd);
    const camYaw = Math.atan2(this._camFwd.z, this._camFwd.x);
    const spreadAngle = camYaw + (Math.random() - 0.5) * Math.PI * 1.15;
    const dist =
      SPAWN_MIN_RADIUS + Math.random() * (SPAWN_MAX_RADIUS - SPAWN_MIN_RADIUS);

    const x = playerPos.x + Math.cos(spreadAngle) * dist;
    const z = playerPos.z + Math.sin(spreadAngle) * dist;
    const y = Math.max(0.45, playerPos.y + 0.55 + Math.random() * 2.9);

    const dx = x - playerPos.x;
    const dz = z - playerPos.z;
    if (dx * dx + dz * dz > MAX_VISIBLE_RADIUS * MAX_VISIBLE_RADIUS) return;

    this._sphere.center.set(x, y, z);
    this._sphere.radius = 2.8;
    if (!this._frustum.intersectsSphere(this._sphere)) return;

    slot.active = true;
    slot.age = 0;
    slot.duration = 2.2 + Math.random() * 1.9;
    slot.anchorX = x;
    slot.anchorY = y;
    slot.anchorZ = z;
    slot.dirAngle = Math.random() * Math.PI * 2;
    slot.length = 3.2 + Math.random() * 3.4;
    slot.width = 0.055 + Math.random() * 0.045;
    slot.curveAmp1 = 0.35 + Math.random() * 0.65;
    slot.curveAmp2 = (Math.random() - 0.5) * 0.45;
    slot.curveFreq1 = 0.8 + Math.random() * 1.1;
    slot.curveFreq2 = 1.4 + Math.random() * 1.3;
    slot.vertAmp = 0.16 + Math.random() * 0.32;
    slot.phase = Math.random() * Math.PI * 2;
    slot.maxAlpha = 0.19 + Math.random() * 0.12;
  }

  private clearSlotVertices(slotIndex: number): void {
    const alphaOffset = slotIndex * VERTS_PER_TRAIL;
    for (let v = 0; v < VERTS_PER_TRAIL; v++) {
      this.alphas[alphaOffset + v] = 0;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
  ): void {
    camera.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

    const maxRadSq = MAX_VISIBLE_RADIUS * MAX_VISIBLE_RADIUS;

    for (let i = 0; i < TRAIL_COUNT; i++) {
      const slot = this.slots[i];

      if (!slot.active) {
        slot.cooldown -= dt;
        if (slot.cooldown <= 0) {
          slot.cooldown = 0.25 + Math.random() * 0.55;
          this.spawnTrail(slot, playerPos, camera);
        }
        if (!slot.active) {
          this.clearSlotVertices(i);
          continue;
        }
      }

      slot.age += dt;
      const life = slot.age / slot.duration;
      if (life >= 1) {
        slot.active = false;
        slot.cooldown = 0.2 + Math.random() * 0.65;
        this.clearSlotVertices(i);
        continue;
      }

      const dx = slot.anchorX - playerPos.x;
      const dz = slot.anchorZ - playerPos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxRadSq) {
        slot.active = false;
        slot.cooldown = 0.15;
        this.clearSlotVertices(i);
        continue;
      }

      this._sphere.center.set(slot.anchorX, slot.anchorY, slot.anchorZ);
      this._sphere.radius = slot.length * 0.65;
      if (!this._frustum.intersectsSphere(this._sphere)) {
        this.clearSlotVertices(i);
        continue;
      }

      const dist = Math.sqrt(distSq);
      const distFade =
        1.0 -
        THREE.MathUtils.smoothstep(dist, MAX_VISIBLE_RADIUS * 0.68, MAX_VISIBLE_RADIUS);
      const lifeFade = Math.sin(life * Math.PI);
      const baseAlpha = slot.maxAlpha * lifeFade * distFade;

      const headS = -0.15 + life * 1.3;
      const span = 0.62;
      const tailS = headS - span;

      const vOffset = i * VERTS_PER_TRAIL;
      for (let seg = 0; seg <= SEGMENTS_PER_TRAIL; seg++) {
        const t = seg / SEGMENTS_PER_TRAIL;
        const s = tailS + t * span;
        this.sampleTrailPoint(slot, s, this._pt);
        this.sampleTrailPoint(slot, s + 0.03, this._next);
        this._tan.subVectors(this._next, this._pt).normalize();
        this._side.crossVectors(this._tan, this._up);
        if (this._side.lengthSq() < 1e-5) this._side.set(1, 0, 0);
        else this._side.normalize();

        const env = Math.sin(t * Math.PI);
        const halfW = slot.width * 0.5 * env;
        const pIdx = (vOffset + seg * 2) * 3;
        this.positions[pIdx] = this._pt.x + this._side.x * halfW;
        this.positions[pIdx + 1] = this._pt.y + this._side.y * halfW;
        this.positions[pIdx + 2] = this._pt.z + this._side.z * halfW;
        this.positions[pIdx + 3] = this._pt.x - this._side.x * halfW;
        this.positions[pIdx + 4] = this._pt.y - this._side.y * halfW;
        this.positions[pIdx + 5] = this._pt.z - this._side.z * halfW;

        const a = baseAlpha * env;
        const aIdx = vOffset + seg * 2;
        this.alphas[aIdx] = a;
        this.alphas[aIdx + 1] = a;
      }
    }

    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
