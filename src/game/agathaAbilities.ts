import * as THREE from 'three';
import { hasLineOfSight } from './physics';
import { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
  getPixelChaosBeamTexture,
} from './robloxVfxCore';

export const AGATHA_EXPLOSION_RADIUS = 6.0;
export const AGATHA_BOLT_SPLASH_RADIUS = 2.6;

const purpleMistTexCache = new Map<string, THREE.CanvasTexture>();
let cachedWitchRingTex: THREE.CanvasTexture | null = null;

function createPurpleMistTexture(
  inner = 'rgba(225, 165, 255, 0.92)',
  mid = 'rgba(138, 36, 214, 0.72)',
  outer = 'rgba(42, 6, 68, 0.18)',
): THREE.CanvasTexture {
  const key = `${inner}|${mid}|${outer}`;
  const cached = purpleMistTexCache.get(key);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, inner);
  grad.addColorStop(0.36, mid);
  grad.addColorStop(0.75, outer);
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  purpleMistTexCache.set(key, tex);
  return tex;
}

function createWitchRingTexture(): THREE.CanvasTexture {
  if (cachedWitchRingTex) return cachedWitchRingTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(half, half, half * 0.4, half, half, half * 0.95);
  grad.addColorStop(0.0, 'rgba(168, 45, 255, 0)');
  grad.addColorStop(0.45, 'rgba(155, 36, 240, 0.72)');
  grad.addColorStop(0.68, 'rgba(235, 190, 255, 0.96)');
  grad.addColorStop(0.85, 'rgba(98, 12, 160, 0.55)');
  grad.addColorStop(1.0, 'rgba(40, 0, 75, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(240, 200, 255, 0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.7, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedWitchRingTex = tex;
  return tex;
}

/**
 * Dark-purple witch hand aura for Agatha Harkness (used in preview & active gameplay).
 */
export class HandAgathaAura {
  public readonly group = new THREE.Group();
  private readonly orb: THREE.Sprite;
  private readonly ring: THREE.Sprite;
  private readonly smoke: THREE.Sprite;
  private readonly orbTex: THREE.CanvasTexture;
  private readonly ringTex: THREE.CanvasTexture;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly orbMat: THREE.SpriteMaterial;
  private readonly ringMat: THREE.SpriteMaterial;
  private readonly smokeMat: THREE.SpriteMaterial;
  private time = 0;

  constructor(baseScale = 0.28) {
    this.orbTex = createPurpleMistTexture(
      'rgba(246, 224, 255, 0.96)',
      'rgba(176, 56, 255, 0.85)',
      'rgba(78, 12, 130, 0.28)',
    );
    this.ringTex = createWitchRingTexture();
    this.smokeTex = createPurpleMistTexture(
      'rgba(105, 20, 168, 0.72)',
      'rgba(52, 8, 86, 0.45)',
      'rgba(18, 2, 32, 0.08)',
    );

    this.orbMat = new THREE.SpriteMaterial({
      map: this.orbTex,
      color: new THREE.Color('#D870FF').multiplyScalar(1.75),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.9,
    });
    this.ringMat = new THREE.SpriteMaterial({
      map: this.ringTex,
      color: new THREE.Color('#A82CFF').multiplyScalar(1.65),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.9,
    });
    this.smokeMat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    });

    this.orb = new THREE.Sprite(this.orbMat);
    this.orb.scale.setScalar(baseScale * 0.88);
    this.ring = new THREE.Sprite(this.ringMat);
    this.ring.scale.setScalar(baseScale * 1.48);
    this.smoke = new THREE.Sprite(this.smokeMat);
    this.smoke.scale.setScalar(baseScale * 1.75);

    this.group.add(this.smoke, this.orb, this.ring);
  }

  public update(dt: number, intensity: number, baseScale = 0.28): void {
    this.time += dt;
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1.5);
    this.group.visible = clamped > 0.02;
    if (!this.group.visible) return;

    const pulse = 1 + Math.sin(this.time * 5.4) * 0.1;
    this.orb.scale.setScalar(baseScale * 0.86 * pulse * clamped);
    this.ring.scale.setScalar(
      baseScale * 1.46 * (1 + Math.cos(this.time * 4.2) * 0.09) * clamped,
    );
    this.smoke.scale.setScalar(baseScale * 1.8 * (1 + Math.sin(this.time * 3.1) * 0.12) * clamped);
    this.ringMat.rotation = this.time * 1.9;
    this.smokeMat.rotation = -this.time * 1.2;
    this.orbMat.opacity = Math.min(1, 0.76 * clamped);
    this.ringMat.opacity = Math.min(1, 0.82 * clamped);
    this.smokeMat.opacity = Math.min(0.75, 0.5 * clamped);
  }

  public dispose(): void {
    this.orbMat.dispose();
    this.ringMat.dispose();
    this.smokeMat.dispose();
  }
}

interface MistParticle {
  sprite: THREE.Sprite;
  active: boolean;
  age: number;
  life: number;
  offset: THREE.Vector3;
  vel: THREE.Vector3;
  startScale: number;
  endScale: number;
  maxOpacity: number;
}

interface PurpleBoltInstance {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Sprite;
  smokeAura: THREE.Sprite;
  trail: RobloxTrail;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  trailAccum: number;
}

interface AgathaSmokeExplosion {
  group: THREE.Group;
  outerSphere: THREE.Mesh;
  innerVoid: THREE.Mesh;
  ring: THREE.Mesh;
  halo: THREE.Sprite;
  smokeSprites: THREE.Sprite[];
  smokeDirs: THREE.Vector3[];
  age: number;
  life: number;
  maxRadius: number;
}

interface ActiveDrainBeam {
  id: string;
  targetId: string;
  mainBeam: RobloxBeam;
  tendrilBeam: RobloxBeam;
  handOrb: THREE.Sprite;
  targetOrb: THREE.Sprite;
  elapsed: number;
  duration: number;
  wispAccum: number;
}

interface ActiveAbsorbTendril {
  id: string;
  targetId: string;
  strandBeams: RobloxBeam[];
  chestOrb: THREE.Sprite;
  leftHandOrb: THREE.Sprite;
  rightHandOrb: THREE.Sprite;
  sourceOrb: THREE.Sprite;
  elapsed: number;
  duration: number;
  wispAccum: number;
}

interface MultiDrainTargetEntry {
  targetId: string;
  targetColorHex: string;
  coreBeam: RobloxBeam;
  outerBeam: RobloxBeam;
  lightningBeam: RobloxBeam;
  targetOrb: THREE.Sprite;
  launchElapsed: number;
  wispAccum: number;
}

interface MultiDrainSession {
  casterId: string;
  duration: number;
  elapsed: number;
  casterOrb: THREE.Sprite;
  targets: Map<string, MultiDrainTargetEntry>;
}

interface TelekinesisTargetFx {
  ring: THREE.Mesh;
  aura: THREE.Sprite;
}

export class AgathaVfxSystem {
  public readonly group = new THREE.Group();

  private readonly smokeTex: THREE.CanvasTexture;
  private readonly orbTex: THREE.CanvasTexture;
  private readonly ringTex: THREE.CanvasTexture;

  private readonly particlePool: RobloxParticlePool;
  private readonly darkSmokePool: RobloxParticlePool;
  private readonly impactPool: RobloxImpactMeshPool;

  private readonly flightMistPool: MistParticle[] = [];
  private readonly smokePool: MistParticle[] = [];
  private readonly bolts: PurpleBoltInstance[] = [];
  private readonly explosions: AgathaSmokeExplosion[] = [];
  private readonly beams = new Map<string, ActiveDrainBeam>();
  private readonly absorbTendrils = new Map<string, ActiveAbsorbTendril>();
  private readonly multiDrains = new Map<string, MultiDrainSession>();
  private readonly tkTargets = new Map<string, TelekinesisTargetFx>();

  // Telekinesis caster vertical magic stream between hands (Reference Image 3)
  private readonly tkStreamGroup = new THREE.Group();
  private readonly tkMainBeam: RobloxBeam;
  private readonly tkLightningBeam: RobloxBeam;
  private readonly tkUpperOrb: THREE.Sprite;
  private readonly tkLowerOrb: THREE.Sprite;
  private tkWispAccum = 0;

  // Absorption Shield fiery/smoky aura around body (Reference Image 42)
  private readonly shieldGroup = new THREE.Group();
  private readonly shieldSprites: THREE.Sprite[] = [];
  private readonly shieldRings: THREE.Mesh[] = [];
  private shieldCoreGlow!: THREE.Sprite;

  // Chaos Explosion charging orb around Agatha
  private readonly chargeGroup = new THREE.Group();
  private readonly chargeSphere: THREE.Mesh;
  private readonly chargeRing: THREE.Mesh;

  private readonly unitSphereGeo = new THREE.SphereGeometry(1, 22, 16);
  private readonly boltGeo = new THREE.SphereGeometry(0.16, 12, 10);
  private readonly ringGeo = new THREE.RingGeometry(0.82, 1.0, 32);
  private readonly beamCylGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);

  private flightEmitAccum = 0;
  private shieldEmitAccum = 0;
  private animTime = 0;

  private readonly _tmpDir = new THREE.Vector3();
  private readonly _tmpSide = new THREE.Vector3();
  private readonly _tmpStart = new THREE.Vector3();
  private readonly _tmpEnd = new THREE.Vector3();
  private readonly _tmpMid = new THREE.Vector3();
  private readonly _tmpCtrl0 = new THREE.Vector3();
  private readonly _tmpCtrl1 = new THREE.Vector3();
  private readonly _tmpWispOff = new THREE.Vector3();
  private readonly _tmpSpawnPos = new THREE.Vector3();
  private readonly _tmpSpawnVel = new THREE.Vector3();
  private readonly _tmpLeftHand = new THREE.Vector3();
  private readonly _tmpRightHand = new THREE.Vector3();
  private readonly _tmpLaunchEnd = new THREE.Vector3();
  private readonly _tmpColor = new THREE.Color();
  private readonly _tmpPurple = new THREE.Color('#A83CFF');
  private readonly _tmpEuler = new THREE.Euler();
  private readonly _upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _quat = new THREE.Quaternion();

  constructor() {
    this.particlePool = new RobloxParticlePool(220, THREE.AdditiveBlending, 5);
    this.darkSmokePool = new RobloxParticlePool(120, THREE.NormalBlending, 4);
    this.impactPool = new RobloxImpactMeshPool(12, 12);
    this.group.add(this.darkSmokePool.mesh, this.particlePool.mesh, this.impactPool.group);
    this.smokeTex = createPurpleMistTexture(
      'rgba(104, 24, 165, 0.88)',
      'rgba(58, 10, 96, 0.65)',
      'rgba(22, 3, 42, 0.16)',
    );
    this.orbTex = createPurpleMistTexture(
      'rgba(248, 225, 255, 1.0)',
      'rgba(182, 62, 255, 0.9)',
      'rgba(82, 12, 148, 0.25)',
    );
    this.ringTex = createWitchRingTexture();

    for (let i = 0; i < 32; i++) {
      const mat = new THREE.SpriteMaterial({
        map: i % 3 === 0 ? this.orbTex : this.smokeTex,
        transparent: true,
        depthWrite: false,
        blending: i % 3 === 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.flightMistPool.push({
        sprite,
        active: false,
        age: 0,
        life: 0.78,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        startScale: 0.45,
        endScale: 0.95,
        maxOpacity: 0.62,
      });
    }

    for (let i = 0; i < 48; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.smokePool.push({
        sprite,
        active: false,
        age: 0,
        life: 0.7,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        startScale: 0.45,
        endScale: 1.25,
        maxOpacity: 0.75,
      });
    }

    // Absorption Shield billowing glowing purple flame/energy veil around body (Reference Image 42)
    this.shieldGroup.visible = false;
    this.shieldCoreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color('#E880FF').multiplyScalar(1.85),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.72,
      }),
    );
    this.shieldCoreGlow.scale.set(2.1, 2.5, 1);
    this.shieldGroup.add(this.shieldCoreGlow);

    for (let i = 0; i < 18; i++) {
      const isBright = i % 2 === 0;
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: isBright ? this.orbTex : this.smokeTex,
          color: new THREE.Color(isBright ? '#DE68FF' : '#7E1AD6').multiplyScalar(isBright ? 1.75 : 1.2),
          transparent: true,
          depthWrite: false,
          blending: isBright ? THREE.AdditiveBlending : THREE.NormalBlending,
          toneMapped: false,
          opacity: isBright ? 0.66 : 0.72,
        }),
      );
      sp.scale.setScalar(isBright ? 0.85 : 1.05);
      this.shieldGroup.add(sp);
      this.shieldSprites.push(sp);
    }
    for (let r = 0; r < 2; r++) {
      const ring = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({
          color: r === 0 ? 0xd270ff : 0x7a18d8,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI * 0.5 + (r === 0 ? 0.22 : -0.22);
      ring.scale.setScalar(0.92 + r * 0.16);
      this.shieldGroup.add(ring);
      this.shieldRings.push(ring);
    }
    this.group.add(this.shieldGroup);

    // Telekinesis vertical hand-to-hand energy stream (Reference Image 3)
    this.tkStreamGroup.visible = false;
    this.tkMainBeam = new RobloxBeam({
      texture: 'chaos',
      color0: '#FFB8FF',
      color1: '#8D1AF0',
      width0: 0.22,
      width1: 0.22,
      glow: 2.5,
      opacity: 0.96,
      segments: 12,
      textureSpeed: 7.2,
      textureRepeat: 2.2,
    });
    this.tkLightningBeam = new RobloxBeam({
      texture: 'lightning',
      color0: '#FFE4FF',
      color1: '#BD42FF',
      width0: 0.14,
      width1: 0.14,
      glow: 2.3,
      opacity: 0.88,
      segments: 12,
      textureSpeed: 8.6,
      textureRepeat: 2.8,
    });
    const mkTkOrb = (scale: number) => {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.orbTex,
          color: new THREE.Color('#EE90FF').multiplyScalar(1.9),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          opacity: 0.95,
        }),
      );
      sp.scale.setScalar(scale);
      return sp;
    };
    this.tkUpperOrb = mkTkOrb(0.46);
    this.tkLowerOrb = mkTkOrb(0.44);
    this.tkStreamGroup.add(
      this.tkMainBeam.mesh,
      this.tkLightningBeam.mesh,
      this.tkUpperOrb,
      this.tkLowerOrb,
    );
    this.group.add(this.tkStreamGroup);

    // Charging Chaos Explosion aura around Agatha
    this.chargeGroup.visible = false;
    this.chargeSphere = new THREE.Mesh(
      this.unitSphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0x9b2eff,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.chargeRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xd88cff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.chargeRing.rotation.x = Math.PI * 0.5;
    this.chargeGroup.add(this.chargeSphere, this.chargeRing);
    this.group.add(this.chargeGroup);
  }

  private spawnSmokeParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    startScale: number,
    endScale: number,
    life: number,
    maxOpacity: number,
  ): void {
    let p: MistParticle | null = null;
    for (let i = 0; i < this.smokePool.length; i++) {
      if (!this.smokePool[i].active) {
        p = this.smokePool[i];
        break;
      }
    }
    if (!p) return;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.sprite.position.copy(pos);
    p.vel.copy(vel);
    p.startScale = startScale;
    p.endScale = endScale;
    p.maxOpacity = maxOpacity;
    p.sprite.scale.setScalar(startScale);
    p.sprite.visible = true;
  }

  public spawnPurpleBolt(origin: THREE.Vector3, targetPoint: THREE.Vector3): void {
    const dir = this._tmpDir.copy(targetPoint).sub(origin);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    else dir.normalize();

    const grp = new THREE.Group();
    grp.position.copy(origin);

    const core = new THREE.Mesh(
      this.boltGeo,
      new THREE.MeshBasicMaterial({ color: 0x3b075c }),
    );
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color('#CE6CFF').multiplyScalar(1.85),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.96,
      }),
    );
    halo.scale.setScalar(0.88);

    const smokeAura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      }),
    );
    smokeAura.scale.setScalar(1.08);

    grp.add(smokeAura, core, halo);
    this.group.add(grp);

    const trail = new RobloxTrail({
      maxPoints: 18,
      width: 0.48,
      colorStart: '#E89CFF',
      colorEnd: '#5E0EB8',
      glow: 2.05,
      opacity: 0.94,
      lifetime: 0.24,
      texture: 'chaos',
    });
    trail.reset(origin);
    this.group.add(trail.mesh);

    this.bolts.push({
      group: grp,
      core,
      halo,
      smokeAura,
      trail,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.clone().multiplyScalar(27),
      age: 0,
      maxAge: 1.5,
      trailAccum: 0,
    });
  }

  public spawnSmokeExplosion(
    center: THREE.Vector3,
    maxRadius: number,
    life = 0.65,
    smokeCount = 16,
  ): void {
    const grp = new THREE.Group();
    grp.position.set(center.x, Math.max(center.y, 0.68), center.z);

    this.impactPool.spawnShockRing(
      this._tmpSpawnPos.set(center.x, Math.max(0.08, center.y - 0.35), center.z),
      '#A82CFF',
      0.5,
      maxRadius * 1.15,
      1.35,
      life * 0.78,
      2.1,
    );
    this._tmpEuler.set(0.15, Math.random() * Math.PI * 2, -0.2);
    this.impactPool.spawnSlash(grp.position, this._tmpEuler, '#DE8CFF', 0.8, maxRadius * 1.05, 0.32, 11, 2.1);

    for (let p = 0; p < 28; p++) {
      const a = (p / 28) * Math.PI * 2 + Math.random() * 0.3;
      const spd = maxRadius * (1.2 + Math.random() * 1.4);
      this._tmpSpawnVel.set(Math.cos(a) * spd, 0.8 + Math.random() * 3.4, Math.sin(a) * spd);
      this.particlePool.emit({
        sprite: p % 3 === 0 ? 'chaos' : p % 4 === 0 ? 'starburst' : 'spark',
        pos: grp.position,
        vel: this._tmpSpawnVel,
        colorStart: '#E8A4FF',
        colorEnd: '#580C9E',
        glow: 2.1,
        sizeStart: p % 3 === 0 ? 0.68 : 0.36,
        sizeEnd: 0.08,
        life: 0.36 + Math.random() * 0.22,
        drag: 3.1,
        velocityStretch: p % 3 === 0 ? 0 : 0.12,
      });
      if (p % 2 === 0) {
        this.darkSmokePool.emit({
          sprite: 'smoke',
          pos: grp.position,
          vel: this._tmpSpawnVel.multiplyScalar(0.55),
          colorStart: '#4E1080',
          colorEnd: '#160328',
          glow: 1.0,
          sizeStart: 0.75,
          sizeEnd: maxRadius * 0.55,
          opacityStart: 0.72,
          life: life * 0.95,
          drag: 3.2,
        });
      }
    }

    const outerSphere = new THREE.Mesh(
      this.unitSphereGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x8e24e8).multiplyScalar(1.45),
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        depthWrite: false,
      }),
    );
    outerSphere.scale.setScalar(0.45);

    const innerVoid = new THREE.Mesh(
      this.unitSphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0x200436,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    innerVoid.scale.setScalar(0.8);

    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xd07aff,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.scale.setScalar(0.5);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.9,
      }),
    );
    halo.scale.setScalar(maxRadius * 0.85);

    const smokeSprites: THREE.Sprite[] = [];
    const smokeDirs: THREE.Vector3[] = [];
    for (let i = 0; i < smokeCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / smokeCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const dir = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.abs(Math.cos(phi)) * 0.65 + 0.1,
        Math.sin(phi) * Math.sin(theta),
      ).normalize();

      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: i % 4 === 0 ? this.orbTex : this.smokeTex,
          transparent: true,
          depthWrite: false,
          blending: i % 4 === 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
          opacity: 0.88,
        }),
      );
      sp.scale.setScalar(maxRadius * 0.34);
      grp.add(sp);
      smokeSprites.push(sp);
      smokeDirs.push(dir);
    }

    grp.add(outerSphere, innerVoid, ring, halo);
    this.group.add(grp);

    this.explosions.push({
      group: grp,
      outerSphere,
      innerVoid,
      ring,
      halo,
      smokeSprites,
      smokeDirs,
      age: 0,
      life,
      maxRadius,
    });
  }

  public startDrainBeam(id: string, targetId: string, duration: number): void {
    this.stopDrainBeam(id);

    const mainBeam = new RobloxBeam({
      texture: 'chaos',
      color0: '#F4C6FF',
      color1: '#7C1AE0',
      width0: 0.18,
      width1: 0.56,
      glow: 2.2,
      opacity: 0.95,
      segments: 16,
      textureSpeed: 5.0,
      textureRepeat: 2.8,
    });
    const tendrilBeam = new RobloxBeam({
      texture: 'lightning',
      color0: '#D880FF',
      color1: '#560CA8',
      width0: 0.14,
      width1: 0.42,
      glow: 1.9,
      opacity: 0.84,
      segments: 16,
      textureSpeed: 6.4,
      textureRepeat: 3.2,
    });

    const handOrb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color('#E294FF').multiplyScalar(1.85),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.92,
      }),
    );
    handOrb.scale.setScalar(0.75);

    const targetOrb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color('#B448FF').multiplyScalar(1.85),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.86,
      }),
    );
    targetOrb.scale.setScalar(0.95);

    this.group.add(mainBeam.mesh, tendrilBeam.mesh, handOrb, targetOrb);
    this.beams.set(id, {
      id,
      targetId,
      mainBeam,
      tendrilBeam,
      handOrb,
      targetOrb,
      elapsed: 0,
      duration,
      wispAccum: 0,
    });
  }

  public stopDrainBeam(id: string): void {
    const beam = this.beams.get(id);
    if (!beam) return;
    this.group.remove(beam.mainBeam.mesh, beam.tendrilBeam.mesh, beam.handOrb, beam.targetOrb);
    beam.mainBeam.dispose();
    beam.tendrilBeam.dispose();
    (beam.handOrb.material as THREE.Material).dispose();
    (beam.targetOrb.material as THREE.Material).dispose();
    this.beams.delete(id);
  }

  public updateDrainBeamTransform(
    id: string,
    dt: number,
    playerHandsPos: THREE.Vector3,
    targetPos: THREE.Vector3,
  ): void {
    const beam = this.beams.get(id);
    if (!beam) return;
    beam.elapsed += dt;
    const progress = THREE.MathUtils.clamp(beam.elapsed / Math.max(beam.duration, 0.1), 0, 1);
    const pulse = 1 + Math.sin(this.animTime * 16 + beam.elapsed * 3) * 0.16;
    const ramp = THREE.MathUtils.clamp(beam.elapsed / 0.25, 0.2, 1) * (0.75 + 0.55 * progress);

    this._tmpStart.copy(playerHandsPos);
    this._tmpEnd.set(targetPos.x, targetPos.y + 1.05, targetPos.z);
    this._tmpDir.copy(this._tmpEnd).sub(this._tmpStart).normalize();
    this._tmpSide.crossVectors(this._tmpDir, this._upAxis);
    if (this._tmpSide.lengthSq() < 1e-4) this._tmpSide.set(1, 0, 0);
    else this._tmpSide.normalize();

    const sway = Math.sin(this.animTime * 7.2) * 0.26;
    this._tmpCtrl0.lerpVectors(this._tmpStart, this._tmpEnd, 0.33).addScaledVector(this._tmpSide, sway);
    this._tmpCtrl1.lerpVectors(this._tmpStart, this._tmpEnd, 0.67).addScaledVector(this._tmpSide, -sway * 1.15);
    beam.mainBeam.width0 = 0.2 * pulse * ramp;
    beam.mainBeam.width1 = 0.54 * pulse * ramp;
    beam.mainBeam.updatePoints(this._tmpStart, this._tmpEnd, dt, this._tmpCtrl0, this._tmpCtrl1, 0.04);

    const sway2 = Math.cos(this.animTime * 9.8) * 0.34;
    this._tmpCtrl0.lerpVectors(this._tmpStart, this._tmpEnd, 0.33).addScaledVector(this._tmpSide, -sway2).y += 0.2;
    this._tmpCtrl1.lerpVectors(this._tmpStart, this._tmpEnd, 0.67).addScaledVector(this._tmpSide, sway2).y -= 0.16;
    beam.tendrilBeam.width0 = 0.14 * pulse * ramp;
    beam.tendrilBeam.width1 = 0.38 * pulse * ramp;
    beam.tendrilBeam.updatePoints(this._tmpStart, this._tmpEnd, dt, this._tmpCtrl0, this._tmpCtrl1, 0.1);

    beam.handOrb.position.copy(this._tmpStart);
    beam.handOrb.scale.setScalar(0.68 * ramp * pulse);

    beam.targetOrb.position.copy(this._tmpEnd);
    beam.targetOrb.scale.setScalar(0.92 * ramp * pulse);

    beam.wispAccum += dt;
    if (beam.wispAccum >= 0.032) {
      beam.wispAccum = 0;
      const u = Math.random();
      this._tmpWispOff.lerpVectors(this._tmpEnd, this._tmpStart, u);
      this._tmpWispOff.addScaledVector(this._tmpSide, (Math.random() - 0.5) * 0.28);
      this._tmpSpawnVel.copy(this._tmpDir).multiplyScalar(-3.4);
      this.particlePool.emit({
        sprite: Math.random() > 0.4 ? 'chaos' : 'spark',
        pos: this._tmpWispOff,
        vel: this._tmpSpawnVel,
        colorStart: '#F0B8FF',
        colorEnd: '#5A08B0',
        glow: 2.0,
        sizeStart: 0.28,
        sizeEnd: 0.06,
        life: 0.34,
        velocityStretch: 0.1,
      });
    }
  }

  public isAbsorbTendrilActive(id: string): boolean {
    return this.absorbTendrils.has(id);
  }

  public startAbsorbTendrils(id: string, targetId: string, duration: number): void {
    this.stopAbsorbTendrils(id);

    const strandBeams: RobloxBeam[] = [];
    for (let s = 0; s < 3; s++) {
      const b = new RobloxBeam({
        texture: s === 0 ? 'chaos' : 'lightning',
        color0: '#F4CCFF',
        color1: '#8E24F2',
        width0: s === 0 ? 0.3 : 0.22,
        width1: s === 0 ? 0.16 : 0.12,
        glow: 2.2,
        opacity: 0.94,
        segments: 14,
        textureSpeed: 5.5 + s * 0.9,
        textureRepeat: 2.4,
      });
      this.group.add(b.mesh);
      strandBeams.push(b);
    }

    const mkOrb = (scale: number, opacity: number) => {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.orbTex,
          color: new THREE.Color('#DC82FF').multiplyScalar(1.85),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          opacity,
        }),
      );
      sp.scale.setScalar(scale);
      this.group.add(sp);
      return sp;
    };

    const chestOrb = mkOrb(0.9, 0.95);
    const leftHandOrb = mkOrb(0.84, 0.95);
    const rightHandOrb = mkOrb(0.84, 0.95);
    const sourceOrb = mkOrb(1.0, 0.88);

    this.absorbTendrils.set(id, {
      id,
      targetId,
      strandBeams,
      chestOrb,
      leftHandOrb,
      rightHandOrb,
      sourceOrb,
      elapsed: 0,
      duration,
      wispAccum: 0,
    });
  }

  public stopAbsorbTendrils(id: string): void {
    const t = this.absorbTendrils.get(id);
    if (!t) return;
    for (let i = 0; i < t.strandBeams.length; i++) {
      this.group.remove(t.strandBeams[i].mesh);
      t.strandBeams[i].dispose();
    }
    this.group.remove(t.chestOrb, t.leftHandOrb, t.rightHandOrb, t.sourceOrb);
    (t.chestOrb.material as THREE.Material).dispose();
    (t.leftHandOrb.material as THREE.Material).dispose();
    (t.rightHandOrb.material as THREE.Material).dispose();
    (t.sourceOrb.material as THREE.Material).dispose();
    this.absorbTendrils.delete(id);
  }

  public updateAbsorbTendrils(
    id: string,
    dt: number,
    agathaPos: THREE.Vector3,
    agathaYaw: number,
    attackerPos: THREE.Vector3,
  ): void {
    const t = this.absorbTendrils.get(id);
    if (!t) return;
    t.elapsed += dt;
    const progress = THREE.MathUtils.clamp(t.elapsed / Math.max(t.duration, 0.1), 0, 1);
    const ramp = THREE.MathUtils.clamp(t.elapsed / 0.18, 0.3, 1) * (progress > 0.85 ? (1 - progress) / 0.15 : 1);
    const pulse = 1 + Math.sin(this.animTime * 19 + t.elapsed * 4) * 0.18;

    const sinY = Math.sin(agathaYaw);
    const cosY = Math.cos(agathaYaw);
    const rightX = cosY;
    const rightZ = -sinY;
    const fwdX = -sinY;
    const fwdZ = -cosY;

    const chestPt = this._tmpStart.set(
      agathaPos.x + fwdX * 0.08,
      agathaPos.y + 1.18,
      agathaPos.z + fwdZ * 0.08,
    );
    const leftHandPt = this._tmpLeftHand.set(
      agathaPos.x - rightX * 0.82 + fwdX * 0.08,
      agathaPos.y + 1.24,
      agathaPos.z - rightZ * 0.82 + fwdZ * 0.08,
    );
    const rightHandPt = this._tmpRightHand.set(
      agathaPos.x + rightX * 0.82 + fwdX * 0.08,
      agathaPos.y + 1.24,
      agathaPos.z + rightZ * 0.82 + fwdZ * 0.08,
    );
    const sourcePt = this._tmpEnd.set(attackerPos.x, attackerPos.y + 1.1, attackerPos.z);

    const targets = [chestPt, leftHandPt, rightHandPt];
    for (let s = 0; s < 3; s++) {
      const dst = targets[s];
      const beam = t.strandBeams[s];
      beam.width0 = (s === 0 ? 0.3 : 0.22) * pulse * Math.max(0.25, ramp);
      beam.width1 = (s === 0 ? 0.16 : 0.12) * pulse * Math.max(0.25, ramp);
      beam.setOpacity(0.92 * ramp);
      const sway = Math.sin(this.animTime * 8.5 + s * 2.1) * 0.28;
      this._tmpCtrl0.lerpVectors(sourcePt, dst, 0.35);
      this._tmpCtrl0.x += rightX * sway;
      this._tmpCtrl0.z += rightZ * sway;
      this._tmpCtrl1.lerpVectors(sourcePt, dst, 0.7);
      this._tmpCtrl1.y += Math.cos(this.animTime * 7 + s) * 0.26;
      beam.updatePoints(sourcePt, dst, dt, this._tmpCtrl0, this._tmpCtrl1, 0.06);
    }

    t.chestOrb.position.copy(chestPt);
    t.chestOrb.scale.setScalar(0.82 * ramp * pulse);
    t.leftHandOrb.position.copy(leftHandPt);
    t.leftHandOrb.scale.setScalar(0.76 * ramp * pulse);
    t.rightHandOrb.position.copy(rightHandPt);
    t.rightHandOrb.scale.setScalar(0.76 * ramp * pulse);
    t.sourceOrb.position.copy(sourcePt);
    t.sourceOrb.scale.setScalar(0.95 * ramp * pulse);

    t.wispAccum += dt;
    if (t.wispAccum >= 0.03) {
      t.wispAccum = 0;
      const dst = targets[Math.floor(Math.random() * 3)];
      const u = Math.random();
      this._tmpWispOff.lerpVectors(sourcePt, dst, u);
      this._tmpSpawnVel.copy(dst).sub(sourcePt).normalize().multiplyScalar(3.6);
      this.particlePool.emit({
        sprite: Math.random() > 0.35 ? 'chaos' : 'spark',
        pos: this._tmpWispOff,
        vel: this._tmpSpawnVel,
        colorStart: '#F2C8FF',
        colorEnd: '#6A0EC0',
        glow: 2.1,
        sizeStart: 0.3,
        sizeEnd: 0.07,
        life: 0.3,
        velocityStretch: 0.1,
      });
    }
  }

  public startAbsorbDrain(casterId: string, duration = 4.0): void {
    this.stopAbsorbDrain(casterId);
    const casterOrb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color('#E688FF').multiplyScalar(2.0),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.95,
      }),
    );
    casterOrb.scale.setScalar(1.35);
    this.group.add(casterOrb);
    this.multiDrains.set(casterId, {
      casterId,
      duration,
      elapsed: 0,
      casterOrb,
      targets: new Map(),
    });
  }

  public addAbsorbDrainTarget(
    casterId: string,
    targetId: string,
    targetColorHex = '#FF8833',
  ): void {
    const session = this.multiDrains.get(casterId);
    if (!session) return;
    const existing = session.targets.get(targetId);
    if (existing) {
      existing.targetColorHex = targetColorHex;
      existing.coreBeam.setColors('#B23BFF', targetColorHex, 2.4);
      existing.outerBeam.setColors('#7C14E0', targetColorHex, 1.85);
      existing.lightningBeam.setColors('#F4BEFF', targetColorHex, 2.2);
      return;
    }

    const coreBeam = new RobloxBeam({
      texture: 'energy',
      color0: '#B23BFF',
      color1: targetColorHex,
      width0: 0.42,
      width1: 0.68,
      glow: 2.45,
      opacity: 0.98,
      segments: 18,
      textureSpeed: -6.2,
      textureRepeat: 2.6,
    });
    coreBeam.setSplitProgress(0);

    const outerBeam = new RobloxBeam({
      texture: 'chaos',
      color0: '#7C14E0',
      color1: targetColorHex,
      width0: 0.68,
      width1: 1.05,
      glow: 1.85,
      opacity: 0.78,
      segments: 18,
      textureSpeed: -4.8,
      textureRepeat: 2.1,
    });
    outerBeam.setSplitProgress(0);

    const lightningBeam = new RobloxBeam({
      texture: 'lightning',
      color0: '#F4BEFF',
      color1: targetColorHex,
      width0: 0.24,
      width1: 0.42,
      glow: 2.25,
      opacity: 0.9,
      segments: 18,
      textureSpeed: -7.5,
      textureRepeat: 3.2,
    });
    lightningBeam.setSplitProgress(0);

    const targetOrb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.orbTex,
        color: new THREE.Color(targetColorHex).multiplyScalar(1.9),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.92,
      }),
    );
    targetOrb.scale.setScalar(1.1);

    this.group.add(coreBeam.mesh, outerBeam.mesh, lightningBeam.mesh, targetOrb);
    session.targets.set(targetId, {
      targetId,
      targetColorHex,
      coreBeam,
      outerBeam,
      lightningBeam,
      targetOrb,
      launchElapsed: 0,
      wispAccum: 0,
    });
  }

  public removeAbsorbDrainTarget(casterId: string, targetId: string): void {
    const session = this.multiDrains.get(casterId);
    if (!session) return;
    const entry = session.targets.get(targetId);
    if (!entry) return;
    this.group.remove(
      entry.coreBeam.mesh,
      entry.outerBeam.mesh,
      entry.lightningBeam.mesh,
      entry.targetOrb,
    );
    entry.coreBeam.dispose();
    entry.outerBeam.dispose();
    entry.lightningBeam.dispose();
    (entry.targetOrb.material as THREE.Material).dispose();
    session.targets.delete(targetId);
  }

  public stopAbsorbDrain(casterId: string): void {
    const session = this.multiDrains.get(casterId);
    if (!session) return;
    for (const targetId of Array.from(session.targets.keys())) {
      this.removeAbsorbDrainTarget(casterId, targetId);
    }
    this.group.remove(session.casterOrb);
    (session.casterOrb.material as THREE.Material).dispose();
    this.multiDrains.delete(casterId);
  }

  public updateAbsorbDrain(
    casterId: string,
    dt: number,
    agathaPos: THREE.Vector3,
    agathaYaw: number,
    targets: ReadonlyArray<{ id: string; pos: THREE.Vector3; colorHex?: string }>,
    overrideElapsed?: number,
  ): void {
    const session = this.multiDrains.get(casterId);
    if (!session) return;
    session.elapsed = overrideElapsed !== undefined ? overrideElapsed : session.elapsed + dt;
    const totalProgress = THREE.MathUtils.clamp(
      session.elapsed / Math.max(session.duration, 0.1),
      0,
      1,
    );
    const sinY = Math.sin(agathaYaw);
    const cosY = Math.cos(agathaYaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const chestPt = this._tmpStart.set(
      agathaPos.x + fwdX * 0.14,
      agathaPos.y + 1.24,
      agathaPos.z + fwdZ * 0.14,
    );
    const globalPulse = 1 + Math.sin(this.animTime * 16) * 0.14;
    session.casterOrb.position.copy(chestPt);
    session.casterOrb.scale.setScalar((1.22 + Math.min(0.45, targets.length * 0.12)) * globalPulse);

    const activeIds = new Set<string>();
    for (let i = 0; i < targets.length; i++) {
      const trg = targets[i];
      activeIds.add(trg.id);
      if (!session.targets.has(trg.id)) {
        this.addAbsorbDrainTarget(casterId, trg.id, trg.colorHex ?? '#FF8833');
      }
      const entry = session.targets.get(trg.id)!;
      if (trg.colorHex && trg.colorHex !== entry.targetColorHex) {
        entry.targetColorHex = trg.colorHex;
        entry.coreBeam.setColors('#B23BFF', trg.colorHex, 2.45);
        entry.outerBeam.setColors('#7C14E0', trg.colorHex, 1.85);
        entry.lightningBeam.setColors('#F4BEFF', trg.colorHex, 2.25);
      }

      entry.launchElapsed += dt;
      // Fast beam launch shoot animation (~0.16s) from Agatha out to the victim
      const shootT = THREE.MathUtils.smoothstep(
        THREE.MathUtils.clamp(entry.launchElapsed / 0.16, 0, 1),
        0,
        1,
      );
      const targetPt = this._tmpEnd.set(trg.pos.x, trg.pos.y + 1.08, trg.pos.z);
      this._tmpLaunchEnd.lerpVectors(chestPt, targetPt, Math.max(0.08, shootT));

      const sway = Math.sin(this.animTime * 8.2 + i * 1.9) * 0.24 * shootT;
      this._tmpCtrl0.lerpVectors(chestPt, this._tmpLaunchEnd, 0.34);
      this._tmpCtrl0.x += rightX * sway;
      this._tmpCtrl0.z += rightZ * sway;
      this._tmpCtrl0.y += Math.cos(this.animTime * 6.5 + i) * 0.16 * shootT;
      this._tmpCtrl1.lerpVectors(chestPt, this._tmpLaunchEnd, 0.68);
      this._tmpCtrl1.x -= rightX * sway * 0.85;
      this._tmpCtrl1.z -= rightZ * sway * 0.85;

      const fadeTail = totalProgress > 0.88 ? (1 - totalProgress) / 0.12 : 1;
      const beamScale = Math.max(0.25, fadeTail) * globalPulse;

      // Progressive purple shift over drain duration (target side starts target color, turns purple gradually)
      const splitT = THREE.MathUtils.clamp(totalProgress * 1.04, 0, 1);
      entry.coreBeam.setSplitProgress(splitT);
      entry.outerBeam.setSplitProgress(splitT);
      entry.lightningBeam.setSplitProgress(splitT);

      entry.coreBeam.width0 = 0.44 * beamScale;
      entry.coreBeam.width1 = 0.68 * beamScale;
      entry.coreBeam.setOpacity(0.96 * fadeTail);
      entry.coreBeam.updatePoints(chestPt, this._tmpLaunchEnd, dt, this._tmpCtrl0, this._tmpCtrl1, 0.04);

      entry.outerBeam.width0 = 0.72 * beamScale;
      entry.outerBeam.width1 = 1.08 * beamScale;
      entry.outerBeam.setOpacity(0.76 * fadeTail);
      entry.outerBeam.updatePoints(chestPt, this._tmpLaunchEnd, dt, this._tmpCtrl0, this._tmpCtrl1, 0.08);

      entry.lightningBeam.width0 = 0.24 * beamScale;
      entry.lightningBeam.width1 = 0.42 * beamScale;
      entry.lightningBeam.setOpacity(0.88 * fadeTail);
      entry.lightningBeam.updatePoints(chestPt, this._tmpLaunchEnd, dt, this._tmpCtrl0, this._tmpCtrl1, 0.11);

      entry.targetOrb.position.copy(this._tmpLaunchEnd);
      entry.targetOrb.scale.setScalar(1.08 * beamScale * shootT);
      this._tmpColor.set(entry.targetColorHex).lerp(this._tmpPurple, splitT);
      (entry.targetOrb.material as THREE.SpriteMaterial).color.copy(this._tmpColor).multiplyScalar(1.85);
      (entry.targetOrb.material as THREE.SpriteMaterial).opacity = 0.9 * fadeTail;

      entry.wispAccum += dt;
      if (entry.wispAccum >= 0.032) {
        entry.wispAccum = 0;
        const u = Math.random();
        this._tmpWispOff.lerpVectors(this._tmpLaunchEnd, chestPt, u);
        this._tmpSpawnVel.copy(chestPt).sub(this._tmpLaunchEnd).normalize().multiplyScalar(4.4);
        this.particlePool.emit({
          sprite: Math.random() > 0.35 ? 'chaos' : 'spark',
          pos: this._tmpWispOff,
          vel: this._tmpSpawnVel,
          colorStart: u < 0.5 && splitT < 0.7 ? entry.targetColorHex : '#E89BFF',
          colorEnd: '#7B18DF',
          glow: 2.15,
          sizeStart: 0.34,
          sizeEnd: 0.08,
          life: 0.3,
          velocityStretch: 0.12,
        });
      }
    }

    for (const tid of Array.from(session.targets.keys())) {
      if (!activeIds.has(tid)) {
        this.removeAbsorbDrainTarget(casterId, tid);
      }
    }
  }

  public updateTelekinesisHandStream(
    active: boolean,
    upperHandPos: THREE.Vector3,
    lowerHandPos: THREE.Vector3,
    dt: number,
  ): void {
    this.tkStreamGroup.visible = active;
    if (!active) return;
    const pulse = 1 + Math.sin(this.animTime * 20) * 0.15;
    this._tmpMid.lerpVectors(upperHandPos, lowerHandPos, 0.5);
    this._tmpCtrl0.lerpVectors(upperHandPos, lowerHandPos, 0.32);
    this._tmpCtrl0.x += Math.sin(this.animTime * 11) * 0.04;
    this._tmpCtrl1.lerpVectors(upperHandPos, lowerHandPos, 0.68);
    this._tmpCtrl1.z += Math.cos(this.animTime * 12) * 0.04;

    this.tkMainBeam.width0 = 0.2 * pulse;
    this.tkMainBeam.width1 = 0.18 * pulse;
    this.tkMainBeam.updatePoints(upperHandPos, lowerHandPos, dt, this._tmpCtrl0, this._tmpCtrl1, 0.03);
    this.tkLightningBeam.width0 = 0.13 * pulse;
    this.tkLightningBeam.width1 = 0.12 * pulse;
    this.tkLightningBeam.updatePoints(upperHandPos, lowerHandPos, dt, this._tmpCtrl0, this._tmpCtrl1, 0.05);

    this.tkUpperOrb.position.copy(upperHandPos);
    this.tkUpperOrb.scale.setScalar(0.46 * pulse);
    this.tkLowerOrb.position.copy(lowerHandPos);
    this.tkLowerOrb.scale.setScalar(0.44 * pulse);

    this.tkWispAccum += dt;
    if (this.tkWispAccum >= 0.036) {
      this.tkWispAccum = 0;
      const u = Math.random();
      this._tmpWispOff.lerpVectors(lowerHandPos, upperHandPos, u);
      this._tmpSpawnVel.set(
        (Math.random() - 0.5) * 0.55,
        0.75 + Math.random() * 0.85,
        (Math.random() - 0.5) * 0.55,
      );
      this.particlePool.emit({
        sprite: Math.random() > 0.35 ? 'chaos' : 'spark',
        pos: this._tmpWispOff,
        vel: this._tmpSpawnVel,
        colorStart: '#FBB6FF',
        colorEnd: '#7B12D4',
        glow: 2.3,
        sizeStart: 0.22,
        sizeEnd: 0.05,
        life: 0.28,
      });
    }
  }

  public updateTelekinesisTargets(
    targets: ReadonlyArray<{ id: string; pos: THREE.Vector3 }>,
    dt: number,
  ): void {
    const activeIds = new Set<string>();
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      activeIds.add(t.id);
      let fx = this.tkTargets.get(t.id);
      if (!fx) {
        const ring = new THREE.Mesh(
          this.ringGeo,
          new THREE.MeshBasicMaterial({
            color: 0xd06bff,
            transparent: true,
            opacity: 0.86,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        ring.rotation.x = Math.PI * 0.5;
        ring.scale.setScalar(0.95);
        const aura = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.orbTex,
            color: new THREE.Color('#B848FF').multiplyScalar(1.7),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
            opacity: 0.62,
          }),
        );
        aura.scale.setScalar(1.6);
        this.group.add(ring, aura);
        fx = { ring, aura };
        this.tkTargets.set(t.id, fx);
      }
      fx.ring.position.set(t.pos.x, t.pos.y + 0.92, t.pos.z);
      fx.ring.rotation.z += dt * 4.2;
      fx.ring.scale.setScalar(0.92 + Math.sin(this.animTime * 9 + i) * 0.08);
      fx.aura.position.set(t.pos.x, t.pos.y + 1.05, t.pos.z);
    }

    for (const [id, fx] of this.tkTargets.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(fx.ring, fx.aura);
        (fx.ring.material as THREE.Material).dispose();
        (fx.aura.material as THREE.Material).dispose();
        this.tkTargets.delete(id);
      }
    }
  }

  public triggerTelekinesisSlamImpact(pos: THREE.Vector3): void {
    this.spawnSmokeExplosion(pos, 2.35, 0.48, 10);
  }

  public updateChargeAura(active: boolean, center: THREE.Vector3, progress: number): void {
    this.chargeGroup.visible = active;
    if (!active) return;
    this.chargeGroup.position.set(center.x, center.y + 1.05, center.z);
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    const s = 0.4 + p * 1.35;
    this.chargeSphere.scale.setScalar(s);
    (this.chargeSphere.material as THREE.MeshBasicMaterial).opacity = 0.18 + p * 0.36;
    this.chargeRing.scale.setScalar(0.6 + p * 1.65);
    this.chargeRing.rotation.z += 0.14;
    (this.chargeRing.material as THREE.MeshBasicMaterial).opacity = 0.4 + p * 0.5;
  }

  public updateAbsorptionShield(active: boolean, playerPos: THREE.Vector3, safeDt: number): void {
    this.shieldGroup.visible = active;
    if (!active) return;
    this.shieldGroup.position.set(playerPos.x, playerPos.y + 1.02, playerPos.z);

    const glowPulse = 1 + Math.sin(this.animTime * 9.5) * 0.12;
    this.shieldCoreGlow.scale.set(2.05 * glowPulse, 2.45 * glowPulse, 1);
    (this.shieldCoreGlow.material as THREE.SpriteMaterial).opacity = 0.55 + Math.sin(this.animTime * 11) * 0.12;

    for (let i = 0; i < this.shieldSprites.length; i++) {
      const a = this.animTime * (i % 2 === 0 ? 2.4 : -1.9) + (i / this.shieldSprites.length) * Math.PI * 2;
      const rad = 0.58 + Math.sin(this.animTime * 4.5 + i * 1.1) * 0.22;
      const yOff = -0.35 + ((i % 5) / 4) * 0.95 + Math.sin(this.animTime * 5.2 + i) * 0.14;
      this.shieldSprites[i].position.set(Math.cos(a) * rad, yOff, Math.sin(a) * rad);
      const spMat = this.shieldSprites[i].material as THREE.SpriteMaterial;
      spMat.rotation += safeDt * (i % 2 === 0 ? 2.2 : -1.8);
    }
    this.shieldRings[0].rotation.z += safeDt * 2.8;
    this.shieldRings[1].rotation.z -= safeDt * 2.3;

    // Dense billowing purple-magenta flame veil matching Reference Image 42
    this.shieldEmitAccum += safeDt;
    while (this.shieldEmitAccum >= 0.024) {
      this.shieldEmitAccum -= 0.024;
      const a = Math.random() * Math.PI * 2;
      const r = 0.25 + Math.random() * 0.65;
      this._tmpSpawnPos.set(
        playerPos.x + Math.cos(a) * r,
        playerPos.y + 0.18 + Math.random() * 1.45,
        playerPos.z + Math.sin(a) * r,
      );
      this._tmpSpawnVel.set(
        Math.cos(a) * (0.45 + Math.random() * 0.7),
        1.15 + Math.random() * 1.55,
        Math.sin(a) * (0.45 + Math.random() * 0.7),
      );
      this.particlePool.emit({
        sprite: Math.random() > 0.35 ? 'chaos' : 'smoke',
        pos: this._tmpSpawnPos,
        vel: this._tmpSpawnVel,
        colorStart: '#F394FF',
        colorEnd: '#6E0FD4',
        glow: 2.15,
        sizeStart: 0.72 + Math.random() * 0.35,
        sizeEnd: 1.25 + Math.random() * 0.4,
        life: 0.42 + Math.random() * 0.22,
        drag: 1.8,
      });
      if (Math.random() > 0.45) {
        this.darkSmokePool.emit({
          sprite: 'smoke',
          pos: this._tmpSpawnPos,
          vel: this._tmpSpawnVel,
          colorStart: '#5E129C',
          colorEnd: '#220442',
          glow: 1.0,
          sizeStart: 0.65,
          sizeEnd: 1.35,
          opacityStart: 0.56,
          life: 0.52,
          drag: 2.1,
        });
      }
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    flightActive: boolean,
    targets: ReadonlyArray<CombatTargetProbe>,
    onBoltImpact: (center: THREE.Vector3, directTargetId: string | null) => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.animTime += safeDt;
    this.particlePool.update(safeDt);
    this.darkSmokePool.update(safeDt);
    this.impactPool.update(safeDt);

    // 1. Flight purple mist & energy trails around Agatha's legs & lower body
    if (flightActive) {
      this.flightEmitAccum += safeDt;
      while (this.flightEmitAccum >= 0.042) {
        this.flightEmitAccum -= 0.042;
        let p: MistParticle | null = null;
        for (let idx = 0; idx < this.flightMistPool.length; idx++) {
          if (!this.flightMistPool[idx].active) {
            p = this.flightMistPool[idx];
            break;
          }
        }
        if (p) {
          p.active = true;
          p.age = 0;
          p.life = 0.65 + Math.random() * 0.3;
          const angle = Math.random() * Math.PI * 2;
          const rad = 0.16 + Math.random() * 0.32;
          p.offset.set(
            Math.cos(angle) * rad,
            0.12 + Math.random() * 0.6,
            Math.sin(angle) * rad,
          );
          p.vel.set(
            Math.cos(angle) * 0.22,
            -0.3 + Math.random() * 0.22,
            Math.sin(angle) * 0.22,
          );
          p.startScale = 0.46 + Math.random() * 0.24;
          p.endScale = 0.95 + Math.random() * 0.32;
          p.maxOpacity = 0.62;
          p.sprite.position.copy(playerPos).add(p.offset);
          p.sprite.visible = true;

          this.particlePool.emit({
            sprite: Math.random() > 0.4 ? 'chaos' : 'spark',
            pos: p.sprite.position,
            vel: p.vel,
            colorStart: '#D878FF',
            colorEnd: '#520CA8',
            glow: 1.85,
            sizeStart: 0.26,
            sizeEnd: 0.06,
            life: 0.42,
          });
        }
      }
    } else {
      this.flightEmitAccum = 0;
    }

    for (const p of this.flightMistPool) {
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.offset.addScaledVector(p.vel, safeDt);
      p.sprite.position.copy(playerPos).add(p.offset);
      p.sprite.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t));
      (p.sprite.material as THREE.SpriteMaterial).opacity =
        p.maxOpacity * Math.sin(t * Math.PI);
    }

    // 2. Pooled smoke sprites
    for (const p of this.smokePool) {
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.sprite.position.addScaledVector(p.vel, safeDt);
      p.vel.multiplyScalar(Math.exp(-3.2 * safeDt));
      p.sprite.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t));
      (p.sprite.material as THREE.SpriteMaterial).opacity =
        p.maxOpacity * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.5) * (1 - t);
    }

    // 3. Purple Magic Bolts -> RobloxTrail + dark purple wisps + corrupted explosion
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.prevPos.copy(b.pos);
      b.age += safeDt;
      b.pos.addScaledVector(b.vel, safeDt);
      b.group.position.copy(b.pos);
      b.trail.update(safeDt, true, b.pos);

      b.trailAccum += safeDt;
      if (b.trailAccum >= 0.025) {
        b.trailAccum -= 0.025;
        this._tmpSpawnVel.set(
          (Math.random() - 0.5) * 0.8,
          0.2 + Math.random() * 0.55,
          (Math.random() - 0.5) * 0.8,
        );
        this.darkSmokePool.emit({
          sprite: 'smoke',
          pos: b.pos,
          vel: this._tmpSpawnVel,
          colorStart: '#4E0A86',
          colorEnd: '#19022C',
          glow: 1.0,
          sizeStart: 0.44,
          sizeEnd: 0.98,
          opacityStart: 0.65,
          life: 0.36,
        });
        this.particlePool.emit({
          sprite: 'chaos',
          pos: b.pos,
          vel: this._tmpSpawnVel,
          colorStart: '#EA9CFF',
          colorEnd: '#6A14BA',
          glow: 2.0,
          sizeStart: 0.28,
          sizeEnd: 0.06,
          life: 0.26,
        });
      }

      let hitTargetId: string | null = null;
      const blockedByWall = !hasLineOfSight(
        b.prevPos.x,
        b.prevPos.y,
        b.prevPos.z,
        b.pos.x,
        b.pos.y,
        b.pos.z,
      );
      if (blockedByWall) {
        b.pos.copy(b.prevPos);
      } else {
        this._tmpDir.copy(b.pos).sub(b.prevPos);
        const segLenSq = this._tmpDir.lengthSq();

        for (let k = 0; k < targets.length; k++) {
          const trg = targets[k];
          const cx = trg.position.x;
          const cy = trg.position.y + trg.height * 0.56;
          const cz = trg.position.z;
          let alpha = 1;
          if (segLenSq > 1e-6) {
            alpha = THREE.MathUtils.clamp(
              ((cx - b.prevPos.x) * this._tmpDir.x +
                (cy - b.prevPos.y) * this._tmpDir.y +
                (cz - b.prevPos.z) * this._tmpDir.z) /
                segLenSq,
              0,
              1,
            );
          }
          const px = b.prevPos.x + this._tmpDir.x * alpha;
          const py = b.prevPos.y + this._tmpDir.y * alpha;
          const pz = b.prevPos.z + this._tmpDir.z * alpha;
          const hitR = trg.radius + 0.42;
          if (
            (px - cx) * (px - cx) + (pz - cz) * (pz - cz) <= hitR * hitR &&
            Math.abs(py - cy) <= trg.height * 0.68
          ) {
            b.pos.set(px, py, pz);
            hitTargetId = trg.id;
            break;
          }
        }
      }

      if (blockedByWall || hitTargetId || b.age >= b.maxAge || b.pos.y <= 0.14) {
        this.spawnSmokeExplosion(b.pos, AGATHA_BOLT_SPLASH_RADIUS, 0.55, 14);
        onBoltImpact(b.pos, hitTargetId);
        this.group.remove(b.group);
        this.group.remove(b.trail.mesh);
        b.trail.dispose();
        (b.core.material as THREE.Material).dispose();
        (b.halo.material as THREE.Material).dispose();
        (b.smokeAura.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
      }
    }

    // 4. Expanding Purple Corrupted Smoke & Chaos Explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const exp = this.explosions[i];
      exp.age += safeDt;
      const t = THREE.MathUtils.clamp(exp.age / exp.life, 0, 1);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const radiusNow = THREE.MathUtils.lerp(0.45, exp.maxRadius, easeOut);
      const fade = t < 0.58 ? 1 : (1 - t) / 0.42;

      exp.outerSphere.scale.setScalar(radiusNow);
      (exp.outerSphere.material as THREE.MeshBasicMaterial).opacity = 0.44 * fade;
      exp.innerVoid.scale.setScalar(
        Math.max(0.1, t < 0.25 ? THREE.MathUtils.lerp(0.4, 1.4, t / 0.25) : 1.4 * fade),
      );
      (exp.innerVoid.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
      exp.ring.scale.setScalar(radiusNow * 1.05);
      (exp.ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
      exp.halo.scale.setScalar(THREE.MathUtils.lerp(1.5, exp.maxRadius * 1.45, easeOut));
      (exp.halo.material as THREE.SpriteMaterial).opacity = 0.82 * fade;

      for (let s = 0; s < exp.smokeSprites.length; s++) {
        exp.smokeSprites[s].position
          .copy(exp.smokeDirs[s])
          .multiplyScalar(radiusNow * 0.86);
        exp.smokeSprites[s].scale.setScalar(
          exp.maxRadius * (0.28 + easeOut * 0.28) * (1 - t * 0.35),
        );
        (exp.smokeSprites[s].material as THREE.SpriteMaterial).opacity = 0.85 * fade;
      }

      if (exp.age >= exp.life) {
        this.group.remove(exp.group);
        exp.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
            (obj.material as THREE.Material).dispose();
          }
        });
        this.explosions.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    this.shieldGroup.visible = false;
    this.chargeGroup.visible = false;
    this.tkStreamGroup.visible = false;
    this.particlePool.clear();
    this.darkSmokePool.clear();
    this.impactPool.clear();

    for (const id of Array.from(this.beams.keys())) {
      this.stopDrainBeam(id);
    }
    for (const id of Array.from(this.absorbTendrils.keys())) {
      this.stopAbsorbTendrils(id);
    }
    for (const cid of Array.from(this.multiDrains.keys())) {
      this.stopAbsorbDrain(cid);
    }
    for (const [id, fx] of this.tkTargets.entries()) {
      this.group.remove(fx.ring, fx.aura);
      (fx.ring.material as THREE.Material).dispose();
      (fx.aura.material as THREE.Material).dispose();
      this.tkTargets.delete(id);
    }

    for (const b of this.bolts) {
      this.group.remove(b.group);
      this.group.remove(b.trail.mesh);
      b.trail.dispose();
      (b.core.material as THREE.Material).dispose();
      (b.halo.material as THREE.Material).dispose();
      (b.smokeAura.material as THREE.Material).dispose();
    }
    this.bolts.length = 0;

    for (const exp of this.explosions) {
      this.group.remove(exp.group);
      exp.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
          (obj.material as THREE.Material).dispose();
        }
      });
    }
    this.explosions.length = 0;

    for (const p of this.flightMistPool) {
      p.active = false;
      p.sprite.visible = false;
    }
    for (const p of this.smokePool) {
      p.active = false;
      p.sprite.visible = false;
    }
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.darkSmokePool.dispose();
    this.impactPool.dispose();
    this.tkMainBeam.dispose();
    this.tkLightningBeam.dispose();
    (this.tkUpperOrb.material as THREE.Material).dispose();
    (this.tkLowerOrb.material as THREE.Material).dispose();
    (this.shieldCoreGlow.material as THREE.Material).dispose();
    for (const p of this.flightMistPool) (p.sprite.material as THREE.Material).dispose();
    for (const p of this.smokePool) (p.sprite.material as THREE.Material).dispose();
    for (const sp of this.shieldSprites) (sp.material as THREE.Material).dispose();
    for (const r of this.shieldRings) (r.material as THREE.Material).dispose();
    (this.chargeSphere.material as THREE.Material).dispose();
    (this.chargeRing.material as THREE.Material).dispose();
    this.unitSphereGeo.dispose();
    this.boltGeo.dispose();
    this.ringGeo.dispose();
    this.beamCylGeo.dispose();
  }
}
