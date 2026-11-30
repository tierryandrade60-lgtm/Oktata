import * as THREE from 'three';
import { PhoenixSkinVariant } from './characterConfig';
import { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

export const PHOENIX_WAVE_RADIUS = 2.65;
export const PAIN_INFLICTION_EXPLOSION_RADIUS = 5.2;

export interface PhoenixPalette {
  coreHex: number;
  midHex: number;
  outerHex: number;
  innerRgba: string;
  midRgba: string;
  outerRgba: string;
  wingCoreHex: number;
  wingOuterHex: number;
}

export function getPhoenixPalette(variant: PhoenixSkinVariant = 'phoenix'): PhoenixPalette {
  if (variant === 'dark-phoenix') {
    return {
      coreHex: 0xffd284,
      midHex: 0xff4500,
      outerHex: 0xb00e00,
      innerRgba: 'rgba(255, 224, 162, 0.98)',
      midRgba: 'rgba(255, 68, 8, 0.88)',
      outerRgba: 'rgba(182, 14, 2, 0.36)',
      wingCoreHex: 0xff7b1c,
      wingOuterHex: 0xbf1204,
    };
  }
  if (variant === 'white-phoenix') {
    return {
      coreHex: 0xffffff,
      midHex: 0xe6f2ff,
      outerHex: 0xbddcff,
      innerRgba: 'rgba(255, 255, 255, 0.99)',
      midRgba: 'rgba(232, 244, 255, 0.88)',
      outerRgba: 'rgba(185, 222, 255, 0.36)',
      wingCoreHex: 0xffffff,
      wingOuterHex: 0xd8ecff,
    };
  }
  return {
    coreHex: 0xfff4ad,
    midHex: 0xff9a1a,
    outerHex: 0xff3d00,
    innerRgba: 'rgba(255, 249, 204, 0.98)',
    midRgba: 'rgba(255, 162, 24, 0.88)',
    outerRgba: 'rgba(246, 66, 10, 0.34)',
    wingCoreHex: 0xffd23d,
    wingOuterHex: 0xff5a12,
  };
}

const fireOrbTexCache = new Map<string, THREE.CanvasTexture>();
const flameWispTexCache = new Map<string, THREE.CanvasTexture>();
const flameRingTexCache = new Map<string, THREE.CanvasTexture>();
let cachedIridescentWaveTex: THREE.CanvasTexture | null = null;

function makePixelTextureFromDraw(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createFireOrbTexture(palette: PhoenixPalette): THREE.CanvasTexture {
  const key = `${palette.innerRgba}|${palette.midRgba}|${palette.outerRgba}`;
  const cached = fireOrbTexCache.get(key);
  if (cached) return cached;

  const tex = makePixelTextureFromDraw(48, (ctx, size) => {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
    grad.addColorStop(0.0, palette.innerRgba);
    grad.addColorStop(0.35, palette.midRgba);
    grad.addColorStop(0.72, palette.outerRgba);
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  });
  fireOrbTexCache.set(key, tex);
  return tex;
}

function createFlameWispTexture(palette: PhoenixPalette): THREE.CanvasTexture {
  const key = `${palette.innerRgba}|${palette.midRgba}|${palette.outerRgba}`;
  const cached = flameWispTexCache.get(key);
  if (cached) return cached;

  const tex = makePixelTextureFromDraw(48, (ctx, size) => {
    const half = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(half, half * 1.08);
    ctx.scale(0.84, 1.15);
    const grad = ctx.createRadialGradient(0, 2, 1, 0, -2, half * 0.78);
    grad.addColorStop(0.0, palette.innerRgba);
    grad.addColorStop(0.38, palette.midRgba);
    grad.addColorStop(0.75, palette.outerRgba);
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  flameWispTexCache.set(key, tex);
  return tex;
}

function createFlameRingTexture(palette: PhoenixPalette): THREE.CanvasTexture {
  const key = `${palette.innerRgba}|${palette.midRgba}|${palette.outerRgba}`;
  const cached = flameRingTexCache.get(key);
  if (cached) return cached;

  const tex = makePixelTextureFromDraw(48, (ctx, size) => {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, half * 0.4, half, half, half * 0.94);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.45, palette.outerRgba);
    grad.addColorStop(0.68, palette.innerRgba);
    grad.addColorStop(0.84, palette.midRgba);
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  });
  flameRingTexCache.set(key, tex);
  return tex;
}

function createIridescentWaveTexture(): THREE.CanvasTexture {
  if (cachedIridescentWaveTex) return cachedIridescentWaveTex;

  const tex = makePixelTextureFromDraw(48, (ctx, size) => {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, half * 0.48, half, half, half * 0.96);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.55, 'rgba(210, 240, 255, 0.16)');
    grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.58)');
    grad.addColorStop(0.85, 'rgba(255, 205, 245, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  });
  cachedIridescentWaveTex = tex;
  return tex;
}

/**
 * Hand flame aura for Phoenix Force & Dark Phoenix (preview + gameplay).
 */
export class HandFireAura {
  public readonly group = new THREE.Group();
  private readonly orb: THREE.Sprite;
  private readonly ring: THREE.Sprite;
  private readonly orbTex: THREE.CanvasTexture;
  private readonly ringTex: THREE.CanvasTexture;
  private readonly orbMat: THREE.SpriteMaterial;
  private readonly ringMat: THREE.SpriteMaterial;
  private time = 0;

  constructor(variant: PhoenixSkinVariant = 'phoenix', baseScale = 0.26) {
    const pal = getPhoenixPalette(variant);
    this.orbTex = createFireOrbTexture(pal);
    this.ringTex = createFlameRingTexture(pal);

    this.orbMat = new THREE.SpriteMaterial({
      map: this.orbTex,
      color: new THREE.Color('#FFFFFF').multiplyScalar(1.55),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.92,
      toneMapped: false,
    });
    this.ringMat = new THREE.SpriteMaterial({
      map: this.ringTex,
      color: new THREE.Color('#FFFFFF').multiplyScalar(1.45),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.88,
      toneMapped: false,
    });

    this.orb = new THREE.Sprite(this.orbMat);
    this.orb.scale.setScalar(baseScale * 0.95);

    this.ring = new THREE.Sprite(this.ringMat);
    this.ring.scale.setScalar(baseScale * 1.48);

    this.group.add(this.orb, this.ring);
  }

  public update(dt: number, intensity: number, baseScale = 0.26): void {
    this.time += dt;
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1.5);
    this.group.visible = clamped > 0.02;
    if (!this.group.visible) return;

    const flicker = 1 + Math.sin(this.time * 13.0) * 0.12 + Math.cos(this.time * 8.5) * 0.06;
    this.orb.scale.set(
      baseScale * 0.92 * flicker * clamped,
      baseScale * 1.15 * flicker * clamped,
      1,
    );
    this.ring.scale.setScalar(
      baseScale * 1.45 * (1 + Math.sin(this.time * 5.2) * 0.08) * clamped,
    );
    this.ringMat.rotation = this.time * 2.6;
    this.orbMat.opacity = Math.min(1, 0.8 * clamped);
    this.ringMat.opacity = Math.min(1, 0.84 * clamped);
  }

  public dispose(): void {
    this.orbMat.dispose();
    this.ringMat.dispose();
  }
}

interface WingFlameNode {
  sprite: THREE.Sprite;
  basePos: THREE.Vector3;
  baseScaleX: number;
  baseScaleY: number;
  phase: number;
  spanT: number;
  baseOpacity: number;
  isEmber: boolean;
}

/**
 * Pure Particle-Based Fiery Wings attached to character's upper back.
 * Crisp pixel fire sprites with HDR bloom.
 */
export class PhoenixWings {
  public readonly group = new THREE.Group();
  private readonly leftWing = new THREE.Group();
  private readonly rightWing = new THREE.Group();
  private readonly leftNodes: WingFlameNode[] = [];
  private readonly rightNodes: WingFlameNode[] = [];
  private readonly flameTex: THREE.CanvasTexture;
  private readonly orbTex: THREE.CanvasTexture;
  private readonly palette: PhoenixPalette;
  private time = 0;
  private blend = 0;

  constructor(variant: PhoenixSkinVariant = 'phoenix') {
    this.palette = getPhoenixPalette(variant);
    this.flameTex = createFlameWispTexture(this.palette);
    this.orbTex = createFireOrbTexture(this.palette);

    this.leftWing.position.set(-0.12, 0.24, 0.14);
    this.rightWing.position.set(0.12, 0.24, 0.14);
    this.group.add(this.leftWing, this.rightWing);

    this.buildWingParticles(-1, this.leftWing, this.leftNodes);
    this.buildWingParticles(1, this.rightWing, this.rightNodes);

    this.group.visible = false;
  }

  private buildWingParticles(
    side: -1 | 1,
    targetGroup: THREE.Group,
    outNodes: WingFlameNode[],
  ): void {
    const primaryCount = 12;
    const coreColor = new THREE.Color(this.palette.coreHex);
    const midColor = new THREE.Color(this.palette.midHex);
    const outerColor = new THREE.Color(this.palette.outerHex);
    for (let i = 0; i < primaryCount; i++) {
      const s = i / (primaryCount - 1);
      const x = side * (0.08 + s * 1.12);
      const arch = Math.sin(s * Math.PI * 0.88) * 0.44 + s * 0.28;
      const y = 0.04 + arch;
      const z = 0.06 + s * 0.34;

      const tint = new THREE.Color()
        .lerpColors(coreColor, s > 0.6 ? outerColor : midColor, s * 0.85)
        .multiplyScalar(1.42);

      const mat = new THREE.SpriteMaterial({
        map: this.flameTex,
        color: tint,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      const basePos = new THREE.Vector3(x, y, z);
      sprite.position.copy(basePos);
      targetGroup.add(sprite);

      const scale = THREE.MathUtils.lerp(0.46, 0.26, s * 0.85);
      outNodes.push({
        sprite,
        basePos,
        baseScaleX: scale * 0.95,
        baseScaleY: scale * 1.32,
        phase: i * 0.55 + (side === 1 ? 0.3 : 0),
        spanT: s,
        baseOpacity: THREE.MathUtils.lerp(0.88, 0.62, s),
        isEmber: false,
      });
    }

    const secondaryCount = 9;
    for (let i = 0; i < secondaryCount; i++) {
      const s = i / (secondaryCount - 1);
      const x = side * (0.14 + s * 0.88);
      const y = -0.08 + Math.sin(s * Math.PI * 0.75) * 0.2 - s * 0.16;
      const z = 0.08 + s * 0.26;

      const tint = new THREE.Color()
        .lerpColors(midColor, outerColor, s * 0.9)
        .multiplyScalar(1.38);

      const mat = new THREE.SpriteMaterial({
        map: this.flameTex,
        color: tint,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      const basePos = new THREE.Vector3(x, y, z);
      sprite.position.copy(basePos);
      targetGroup.add(sprite);

      const scale = THREE.MathUtils.lerp(0.4, 0.22, s);
      outNodes.push({
        sprite,
        basePos,
        baseScaleX: scale * 0.86,
        baseScaleY: scale * 1.42,
        phase: i * 0.72 + 1.4,
        spanT: s,
        baseOpacity: THREE.MathUtils.lerp(0.76, 0.5, s),
        isEmber: false,
      });
    }

    const emberCount = 10;
    for (let i = 0; i < emberCount; i++) {
      const s = 0.25 + (i / emberCount) * 0.75;
      const x = side * (0.24 + s * 0.95);
      const y = 0.05 + Math.sin(s * Math.PI * 0.82) * 0.36;
      const z = 0.14 + s * 0.32;

      const mat = new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color(i % 2 === 0 ? this.palette.coreHex : this.palette.midHex).multiplyScalar(1.55),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      const basePos = new THREE.Vector3(x, y, z);
      sprite.position.copy(basePos);
      targetGroup.add(sprite);

      outNodes.push({
        sprite,
        basePos,
        baseScaleX: 0.14 + (i % 3) * 0.035,
        baseScaleY: 0.16 + (i % 3) * 0.04,
        phase: i * 1.13 + (side === 1 ? 0.5 : 0),
        spanT: s,
        baseOpacity: 0.82,
        isEmber: true,
      });
    }
  }

  private updateWingNodes(
    nodes: WingFlameNode[],
    flying: boolean,
    moveSpeedNorm: number,
    flare = 0,
  ): void {
    const intensity = (flying ? 1.15 : 0.88 + moveSpeedNorm * 0.2) + flare * 0.42;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.isEmber) {
        const cycle = (this.time * (flying || flare > 0.1 ? 1.55 : 0.95) + n.phase) % 1;
        n.sprite.position.set(
          n.basePos.x + Math.sin(cycle * Math.PI * 2 + n.phase) * (0.07 + flare * 0.05),
          n.basePos.y + cycle * (flying ? 0.42 : 0.28 + flare * 0.24),
          n.basePos.z + cycle * (flying ? 0.32 : 0.16 + flare * 0.18),
        );
        const s = (1 - cycle * 0.65) * intensity;
        n.sprite.scale.set(n.baseScaleX * s, n.baseScaleY * s, 1);
        (n.sprite.material as THREE.SpriteMaterial).opacity =
          Math.min(1, n.baseOpacity * (1 + flare * 0.28)) * Math.sin(cycle * Math.PI) * this.blend;
      } else {
        const wave = Math.sin(this.time * (flying ? 10.5 : 6.2) - n.spanT * 3.4 + n.phase);
        const rise = Math.cos(this.time * 7.8 + n.phase) * 0.038;
        n.sprite.position.set(
          n.basePos.x * (1 + flare * 0.18),
          n.basePos.y + rise + wave * 0.045 * n.spanT + flare * 0.08 * n.spanT,
          n.basePos.z + wave * 0.035 * n.spanT,
        );
        const pulse = 0.92 + Math.sin(this.time * 13.5 + n.phase) * 0.14;
        n.sprite.scale.set(
          n.baseScaleX * pulse * intensity,
          n.baseScaleY * pulse * intensity,
          1,
        );
        (n.sprite.material as THREE.SpriteMaterial).opacity =
          Math.min(1, n.baseOpacity * (0.86 + Math.sin(this.time * 11 + n.phase) * 0.14) * (1 + flare * 0.25)) *
          this.blend;
      }
    }
  }

  public update(
    dt: number,
    visible: boolean,
    flying: boolean,
    moveSpeedNorm = 0,
    flare = 0,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;
    const f = THREE.MathUtils.clamp(flare, 0, 1);
    this.blend = THREE.MathUtils.damp(this.blend, visible || f > 0.05 ? 1 : 0, 9.5, safeDt);

    if (this.blend < 0.015) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const flapSpeed = (flying ? 7.6 : 3.1 + moveSpeedNorm * 2.0) + f * 3.8;
    const flapAmp = (flying ? 0.24 : 0.085 + moveSpeedNorm * 0.075) + f * 0.18;
    const sweepBack = (flying ? 0.32 + moveSpeedNorm * 0.14 : 0.2 + moveSpeedNorm * 0.16) - f * 0.16;
    const flap = Math.sin(this.time * flapSpeed) * flapAmp;

    this.leftWing.rotation.set(0.06, sweepBack + flap, -0.05 + flap * 0.22 - f * 0.12);
    this.rightWing.rotation.set(0.06, -(sweepBack + flap), 0.05 - flap * 0.22 + f * 0.12);

    const scale = THREE.MathUtils.lerp(0.62, (flying ? 1.08 : 0.96) + f * 0.38, this.blend);
    this.leftWing.scale.setScalar(scale);
    this.rightWing.scale.setScalar(scale);

    this.updateWingNodes(this.leftNodes, flying, moveSpeedNorm, f);
    this.updateWingNodes(this.rightNodes, flying, moveSpeedNorm, f);
  }

  public dispose(): void {
    for (const n of this.leftNodes) {
      (n.sprite.material as THREE.Material).dispose();
    }
    for (const n of this.rightNodes) {
      (n.sprite.material as THREE.Material).dispose();
    }
  }
}

interface FireballInstance {
  group: THREE.Group;
  trail: RobloxTrail;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  hitIds: Set<string>;
  emberAccum: number;
}

interface SilhouetteParticleNode {
  sprite: THREE.Sprite;
  basePos: THREE.Vector3;
  vel: THREE.Vector3;
  baseScaleX: number;
  baseScaleY: number;
  maxOpacity: number;
  phase: number;
}

interface FireExplosionEffect {
  kind: 'wave' | 'telekinetic-blast' | 'fireball-hit';
  group: THREE.Group;
  ring: THREE.Mesh;
  extraRings?: THREE.Mesh[];
  dome?: THREE.Mesh;
  silhouetteGroup?: THREE.Group;
  silhouetteNodes?: SilhouetteParticleNode[];
  core: THREE.Sprite;
  age: number;
  life: number;
  maxRadius: number;
}

export class PhoenixVfxSystem {
  public readonly group = new THREE.Group();

  private readonly variant: PhoenixSkinVariant;
  private readonly palette: PhoenixPalette;
  private readonly orbTex: THREE.CanvasTexture;
  private readonly flameTex: THREE.CanvasTexture;
  private readonly waveHaloTex: THREE.CanvasTexture;

  private readonly particlePool = new RobloxParticlePool(280, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(12, 16);

  private readonly fireballs: FireballInstance[] = [];
  private readonly explosions: FireExplosionEffect[] = [];

  private readonly ringGeo = new THREE.RingGeometry(0.78, 1.0, 32);
  private readonly thinWaveGeo = new THREE.RingGeometry(0.88, 1.0, 32);
  private readonly headWaveGeo = new THREE.RingGeometry(0.32, 0.365, 28);
  private readonly domeGeo = new THREE.SphereGeometry(1, 20, 14);
  private readonly fireballGeo = new THREE.SphereGeometry(0.16, 12, 10);

  // Pain Infliction active telekinetic waves around BOTH Phoenix's head and target's head (NO beam)
  private readonly painPlayerHeadGroup = new THREE.Group();
  private readonly painTargetHeadGroup = new THREE.Group();
  private readonly painPlayerRings: THREE.Mesh[] = [];
  private readonly painTargetRings: THREE.Mesh[] = [];
  private readonly painPlayerHalo: THREE.Sprite;
  private readonly painTargetHalo: THREE.Sprite;
  private painTime = 0;
  private painMoteAccum = 0;

  private flightEmitAccum = 0;
  private readonly _tmpDir = new THREE.Vector3();
  private readonly _tmpTo = new THREE.Vector3();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpAccel = new THREE.Vector3();
  private readonly _tmpColor = new THREE.Color();
  private readonly _tmpRot = new THREE.Euler();

  // Phoenix Special Revival VFX (60s cooldown): rising sphere + trail -> 4s giant silhouette
  private readonly revivalSphereGroup = new THREE.Group();
  private readonly revivalSphereMesh: THREE.Mesh;
  private readonly revivalSphereGlow: THREE.Sprite;
  private revivalTrailAccum = 0;
  private readonly revivalBirdGroup = new THREE.Group();
  private readonly revivalBirdNodes: SilhouetteParticleNode[] = [];
  private readonly revivalBirdCore: THREE.Sprite;
  private revivalTime = 0;
  private revivalAmbientAccum = 0;

  // Phoenix Flight Dive ground aim indicator
  private readonly diveAimGroup = new THREE.Group();
  private readonly diveAimOuterRing: THREE.Mesh;
  private readonly diveAimInnerRing: THREE.Mesh;
  private readonly diveAimCoreGlow: THREE.Sprite;
  private diveAimTime = 0;

  constructor(variant: PhoenixSkinVariant = 'phoenix') {
    this.variant = variant;
    this.palette = getPhoenixPalette(variant);
    this.orbTex = createFireOrbTexture(this.palette);
    this.flameTex = createFlameWispTexture(this.palette);
    this.waveHaloTex = createIridescentWaveTexture();

    this.ringGeo.rotateX(-Math.PI / 2);
    this.thinWaveGeo.rotateX(-Math.PI / 2);

    this.group.add(this.particlePool.mesh, this.impactPool.group);

    // Build iridescent telekinetic head wave rings for Phoenix & Target
    const ringTilts: Array<[number, number, number]> = [
      [Math.PI / 2, 0, 0],
      [Math.PI / 2 + 0.42, 0.35, 0.25],
      [Math.PI / 2 - 0.38, -0.4, -0.25],
    ];
    for (let i = 0; i < ringTilts.length; i++) {
      const [rx, ry, rz] = ringTilts[i];
      const pMat = new THREE.MeshBasicMaterial({
        color: 0xdff6ff,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const pMesh = new THREE.Mesh(this.headWaveGeo, pMat);
      pMesh.rotation.set(rx, ry, rz);
      this.painPlayerHeadGroup.add(pMesh);
      this.painPlayerRings.push(pMesh);

      const tMat = new THREE.MeshBasicMaterial({
        color: 0xf4dcff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const tMesh = new THREE.Mesh(this.headWaveGeo, tMat);
      tMesh.rotation.set(rx, ry, rz);
      this.painTargetHeadGroup.add(tMesh);
      this.painTargetRings.push(tMesh);
    }

    const pHaloMat = new THREE.SpriteMaterial({
      map: this.waveHaloTex,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.painPlayerHalo = new THREE.Sprite(pHaloMat);
    this.painPlayerHalo.scale.setScalar(0.98);
    this.painPlayerHeadGroup.add(this.painPlayerHalo);

    const tHaloMat = new THREE.SpriteMaterial({
      map: this.waveHaloTex,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.painTargetHalo = new THREE.Sprite(tHaloMat);
    this.painTargetHalo.scale.setScalar(1.08);
    this.painTargetHeadGroup.add(this.painTargetHalo);

    this.painPlayerHeadGroup.visible = false;
    this.painTargetHeadGroup.visible = false;
    this.group.add(this.painPlayerHeadGroup, this.painTargetHeadGroup);

    // Special Revival rising sphere + flame aura
    const sphereCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.95),
      transparent: true,
      opacity: 0.98,
      toneMapped: false,
    });
    this.revivalSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 16, 12),
      sphereCoreMat,
    );
    const sphereGlowMat = new THREE.SpriteMaterial({
      map: this.orbTex,
      color: new THREE.Color(this.palette.midHex).multiplyScalar(1.65),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.95,
      toneMapped: false,
    });
    this.revivalSphereGlow = new THREE.Sprite(sphereGlowMat);
    this.revivalSphereGlow.scale.setScalar(2.4);
    this.revivalSphereGroup.add(this.revivalSphereMesh, this.revivalSphereGlow);
    this.revivalSphereGroup.visible = false;
    this.group.add(this.revivalSphereGroup);

    // Special Revival enormous 4-second Phoenix silhouette (~9.2m curved fiery wingspan)
    this.revivalBirdCore = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.55),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.88,
        toneMapped: false,
      }),
    );
    this.revivalBirdCore.position.set(0, 0.85, 0.35);
    this.revivalBirdCore.scale.setScalar(5.8);
    this.revivalBirdGroup.add(this.revivalBirdCore);

    // Central towering crest & fiery bird torso
    for (let c = 0; c < 8; c++) {
      const f = c / 7;
      this.addSilhouetteParticle(
        this.revivalBirdGroup,
        this.revivalBirdNodes,
        0,
        0.3 + f * 3.1,
        0.55 - f * 0.18,
        THREE.MathUtils.lerp(1.45, 0.45, f),
        THREE.MathUtils.lerp(1.65, 1.05, f),
        f < 0.45 ? this.palette.coreHex : this.palette.midHex,
        0.92 - f * 0.12,
        0,
        1.1,
        0,
        true,
      );
    }

    // Sweeping lower tail flames
    for (let t = 0; t < 6; t++) {
      const f = t / 5;
      this.addSilhouetteParticle(
        this.revivalBirdGroup,
        this.revivalBirdNodes,
        (t % 2 === 0 ? 1 : -1) * f * 0.32,
        -0.3 - f * 2.4,
        0.6 + f * 0.25,
        THREE.MathUtils.lerp(1.25, 0.48, f),
        THREE.MathUtils.lerp(1.5, 0.95, f),
        f < 0.4 ? this.palette.midHex : this.palette.outerHex,
        0.86 - f * 0.16,
        0,
        -0.9,
        0.1,
        true,
      );
    }

    // Two enormous symmetrical arched wings (~9.2m layered fiery wingspan)
    for (const side of [-1, 1] as const) {
      for (let i = 1; i <= 13; i++) {
        const s = i / 13;
        const x = side * (0.45 + s * 4.15);
        const arch = Math.sin(s * Math.PI * 0.86) * 1.55 + Math.pow(s, 1.45) * 1.25;
        const y = 0.65 + arch;
        const z = 0.55 + s * 0.72;
        const hex =
          s < 0.32
            ? this.palette.coreHex
            : s < 0.72
              ? this.palette.midHex
              : this.palette.outerHex;
        this.addSilhouetteParticle(
          this.revivalBirdGroup,
          this.revivalBirdNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(1.32, 0.64, s),
          THREE.MathUtils.lerp(1.56, 0.94, s),
          hex,
          THREE.MathUtils.lerp(0.96, 0.76, s),
          side * 0.48,
          0.85,
          0.14,
          true,
        );
      }

      for (let j = 1; j <= 8; j++) {
        const s = j / 8;
        const x = side * (0.55 + s * 3.25);
        const y = 0.22 + Math.sin(s * Math.PI * 0.74) * 0.82 - s * 0.32;
        const z = 0.68 + s * 0.58;
        this.addSilhouetteParticle(
          this.revivalBirdGroup,
          this.revivalBirdNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(1.12, 0.54, s),
          THREE.MathUtils.lerp(1.52, 0.96, s),
          s < 0.45 ? this.palette.midHex : this.palette.outerHex,
          THREE.MathUtils.lerp(0.86, 0.62, s),
          side * 0.36,
          0.52,
          0.2,
          true,
        );
      }

      for (let k = 1; k <= 5; k++) {
        const s = k / 5;
        const x = side * (2.2 + s * 2.55);
        const y = 1.65 + s * 1.68;
        const z = 0.95 + s * 0.45;
        this.addSilhouetteParticle(
          this.revivalBirdGroup,
          this.revivalBirdNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.82, 0.38, s),
          THREE.MathUtils.lerp(1.18, 0.72, s),
          s < 0.4 ? this.palette.coreHex : this.palette.outerHex,
          0.82 - s * 0.14,
          side * 0.62,
          0.95,
          0.25,
          false,
        );
      }
    }

    this.revivalBirdGroup.visible = false;
    this.group.add(this.revivalBirdGroup);

    // Phoenix Flight Dive ground aim indicator
    const diveOuterGeo = new THREE.RingGeometry(2.55, 2.88, 40);
    diveOuterGeo.rotateX(-Math.PI * 0.5);
    this.diveAimOuterRing = new THREE.Mesh(
      diveOuterGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.palette.midHex).multiplyScalar(1.7),
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );

    const diveInnerGeo = new THREE.RingGeometry(0.62, 0.92, 32);
    diveInnerGeo.rotateX(-Math.PI * 0.5);
    this.diveAimInnerRing = new THREE.Mesh(
      diveInnerGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.9),
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );

    this.diveAimCoreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color(this.palette.midHex).multiplyScalar(1.5),
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.diveAimCoreGlow.position.y = 0.25;
    this.diveAimCoreGlow.scale.setScalar(2.4);

    this.diveAimGroup.add(this.diveAimOuterRing, this.diveAimInnerRing, this.diveAimCoreGlow);
    this.diveAimGroup.visible = false;
    this.group.add(this.diveAimGroup);
  }

  public spawnFireball(origin: THREE.Vector3, targetPoint: THREE.Vector3): void {
    const dir = this._tmpDir.copy(targetPoint).sub(origin);
    if (dir.lengthSq() < 0.001) {
      dir.set(0, 0, -1);
    } else {
      dir.normalize();
    }

    const fbGroup = new THREE.Group();
    fbGroup.position.copy(origin);

    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palette.coreHex).multiplyScalar(2.15),
      toneMapped: false,
    });
    const core = new THREE.Mesh(this.fireballGeo, coreMat);

    const haloMat = new THREE.SpriteMaterial({
      map: this.orbTex,
      color: new THREE.Color(this.palette.midHex).multiplyScalar(1.65),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.96,
      toneMapped: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(0.84);

    fbGroup.add(core, halo);
    this.group.add(fbGroup);

    const trail = new RobloxTrail({
      maxPoints: 18,
      width: 0.44,
      colorStart: this.palette.coreHex,
      colorEnd: this.palette.outerHex,
      glow: 2.1,
      opacity: 0.92,
      lifetime: 0.28,
      texture: 'chaos',
    });
    trail.reset(origin);
    this.group.add(trail.mesh);

    this.fireballs.push({
      group: fbGroup,
      trail,
      vel: dir.clone().multiplyScalar(32.0),
      age: 0,
      maxAge: 1.35,
      hitIds: new Set<string>(),
      emberAccum: 0,
    });
  }

  private spawnFireballImpact(pos: THREE.Vector3): void {
    this.impactPool.spawnShockRing(pos, this.palette.midHex, 0.35, 2.2, 0.85, 0.28, 2.0);
    this._tmpRot.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.4);
    this.impactPool.spawnSlash(pos, this._tmpRot, this.palette.coreHex, 0.4, 1.5, 0.22, 10, 1.9);

    this._tmpVel.set(0, 0, 0);
    this.particlePool.emit({
      sprite: 'starburst',
      pos,
      vel: this._tmpVel,
      life: 0.22,
      sizeStart: 0.85,
      sizeEnd: 1.65,
      colorStart: this.palette.coreHex,
      colorEnd: this.palette.outerHex,
      glow: 2.2,
    });

    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 4.5;
      this._tmpVel.set(Math.cos(a) * spd, 1.4 + Math.random() * 2.8, Math.sin(a) * spd);
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'flame' : 'spark',
        pos,
        vel: this._tmpVel,
        drag: 2.4,
        life: 0.3 + Math.random() * 0.16,
        sizeStart: 0.34,
        sizeEnd: 0.06,
        colorStart: this.palette.coreHex,
        colorEnd: this.palette.outerHex,
        glow: 1.95,
        velocityStretch: i % 2 === 1 ? 0.05 : 0,
      });
    }
  }

  private addSilhouetteParticle(
    parent: THREE.Group,
    nodes: SilhouetteParticleNode[],
    x: number,
    y: number,
    z: number,
    scaleX: number,
    scaleY: number,
    colorHex: number,
    maxOpacity: number,
    velX: number,
    velY: number,
    velZ: number,
    useFlameTex = true,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: useFlameTex ? this.flameTex : this.orbTex,
      color: new THREE.Color(colorHex).multiplyScalar(1.48),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    const basePos = new THREE.Vector3(x, y, z);
    sprite.position.copy(basePos);
    parent.add(sprite);
    nodes.push({
      sprite,
      basePos,
      vel: new THREE.Vector3(velX, velY, velZ),
      baseScaleX: scaleX,
      baseScaleY: scaleY,
      maxOpacity,
      phase: Math.random() * Math.PI * 2,
    });
  }

  /**
   * Spawns a large, fluid Phoenix bird silhouette made of animated fire particles
   * reinforced with Roblox flared shockwave rings and fiery starburst bursts.
   */
  public spawnPhoenixWaveExplosion(
    center: THREE.Vector3,
    stepIdx: number,
    forwardDir?: THREE.Vector3,
  ): void {
    const grp = new THREE.Group();
    grp.position.set(center.x, 0.04, center.z);

    const scaleBoost = stepIdx === 2 ? 1.26 : 1.0 + stepIdx * 0.08;
    const radius = PHOENIX_WAVE_RADIUS * scaleBoost;

    this.impactPool.spawnShockRing(center, this.palette.coreHex, 0.45, radius * 1.15, 1.35, 0.38, 2.0);
    this.impactPool.spawnShockRing(center, this.palette.outerHex, 0.35, radius * 0.9, 0.9, 0.46, 1.85);
    this._tmpRot.set(0, Math.random() * Math.PI * 2, (stepIdx % 2 === 0 ? 1 : -1) * 0.25);
    this._tmpPos.set(center.x, center.y + 0.85, center.z);
    this.impactPool.spawnSlash(this._tmpPos, this._tmpRot, this.palette.midHex, 0.85, radius * 1.05, 0.28, 8.5, 2.0);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palette.midHex).multiplyScalar(1.75),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);

    const coreMat = new THREE.SpriteMaterial({
      map: this.orbTex,
      color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.6),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.95,
      toneMapped: false,
    });
    const core = new THREE.Sprite(coreMat);
    core.position.y = 0.85;
    core.scale.setScalar(2.6 * scaleBoost);

    const silGroup = new THREE.Group();
    silGroup.position.y = 0.35;
    if (forwardDir && forwardDir.lengthSq() > 0.001) {
      silGroup.rotation.y = Math.atan2(-forwardDir.x, -forwardDir.z);
    }
    const silNodes: SilhouetteParticleNode[] = [];

    for (let c = 0; c < 7; c++) {
      const f = c / 6;
      const y = 0.55 + f * 1.75;
      const z = -f * 0.25;
      const w = THREE.MathUtils.lerp(0.88, 0.26, f) * scaleBoost;
      const h = THREE.MathUtils.lerp(1.05, 0.65, f) * scaleBoost;
      const hex = f < 0.45 ? this.palette.coreHex : f < 0.8 ? this.palette.midHex : this.palette.outerHex;
      this.addSilhouetteParticle(
        silGroup,
        silNodes,
        0,
        y,
        z,
        w,
        h,
        hex,
        0.95 - f * 0.16,
        0,
        1.45 + f * 0.65,
        -0.3,
        true,
      );
    }

    for (let t = 0; t < 6; t++) {
      const f = t / 5;
      const spreadX = (t % 2 === 0 ? 1 : -1) * (0.08 + f * 0.28);
      const y = 0.42 - f * 0.62;
      const z = 0.18 + f * 0.58;
      this.addSilhouetteParticle(
        silGroup,
        silNodes,
        spreadX * scaleBoost,
        y,
        z,
        (0.54 - f * 0.2) * scaleBoost,
        (0.82 - f * 0.24) * scaleBoost,
        f < 0.4 ? this.palette.midHex : this.palette.outerHex,
        0.86 - f * 0.25,
        spreadX * 0.4,
        0.25,
        0.35,
        true,
      );
    }

    for (const side of [-1, 1] as const) {
      for (let i = 1; i <= 11; i++) {
        const s = i / 11;
        const x = side * (0.3 + s * 2.75) * scaleBoost;
        const arch = Math.sin(s * Math.PI * 0.86) * 1.05 + Math.pow(s, 1.48) * 0.84;
        const y = (0.68 + arch) * scaleBoost;
        const z = (s * 0.58 - Math.pow(s, 2) * 0.18) * scaleBoost;
        const hex =
          s < 0.35
            ? this.palette.coreHex
            : s < 0.72
              ? this.palette.midHex
              : this.palette.outerHex;

        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.92, 0.42, s) * scaleBoost,
          THREE.MathUtils.lerp(1.08, 0.6, s) * scaleBoost,
          hex,
          THREE.MathUtils.lerp(0.96, 0.76, s),
          side * (0.9 + s * 1.35),
          1.0 + s * 0.85,
          0.18,
          true,
        );
      }

      for (let j = 1; j <= 8; j++) {
        const s = j / 8;
        const x = side * (0.38 + s * 2.15) * scaleBoost;
        const y = (0.48 + Math.sin(s * Math.PI * 0.72) * 0.54 - s * 0.16) * scaleBoost;
        const z = (0.14 + s * 0.46) * scaleBoost;
        const hex = s < 0.45 ? this.palette.midHex : this.palette.outerHex;

        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.74, 0.38, s) * scaleBoost,
          THREE.MathUtils.lerp(1.04, 0.64, s) * scaleBoost,
          hex,
          THREE.MathUtils.lerp(0.86, 0.6, s),
          side * (0.72 + s * 0.92),
          0.74 + s * 0.48,
          0.26,
          true,
        );
      }

      for (let k = 1; k <= 4; k++) {
        const s = k / 4;
        const x = side * (1.75 + s * 1.25) * scaleBoost;
        const y = (1.32 + s * 0.92) * scaleBoost;
        const z = (0.38 + s * 0.28) * scaleBoost;
        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.62, 0.3, s) * scaleBoost,
          THREE.MathUtils.lerp(0.92, 0.52, s) * scaleBoost,
          k <= 2 ? this.palette.coreHex : this.palette.outerHex,
          0.88 - s * 0.16,
          side * (1.15 + s * 0.95),
          1.35 + s * 0.65,
          0.22,
          false,
        );
      }
    }

    // Radial flame sparks emitted into shared pool
    this._tmpPos.set(center.x, 0.3, center.z);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.25;
      this._tmpVel.set(
        Math.cos(a) * (4.2 + Math.random() * 2.2) * scaleBoost,
        1.8 + Math.random() * 2.4,
        Math.sin(a) * (4.2 + Math.random() * 2.2) * scaleBoost,
      );
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'flame' : 'spark',
        pos: this._tmpPos,
        vel: this._tmpVel,
        drag: 2.8,
        life: 0.45 + Math.random() * 0.2,
        sizeStart: 0.46 * scaleBoost,
        sizeEnd: 0.08,
        colorStart: this.palette.coreHex,
        colorEnd: this.palette.outerHex,
        glow: 2.0,
      });
    }

    grp.add(ring, core, silGroup);
    this.group.add(grp);

    this.explosions.push({
      kind: 'wave',
      group: grp,
      ring,
      silhouetteGroup: silGroup,
      silhouetteNodes: silNodes,
      core,
      age: 0,
      life: 0.68,
      maxRadius: radius,
    });
  }

  public spawnRevivalChargeEmbers(worldCenter: THREE.Vector3): void {
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.35;
      const rad = 0.45 + Math.random() * 0.6;
      this._tmpPos.set(
        worldCenter.x + Math.cos(angle) * rad,
        worldCenter.y + 0.15 + Math.random() * 0.5,
        worldCenter.z + Math.sin(angle) * rad,
      );
      this._tmpVel.set(
        -Math.cos(angle) * 1.1,
        1.65 + Math.random() * 1.1,
        -Math.sin(angle) * 1.1,
      );
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'flame' : 'spark',
        pos: this._tmpPos,
        vel: this._tmpVel,
        drag: 1.5,
        life: 0.44 + Math.random() * 0.22,
        sizeStart: 0.38 + Math.random() * 0.16,
        sizeEnd: 0.08,
        colorStart: this.palette.coreHex,
        colorEnd: this.palette.outerHex,
        glow: 2.1,
      });
    }
  }

  public spawnRevivalBurst(center: THREE.Vector3, forwardDir?: THREE.Vector3): void {
    const grp = new THREE.Group();
    grp.position.set(center.x, 0.05, center.z);

    const scaleBoost = 1.42;

    this.impactPool.spawnShockRing(center, this.palette.coreHex, 0.55, 4.6, 1.75, 0.48, 2.2);
    this.impactPool.spawnShockRing(center, this.palette.outerHex, 0.4, 3.6, 1.1, 0.58, 1.9);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palette.midHex).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);

    const extraRings: THREE.Mesh[] = [];
    const secMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const secRing = new THREE.Mesh(this.thinWaveGeo, secMat);
    secRing.position.y = 0.72;
    secRing.rotation.set(0.28, 0.2, 0.12);
    grp.add(secRing);
    extraRings.push(secRing);

    const coreMat = new THREE.SpriteMaterial({
      map: this.orbTex,
      color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.6),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.98,
      toneMapped: false,
    });
    const core = new THREE.Sprite(coreMat);
    core.position.y = 1.05;
    core.scale.setScalar(3.4);

    const silGroup = new THREE.Group();
    silGroup.position.y = 0.55;
    if (forwardDir && forwardDir.lengthSq() > 0.001) {
      silGroup.rotation.y = Math.atan2(-forwardDir.x, -forwardDir.z);
    }
    const silNodes: SilhouetteParticleNode[] = [];

    for (let c = 0; c < 7; c++) {
      const f = c / 6;
      const y = 0.55 + f * 1.95;
      const z = -f * 0.2;
      const w = THREE.MathUtils.lerp(0.95, 0.28, f) * scaleBoost;
      const h = THREE.MathUtils.lerp(1.1, 0.68, f) * scaleBoost;
      const hex =
        f < 0.45
          ? this.palette.coreHex
          : f < 0.8
            ? this.palette.midHex
            : this.palette.outerHex;
      this.addSilhouetteParticle(
        silGroup,
        silNodes,
        0,
        y,
        z,
        w,
        h,
        hex,
        0.96 - f * 0.14,
        0,
        1.75 + f * 0.75,
        -0.25,
        true,
      );
    }

    for (const side of [-1, 1] as const) {
      for (let i = 1; i <= 11; i++) {
        const s = i / 11;
        const x = side * (0.3 + s * 2.85) * scaleBoost;
        const arch = Math.sin(s * Math.PI * 0.86) * 1.1 + Math.pow(s, 1.48) * 0.88;
        const y = (0.72 + arch) * scaleBoost;
        const z = (s * 0.54 - Math.pow(s, 2) * 0.16) * scaleBoost;
        const hex =
          s < 0.35
            ? this.palette.coreHex
            : s < 0.72
              ? this.palette.midHex
              : this.palette.outerHex;

        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.95, 0.44, s) * scaleBoost,
          THREE.MathUtils.lerp(1.12, 0.62, s) * scaleBoost,
          hex,
          THREE.MathUtils.lerp(0.98, 0.76, s),
          side * (0.95 + s * 1.4),
          1.25 + s * 0.95,
          0.14,
          true,
        );
      }

      for (let j = 1; j <= 8; j++) {
        const s = j / 8;
        const x = side * (0.38 + s * 2.2) * scaleBoost;
        const y = (0.5 + Math.sin(s * Math.PI * 0.72) * 0.54 - s * 0.14) * scaleBoost;
        const z = (0.14 + s * 0.46) * scaleBoost;
        const hex = s < 0.45 ? this.palette.midHex : this.palette.outerHex;
        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.76, 0.4, s) * scaleBoost,
          THREE.MathUtils.lerp(1.06, 0.66, s) * scaleBoost,
          hex,
          THREE.MathUtils.lerp(0.88, 0.62, s),
          side * (0.75 + s * 0.95),
          0.92 + s * 0.52,
          0.24,
          true,
        );
      }

      for (let k = 1; k <= 5; k++) {
        const s = k / 5;
        const x = side * (1.85 + s * 1.35) * scaleBoost;
        const y = (1.42 + s * 1.05) * scaleBoost;
        const z = (0.38 + s * 0.3) * scaleBoost;
        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          x,
          y,
          z,
          THREE.MathUtils.lerp(0.68, 0.34, s) * scaleBoost,
          THREE.MathUtils.lerp(0.96, 0.54, s) * scaleBoost,
          k <= 2 ? this.palette.coreHex : this.palette.outerHex,
          0.9 - s * 0.14,
          side * (1.25 + s * 1.0),
          1.55 + s * 0.72,
          0.2,
          false,
        );
      }
    }

    this._tmpPos.set(center.x, 0.35, center.z);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      this._tmpVel.set(Math.cos(a) * 5.8, 2.2 + Math.random() * 2.8, Math.sin(a) * 5.8);
      this.particlePool.emit({
        sprite: i % 3 === 0 ? 'starburst' : 'flame',
        pos: this._tmpPos,
        vel: this._tmpVel,
        drag: 2.2,
        life: 0.55,
        sizeStart: 0.52,
        sizeEnd: 0.08,
        colorStart: this.palette.coreHex,
        colorEnd: this.palette.outerHex,
        glow: 2.15,
      });
    }

    grp.add(ring, core, silGroup);
    this.group.add(grp);

    this.explosions.push({
      kind: 'wave',
      group: grp,
      ring,
      extraRings,
      silhouetteGroup: silGroup,
      silhouetteNodes: silNodes,
      core,
      age: 0,
      life: 0.78,
      maxRadius: 4.2,
    });
  }

  public updateDiveAimIndicator(visible: boolean, groundPos?: THREE.Vector3, dt = 0.016): void {
    this.diveAimGroup.visible = visible;
    if (!visible || !groundPos) return;
    this.diveAimTime += Math.min(dt, 0.05) * 4;
    this.diveAimGroup.position.set(groundPos.x, 0.06, groundPos.z);
    const pulse = 1 + Math.sin(this.diveAimTime * 2.4) * 0.08;
    this.diveAimOuterRing.scale.setScalar(pulse);
    this.diveAimOuterRing.rotation.y += dt * 1.4;
    this.diveAimInnerRing.scale.setScalar(1 - Math.sin(this.diveAimTime * 2.4) * 0.12);
    this.diveAimCoreGlow.scale.setScalar(2.4 * pulse);
  }

  public spawnFlightDiveLaunchBurst(origin: THREE.Vector3, forwardDir: THREE.Vector3): void {
    const grp = new THREE.Group();
    grp.position.set(origin.x, origin.y + 0.9, origin.z);

    this.impactPool.spawnShockRing(grp.position, this.palette.midHex, 0.45, 3.4, 1.15, 0.36, 2.0);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palette.midHex).multiplyScalar(1.75),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.rotation.x = Math.PI * 0.35;

    const core = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.65),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.96,
        toneMapped: false,
      }),
    );
    core.scale.setScalar(2.8);

    const silGroup = new THREE.Group();
    if (forwardDir.lengthSq() > 0.001) {
      silGroup.rotation.y = Math.atan2(-forwardDir.x, -forwardDir.z);
    }
    const silNodes: SilhouetteParticleNode[] = [];
    for (const side of [-1, 1] as const) {
      for (let i = 1; i <= 7; i++) {
        const s = i / 7;
        this.addSilhouetteParticle(
          silGroup,
          silNodes,
          side * (0.3 + s * 2.1),
          0.25 + Math.sin(s * Math.PI * 0.8) * 1.1,
          0.4 + s * 0.5,
          THREE.MathUtils.lerp(0.95, 0.42, s),
          THREE.MathUtils.lerp(1.15, 0.56, s),
          s < 0.4 ? this.palette.coreHex : s < 0.75 ? this.palette.midHex : this.palette.outerHex,
          0.95,
          side * (1.2 + s * 1.4),
          0.7 + s * 0.8,
          0.9,
          true,
        );
      }
    }

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this._tmpVel.set(
        Math.cos(a) * 4.0 - forwardDir.x * 2.8,
        -1.4 + Math.random() * 1.5,
        Math.sin(a) * 4.0 - forwardDir.z * 2.8,
      );
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'flame' : 'spark',
        pos: grp.position,
        vel: this._tmpVel,
        drag: 2.2,
        life: 0.42,
        sizeStart: 0.46,
        sizeEnd: 0.08,
        colorStart: this.palette.coreHex,
        colorEnd: this.palette.outerHex,
        glow: 2.0,
      });
    }

    grp.add(ring, core, silGroup);
    this.group.add(grp);

    this.explosions.push({
      kind: 'wave',
      group: grp,
      ring,
      silhouetteGroup: silGroup,
      silhouetteNodes: silNodes,
      core,
      age: 0,
      life: 0.62,
      maxRadius: 3.4,
    });
  }

  public spawnPhoenixDiveExplosion(groundPos: THREE.Vector3): void {
    const grp = new THREE.Group();
    grp.position.set(groundPos.x, 0.06, groundPos.z);

    this.impactPool.spawnShockRing(groundPos, this.palette.coreHex, 0.6, 5.6, 1.9, 0.48, 2.2);
    this.impactPool.spawnShockRing(groundPos, this.palette.outerHex, 0.4, 4.4, 1.2, 0.56, 1.95);

    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.palette.midHex).multiplyScalar(1.85),
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );

    const extraRings: THREE.Mesh[] = [];
    for (let r = 0; r < 2; r++) {
      const er = new THREE.Mesh(
        this.thinWaveGeo,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(r === 0 ? this.palette.coreHex : this.palette.outerHex).multiplyScalar(1.75),
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      er.position.y = 0.28 + r * 0.4;
      er.rotation.set(r * 0.18, r * 0.4, -r * 0.14);
      grp.add(er);
      extraRings.push(er);
    }

    const dome = new THREE.Mesh(
      this.domeGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.palette.midHex).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    dome.position.y = 0.25;
    dome.scale.setScalar(0.5);

    const core = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color(this.palette.coreHex).multiplyScalar(1.7),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.98,
        toneMapped: false,
      }),
    );
    core.position.y = 1.05;
    core.scale.setScalar(3.8);

    const silGroup = new THREE.Group();
    silGroup.position.y = 0.35;
    const silNodes: SilhouetteParticleNode[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = 0.45 + (i % 3) * 0.85;
      this.addSilhouetteParticle(
        silGroup,
        silNodes,
        Math.cos(a) * rad,
        0.5 + (i % 2) * 0.45,
        Math.sin(a) * rad,
        1.15,
        1.75,
        i % 3 === 0 ? this.palette.coreHex : i % 3 === 1 ? this.palette.midHex : this.palette.outerHex,
        0.95,
        Math.cos(a) * 2.2,
        1.8 + Math.random() * 1.4,
        Math.sin(a) * 2.2,
        true,
      );
    }

    this._tmpPos.set(groundPos.x, groundPos.y + 0.3, groundPos.z);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const spd = 4.5 + Math.random() * 3.5;
      this._tmpVel.set(Math.cos(a) * spd, 2.4 + Math.random() * 3.2, Math.sin(a) * spd);
      this.particlePool.emit({
        sprite: i % 3 === 0 ? 'starburst' : 'flame',
        pos: this._tmpPos,
        vel: this._tmpVel,
        drag: 2.0,
        life: 0.62,
        sizeStart: 0.56,
        sizeEnd: 0.08,
        colorStart: this.palette.coreHex,
        colorEnd: this.palette.outerHex,
        glow: 2.15,
      });
    }

    grp.add(ring, dome, core, silGroup);
    this.group.add(grp);

    this.explosions.push({
      kind: 'wave',
      group: grp,
      ring,
      extraRings,
      dome,
      silhouetteGroup: silGroup,
      silhouetteNodes: silNodes,
      core,
      age: 0,
      life: 0.88,
      maxRadius: 5.4,
    });
  }

  public spawnTelekineticShockwave(phoenixCenter: THREE.Vector3): void {
    const grp = new THREE.Group();
    grp.position.set(phoenixCenter.x, phoenixCenter.y + 0.14, phoenixCenter.z);

    const isWhitePhoenix = this.variant === 'white-phoenix';
    this.impactPool.spawnShockRing(
      phoenixCenter,
      isWhitePhoenix ? '#FFFFFF' : '#F2CBFF',
      0.5,
      PAIN_INFLICTION_EXPLOSION_RADIUS * 1.08,
      1.3,
      0.42,
      2.0,
    );

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isWhitePhoenix ? 0xffffff : 0xdff6ff).multiplyScalar(1.6),
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this.thinWaveGeo, ringMat);

    const extraRings: THREE.Mesh[] = [];
    const tilts: Array<[number, number, number, number]> = isWhitePhoenix
      ? [
          [0.32, 0.2, 0.15, 0xffffff],
          [-0.28, -0.3, 0.22, 0xd8ecff],
        ]
      : [
          [0.32, 0.2, 0.15, 0xf2cbff],
          [-0.28, -0.3, 0.22, 0xb8f4ff],
        ];
    for (const [rx, ry, rz, colorHex] of tilts) {
      const mMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex).multiplyScalar(1.55),
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mRing = new THREE.Mesh(this.thinWaveGeo, mMat);
      mRing.position.y = 0.72;
      mRing.rotation.set(rx, ry, rz);
      grp.add(mRing);
      extraRings.push(mRing);
    }

    const domeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isWhitePhoenix ? 0xf2f8ff : 0xd8f0ff).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const dome = new THREE.Mesh(this.domeGeo, domeMat);
    dome.position.y = 0.65;
    dome.scale.setScalar(0.4);

    const coreMat = new THREE.SpriteMaterial({
      map: isWhitePhoenix ? this.orbTex : this.waveHaloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.84,
      toneMapped: false,
    });
    const core = new THREE.Sprite(coreMat);
    core.position.y = 0.8;
    core.scale.setScalar(3.0);

    this._tmpPos.set(phoenixCenter.x, phoenixCenter.y + 0.75, phoenixCenter.z);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      this._tmpVel.set(Math.cos(a) * 9.2, 0.4 + Math.random() * 1.4, Math.sin(a) * 9.2);
      const col = isWhitePhoenix
        ? i % 2 === 0
          ? 0xffffff
          : 0xd8ecff
        : i % 3 === 0
          ? 0xc2f6ff
          : i % 3 === 1
            ? 0xf5c8ff
            : 0xffe6b8;
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'diamond' : 'aura',
        pos: this._tmpPos,
        vel: this._tmpVel,
        drag: 2.6,
        life: 0.48,
        sizeStart: 0.5,
        sizeEnd: 0.08,
        colorStart: col,
        colorEnd: 0xffffff,
        glow: 1.9,
        velocityStretch: 0.05,
      });
    }

    grp.add(ring, dome, core);
    this.group.add(grp);

    this.explosions.push({
      kind: 'telekinetic-blast',
      group: grp,
      ring,
      extraRings,
      dome,
      core,
      age: 0,
      life: 0.56,
      maxRadius: PAIN_INFLICTION_EXPLOSION_RADIUS,
    });
  }

  public updatePainTelekinetic(
    active: boolean,
    playerHeadWorld: THREE.Vector3 | null,
    targetHeadWorld: THREE.Vector3 | null,
    dt: number,
  ): void {
    if (!active || !playerHeadWorld || !targetHeadWorld) {
      this.painPlayerHeadGroup.visible = false;
      this.painTargetHeadGroup.visible = false;
      this.painMoteAccum = 0;
      return;
    }

    this.painPlayerHeadGroup.visible = true;
    this.painTargetHeadGroup.visible = true;
    this.painTime += Math.min(dt, 0.05);

    this.painPlayerHeadGroup.position.copy(playerHeadWorld);
    this.painTargetHeadGroup.position.copy(targetHeadWorld);

    const isWhitePhoenix = this.variant === 'white-phoenix';
    for (let i = 0; i < this.painPlayerRings.length; i++) {
      const pr = this.painPlayerRings[i];
      const tr = this.painTargetRings[i];
      const hueBase = (this.painTime * 0.48 + i * 0.26) % 1;

      const pScale = 0.92 + Math.sin(this.painTime * 7.2 + i * 1.8) * 0.11;
      pr.scale.setScalar(pScale);
      pr.rotation.z += dt * (2.4 + i * 0.9);
      if (isWhitePhoenix) {
        this._tmpColor.setHex(i % 2 === 0 ? 0xffffff : 0xdff0ff);
      } else {
        this._tmpColor.setHSL(hueBase, 0.65, 0.8);
      }
      const pMat = pr.material as THREE.MeshBasicMaterial;
      pMat.color.copy(this._tmpColor).multiplyScalar(1.6);
      pMat.opacity = 0.28 + Math.sin(this.painTime * 6 + i) * 0.07;

      const tScale = 1.05 + Math.cos(this.painTime * 8.4 + i * 2.1) * 0.14;
      tr.scale.setScalar(tScale);
      tr.rotation.z -= dt * (2.8 + i * 1.0);
      if (isWhitePhoenix) {
        this._tmpColor.setHex(i % 2 === 0 ? 0xf0f7ff : 0xffffff);
      } else {
        this._tmpColor.setHSL((hueBase + 0.18) % 1, 0.68, 0.78);
      }
      const tMat = tr.material as THREE.MeshBasicMaterial;
      tMat.color.copy(this._tmpColor).multiplyScalar(1.65);
      tMat.opacity = 0.32 + Math.cos(this.painTime * 6.5 + i) * 0.08;
    }

    const pHaloMat = this.painPlayerHalo.material as THREE.SpriteMaterial;
    pHaloMat.rotation = this.painTime * 2.2;
    pHaloMat.opacity = 0.24 + Math.sin(this.painTime * 5.2) * 0.05;

    const tHaloMat = this.painTargetHalo.material as THREE.SpriteMaterial;
    tHaloMat.rotation = -this.painTime * 2.6;
    tHaloMat.opacity = 0.28 + Math.cos(this.painTime * 5.8) * 0.06;

    // Subtle psychic sparkles around target head
    this.painMoteAccum += Math.min(dt, 0.05) * 18;
    while (this.painMoteAccum >= 1) {
      this.painMoteAccum -= 1;
      const a = Math.random() * Math.PI * 2;
      this._tmpPos.set(
        targetHeadWorld.x + Math.cos(a) * 0.42,
        targetHeadWorld.y + (Math.random() - 0.5) * 0.3,
        targetHeadWorld.z + Math.sin(a) * 0.42,
      );
      this._tmpVel.set(Math.cos(a) * 0.6, 0.65, Math.sin(a) * 0.6);
      this.particlePool.emit({
        sprite: 'diamond',
        pos: this._tmpPos,
        vel: this._tmpVel,
        life: 0.3,
        sizeStart: 0.14,
        sizeEnd: 0.03,
        colorStart: isWhitePhoenix ? '#FFFFFF' : '#F4CCFF',
        colorEnd: '#B8F4FF',
        glow: 1.8,
      });
    }
  }

  public updateSpecialRevival(
    dt: number,
    phase: 'none' | 'rising' | 'manifest',
    spherePos: THREE.Vector3 | null,
    anchorPos: THREE.Vector3 | null,
    facingYaw: number,
    elapsed: number,
    duration: number,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.revivalTime += safeDt;

    if (phase === 'rising' && spherePos) {
      this.revivalSphereGroup.visible = true;
      this.revivalSphereGroup.position.copy(spherePos);
      const pulse = 1 + Math.sin(this.revivalTime * 18) * 0.12;
      this.revivalSphereGroup.scale.setScalar(pulse);
      this.revivalSphereGlow.material.rotation = this.revivalTime * 4;

      this.revivalTrailAccum += safeDt * 42;
      while (this.revivalTrailAccum >= 1) {
        this.revivalTrailAccum -= 1;
        this._tmpPos.set(
          spherePos.x + (Math.random() - 0.5) * 0.28,
          spherePos.y - 0.15,
          spherePos.z + (Math.random() - 0.5) * 0.28,
        );
        this._tmpVel.set(
          (Math.random() - 0.5) * 0.6,
          -1.6 - Math.random() * 1.2,
          (Math.random() - 0.5) * 0.6,
        );
        this.particlePool.emit({
          sprite: Math.random() > 0.35 ? 'flame' : 'spark',
          pos: this._tmpPos,
          vel: this._tmpVel,
          life: 0.48 + Math.random() * 0.2,
          sizeStart: 0.72 + Math.random() * 0.25,
          sizeEnd: 0.12,
          colorStart: this.palette.coreHex,
          colorEnd: this.palette.outerHex,
          glow: 2.05,
        });
      }
    } else {
      this.revivalSphereGroup.visible = false;
      this.revivalTrailAccum = 0;
    }

    if (phase === 'manifest' && anchorPos) {
      this.revivalBirdGroup.visible = true;
      this.revivalBirdGroup.position.copy(anchorPos);
      this.revivalBirdGroup.rotation.y = facingYaw;

      const fadeIn = Math.min(1, elapsed / 0.35);
      const fadeOut = Math.min(1, Math.max(0, (duration - elapsed) / 0.45));
      const envelope = fadeIn * fadeOut;

      const openScale = 0.72 + 0.28 * Math.min(1, elapsed / 0.45);
      this.revivalBirdGroup.scale.setScalar(openScale);

      const coreMat = this.revivalBirdCore.material as THREE.SpriteMaterial;
      coreMat.opacity = (0.72 + Math.sin(this.revivalTime * 7.5) * 0.12) * envelope;
      this.revivalBirdCore.scale.setScalar(
        5.8 + Math.sin(this.revivalTime * 5.2) * 0.35,
      );

      for (let i = 0; i < this.revivalBirdNodes.length; i++) {
        const node = this.revivalBirdNodes[i];
        const spanNorm = Math.min(1, Math.abs(node.basePos.x) / 4.4);
        const wave = Math.sin(this.revivalTime * 8.2 - spanNorm * 2.4 + node.phase);
        const flapCycle = Math.sin(this.revivalTime * 4.1 - spanNorm * 0.85);
        const flapY = Math.abs(node.basePos.x) * flapCycle * 0.21;
        const sweepZ = spanNorm * flapCycle * 0.24;
        node.sprite.position.set(
          node.basePos.x + Math.cos(this.revivalTime * 4.5 + node.phase) * 0.07,
          node.basePos.y + flapY + wave * 0.11,
          node.basePos.z + sweepZ + Math.sin(this.revivalTime * 3.8 + node.phase) * 0.05,
        );
        const flicker = 0.9 + Math.sin(this.revivalTime * 14 + node.phase) * 0.14;
        node.sprite.scale.set(
          node.baseScaleX * flicker,
          node.baseScaleY * flicker,
          1,
        );
        (node.sprite.material as THREE.SpriteMaterial).opacity =
          node.maxOpacity * envelope;
      }

      // Shed ambient embers from massive silhouette
      this.revivalAmbientAccum += safeDt * 24;
      while (this.revivalAmbientAccum >= 1) {
        this.revivalAmbientAccum -= 1;
        this._tmpPos.set(
          anchorPos.x + (Math.random() - 0.5) * 6.5,
          anchorPos.y + Math.random() * 2.8,
          anchorPos.z + (Math.random() - 0.5) * 3.0,
        );
        this._tmpVel.set((Math.random() - 0.5) * 1.4, 1.8 + Math.random() * 1.4, (Math.random() - 0.5) * 1.4);
        this.particlePool.emit({
          sprite: 'spark',
          pos: this._tmpPos,
          vel: this._tmpVel,
          life: 0.52,
          sizeStart: 0.28,
          sizeEnd: 0.05,
          colorStart: this.palette.coreHex,
          colorEnd: this.palette.outerHex,
          glow: 2.0,
        });
      }
    } else {
      this.revivalBirdGroup.visible = false;
      this.revivalAmbientAccum = 0;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    flightActive: boolean,
    targets: ReadonlyArray<CombatTargetProbe>,
    onFireballHit: (targetId: string, hitDir: THREE.Vector3, hitPos: THREE.Vector3) => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);

    // 1. Flight fiery ember trails
    if (flightActive) {
      this.flightEmitAccum += safeDt * 30;
      while (this.flightEmitAccum >= 1) {
        this.flightEmitAccum -= 1;
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.18 + Math.random() * 0.42;
        this._tmpPos.set(
          playerPos.x + Math.cos(angle) * rad,
          playerPos.y + 0.35 + Math.random() * 0.9,
          playerPos.z + Math.sin(angle) * rad,
        );
        this._tmpVel.set(Math.cos(angle) * 0.35, 0.55 + Math.random() * 0.65, Math.sin(angle) * 0.35);
        this.particlePool.emit({
          sprite: Math.random() > 0.45 ? 'flame' : 'spark',
          pos: this._tmpPos,
          vel: this._tmpVel,
          drag: 1.8,
          life: 0.48 + Math.random() * 0.2,
          sizeStart: 0.34 + Math.random() * 0.16,
          sizeEnd: 0.06,
          colorStart: this.palette.coreHex,
          colorEnd: this.palette.outerHex,
          glow: 1.95,
        });
      }
    } else {
      this.flightEmitAccum = 0;
    }

    // 2. Phoenix Fireballs
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.age += safeDt;
      fb.group.position.addScaledVector(fb.vel, safeDt);
      fb.trail.update(safeDt, true, fb.group.position);

      fb.emberAccum += safeDt * 30;
      while (fb.emberAccum >= 1) {
        fb.emberAccum -= 1;
        this._tmpVel.set(
          (Math.random() - 0.5) * 2.2,
          0.6 + Math.random() * 1.4,
          (Math.random() - 0.5) * 2.2,
        );
        this.particlePool.emit({
          sprite: 'flame',
          pos: fb.group.position,
          vel: this._tmpVel,
          life: 0.28,
          sizeStart: 0.26,
          sizeEnd: 0.04,
          colorStart: this.palette.coreHex,
          colorEnd: this.palette.outerHex,
          glow: 2.0,
        });
      }

      let collided = fb.age >= fb.maxAge || fb.group.position.y <= 0.08;
      if (!collided) {
        for (let k = 0; k < targets.length; k++) {
          const trg = targets[k];
          if (fb.hitIds.has(trg.id)) continue;
          const dx = fb.group.position.x - trg.position.x;
          const dz = fb.group.position.z - trg.position.z;
          const dy = fb.group.position.y - (trg.position.y + trg.height * 0.56);
          const hitRadius = trg.radius + 0.36;
          if (dx * dx + dz * dz <= hitRadius * hitRadius && Math.abs(dy) <= trg.height * 0.65) {
            fb.hitIds.add(trg.id);
            this.spawnFireballImpact(fb.group.position);
            this._tmpTo.copy(fb.vel).setY(0).normalize();
            onFireballHit(trg.id, this._tmpTo, fb.group.position);
            collided = true;
            break;
          }
        }
      } else if (fb.group.position.y <= 0.08) {
        this.spawnFireballImpact(fb.group.position);
      }

      if (collided) {
        this.removeFireball(i);
      }
    }

    // 3. Fire & Telekinetic Explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const exp = this.explosions[i];
      exp.age += safeDt;
      const t = THREE.MathUtils.clamp(exp.age / exp.life, 0, 1);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const radiusNow = THREE.MathUtils.lerp(0.28, exp.maxRadius, easeOut);
      const fade = 1 - t;

      exp.ring.scale.setScalar(radiusNow);
      (exp.ring.material as THREE.MeshBasicMaterial).opacity =
        (exp.kind === 'telekinetic-blast' ? 0.68 : 0.9) * fade;

      exp.core.scale.setScalar(
        (exp.kind === 'telekinetic-blast' ? 3.2 : exp.kind === 'wave' ? 2.5 : 0.85) *
          (1 - t * 0.45),
      );
      (exp.core.material as THREE.SpriteMaterial).opacity =
        (exp.kind === 'telekinetic-blast' ? 0.72 : 0.92) * fade;

      if (exp.dome) {
        exp.dome.scale.setScalar(radiusNow);
        (exp.dome.material as THREE.MeshBasicMaterial).opacity = 0.24 * fade * fade;
      }

      if (exp.extraRings) {
        for (let r = 0; r < exp.extraRings.length; r++) {
          const er = exp.extraRings[r];
          er.scale.setScalar(radiusNow * (0.9 + r * 0.08));
          er.rotation.z += safeDt * (2.6 - r * 1.4);
          (er.material as THREE.MeshBasicMaterial).opacity = 0.52 * fade;
        }
      }

      if (exp.silhouetteGroup && exp.silhouetteNodes) {
        const silScale = THREE.MathUtils.lerp(0.42, 1.15, easeOut);
        exp.silhouetteGroup.scale.setScalar(silScale);
        exp.silhouetteGroup.position.y = 0.28 + easeOut * 0.55;
        const silAlpha = Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t * 0.25);

        for (let n = 0; n < exp.silhouetteNodes.length; n++) {
          const node = exp.silhouetteNodes[n];
          node.sprite.position.set(
            node.basePos.x + node.vel.x * t * 0.48,
            node.basePos.y + node.vel.y * t * 0.58 + Math.sin(exp.age * 16 + node.phase) * 0.04,
            node.basePos.z + node.vel.z * t * 0.42,
          );
          const flicker = 0.9 + Math.sin(exp.age * 18 + node.phase) * 0.12;
          node.sprite.scale.set(
            node.baseScaleX * flicker * (1 - t * 0.28),
            node.baseScaleY * flicker * (1 - t * 0.22),
            1,
          );
          (node.sprite.material as THREE.SpriteMaterial).opacity =
            node.maxOpacity * Math.max(0, silAlpha);
        }
      }

      if (exp.age >= exp.life) {
        this.removeExplosion(i);
      }
    }
  }

  private removeFireball(idx: number): void {
    const fb = this.fireballs[idx];
    fb.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        (obj.material as THREE.Material).dispose();
      }
    });
    this.group.remove(fb.group);
    this.group.remove(fb.trail.mesh);
    fb.trail.dispose();
    this.fireballs.splice(idx, 1);
  }

  private removeExplosion(idx: number): void {
    const exp = this.explosions[idx];
    exp.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        (obj.material as THREE.Material).dispose();
      }
    });
    this.group.remove(exp.group);
    this.explosions.splice(idx, 1);
  }

  public clearActiveEffects(): void {
    this.painPlayerHeadGroup.visible = false;
    this.painTargetHeadGroup.visible = false;
    this.revivalSphereGroup.visible = false;
    this.revivalBirdGroup.visible = false;
    this.diveAimGroup.visible = false;
    this.particlePool.clear();
    this.impactPool.clear();
    for (let i = this.fireballs.length - 1; i >= 0; i--) this.removeFireball(i);
    for (let i = this.explosions.length - 1; i >= 0; i--) this.removeExplosion(i);
  }

  public dispose(): void {
    this.clearActiveEffects();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.diveAimGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose?.();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.revivalSphereGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose?.();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.revivalBirdGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        (obj.material as THREE.Material).dispose();
      }
    });
    this.painPlayerHeadGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        (obj.material as THREE.Material).dispose();
      }
    });
    this.painTargetHeadGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        (obj.material as THREE.Material).dispose();
      }
    });
    this.ringGeo.dispose();
    this.thinWaveGeo.dispose();
    this.headWaveGeo.dispose();
    this.domeGeo.dispose();
    this.fireballGeo.dispose();
  }
}
