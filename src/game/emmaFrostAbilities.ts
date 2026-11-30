import * as THREE from 'three';
import { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

const softPsychicTexCache = new Map<string, THREE.CanvasTexture>();
let cachedWhiteBurstTex: THREE.CanvasTexture | null = null;
let cachedTelepathicWaveTex: THREE.CanvasTexture | null = null;

function createSoftPsychicTex(rgbaCore: string, rgbaEdge: string): THREE.CanvasTexture {
  const key = `${rgbaCore}|${rgbaEdge}`;
  const cached = softPsychicTexCache.get(key);
  if (cached) return cached;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 2, half, half, half);
  g.addColorStop(0, rgbaCore);
  g.addColorStop(0.45, rgbaEdge);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  softPsychicTexCache.set(key, tex);
  return tex;
}

/**
 * Crisp white comic/cartoon starburst impact ("💥" shape in crisp icy-white)
 * displayed around a target's head on Mental Attack impact.
 */
function createWhiteCartoonExplosionTex(): THREE.CanvasTexture {
  if (cachedWhiteBurstTex) return cachedWhiteBurstTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 56);
  bg.addColorStop(0, 'rgba(255,255,255,0.95)');
  bg.addColorStop(0.55, 'rgba(220,245,255,0.45)');
  bg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const spikes = 12;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 54 : 24 + (i % 4) * 3;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#C9EDFF';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedWhiteBurstTex = tex;
  return tex;
}

/**
 * Circular rippling light-blue / white telepathic wave ring texture.
 */
function createTelepathicWaveRingTex(): THREE.CanvasTexture {
  if (cachedTelepathicWaveTex) return cachedTelepathicWaveTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const g = ctx.createRadialGradient(cx, cy, 18, cx, cy, 62);
  g.addColorStop(0.0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(175,232,255,0.18)');
  g.addColorStop(0.76, 'rgba(225,248,255,0.92)');
  g.addColorStop(0.88, 'rgba(255,255,255,0.98)');
  g.addColorStop(0.96, 'rgba(155,224,255,0.35)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedTelepathicWaveTex = tex;
  return tex;
}

interface MentalWindBolt {
  sprite: THREE.Sprite;
  trail: RobloxTrail;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetPos: THREE.Vector3;
  targetId: string | null;
  age: number;
  maxAge: number;
  emitAccum: number;
  onArrive: () => void;
}

interface HeadStarburst {
  sprite: THREE.Sprite;
  age: number;
  life: number;
}

interface DiamondProjectile {
  mesh: THREE.Mesh;
  halo: THREE.Sprite;
  trail: RobloxTrail;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  emitAccum: number;
  hitIds: Set<string>;
}

interface TelepathicWaveRing {
  sprite: THREE.Sprite;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  emitAccum: number;
}

/**
 * Generates 3-4 delicate expanding white / light-blue circular psychic rings
 * emanating from Emma Frost's forehead during her refined idle pose.
 */
export class EmmaIdleForeheadRings {
  public readonly group = new THREE.Group();
  private readonly ringGeo = new THREE.RingGeometry(0.76, 1.0, 28);
  private readonly rings: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    life: number;
    origin: THREE.Vector3;
    dir: THREE.Vector3;
    active: boolean;
  }> = [];
  private emitTimer = 0.25;
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _zAxis = new THREE.Vector3(0, 0, 1);

  constructor(ringCount = 4) {
    for (let i = 0; i < ringCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(i % 2 === 0 ? 0xeef9ff : 0x9ee2ff).multiplyScalar(1.65),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({
        mesh,
        mat,
        age: 0,
        life: 1.55,
        origin: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, -1),
        active: false,
      });
    }
  }

  public update(
    dt: number,
    active: boolean,
    foreheadPos: THREE.Vector3,
    foreheadForward: THREE.Vector3,
  ): void {
    const safeDt = Math.min(dt, 0.05);

    if (active) {
      this.emitTimer -= safeDt;
      if (this.emitTimer <= 0) {
        this.emitTimer = 0.42;
        for (let i = 0; i < this.rings.length; i++) {
          const r = this.rings[i];
          if (!r.active) {
            r.active = true;
            r.age = 0;
            r.origin.copy(foreheadPos);
            r.dir.copy(foreheadForward).normalize();
            r.mesh.visible = true;
            break;
          }
        }
      }
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += safeDt;
      const t = r.age / r.life;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }

      r.mesh.position.copy(r.origin).addScaledVector(r.dir, t * 0.42);
      this._tmpQuat.setFromUnitVectors(this._zAxis, r.dir);
      r.mesh.quaternion.copy(this._tmpQuat);

      const radius = THREE.MathUtils.lerp(0.06, 0.36, 1 - Math.pow(1 - t, 2));
      r.mesh.scale.setScalar(radius);

      const envelope = Math.sin(t * Math.PI);
      r.mat.opacity = envelope * (active ? 0.56 : 0.28);
    }
  }

  public clear(): void {
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clear();
    this.ringGeo.dispose();
    for (const r of this.rings) {
      r.mat.dispose();
    }
  }
}

export class EmmaFrostVfxSystem {
  public readonly group = new THREE.Group();

  private readonly psychicWispTex: THREE.CanvasTexture;
  private readonly whiteBurstTex: THREE.CanvasTexture;
  private readonly waveRingTex: THREE.CanvasTexture;

  private readonly diamondGeo = new THREE.OctahedronGeometry(0.18, 0);

  private readonly particlePool = new RobloxParticlePool(180, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(10, 14);

  // Mind Control connecting psychic RobloxBeams between Emma forehead & target head
  private readonly mcBeamGroup = new THREE.Group();
  private readonly mcBeamMain: RobloxBeam;
  private readonly mcBeamPsi: RobloxBeam;
  private readonly mcOriginFlare: THREE.Sprite;
  private readonly mcTargetFlare: THREE.Sprite;
  private mcBeamActive = false;
  private mcEmitAccum = 0;
  private time = 0;

  private readonly mentalBolts: MentalWindBolt[] = [];
  private readonly starbursts: HeadStarburst[] = [];
  private readonly diamondProjectiles: DiamondProjectile[] = [];
  private readonly waveRings: TelepathicWaveRing[] = [];

  private readonly _tmpVec = new THREE.Vector3();
  private readonly _tmpDir = new THREE.Vector3();
  private readonly _tmpCtrl0 = new THREE.Vector3();
  private readonly _tmpCtrl1 = new THREE.Vector3();
  private readonly _tmpSpawnPos = new THREE.Vector3();
  private readonly _tmpSpawnVel = new THREE.Vector3();
  private readonly _tmpEuler = new THREE.Euler();

  constructor() {
    this.psychicWispTex = createSoftPsychicTex(
      'rgba(255,255,255,0.96)',
      'rgba(170,228,255,0.52)',
    );
    this.whiteBurstTex = createWhiteCartoonExplosionTex();
    this.waveRingTex = createTelepathicWaveRingTex();

    this.group.add(this.particlePool.mesh, this.impactPool.group);

    this.mcBeamMain = new RobloxBeam({
      texture: 'energy',
      color0: '#FFFFFF',
      color1: '#9CE4FF',
      width0: 0.085,
      width1: 0.14,
      glow: 2.25,
      opacity: 0.95,
      segments: 16,
      textureSpeed: 4.8,
      textureRepeat: 2.6,
    });
    this.mcBeamPsi = new RobloxBeam({
      texture: 'lightning',
      color0: '#E6F8FF',
      color1: '#6AD8FF',
      width0: 0.16,
      width1: 0.22,
      glow: 1.85,
      opacity: 0.72,
      segments: 16,
      textureSpeed: 6.4,
      textureRepeat: 2.2,
    });

    this.mcOriginFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.psychicWispTex,
        color: new THREE.Color(0xe6f8ff).multiplyScalar(1.85),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mcOriginFlare.scale.setScalar(0.45);

    this.mcTargetFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.psychicWispTex,
        color: new THREE.Color(0xbceeff).multiplyScalar(1.95),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mcTargetFlare.scale.setScalar(0.75);

    this.mcBeamGroup.add(
      this.mcBeamMain.mesh,
      this.mcBeamPsi.mesh,
      this.mcOriginFlare,
      this.mcTargetFlare,
    );
    this.mcBeamGroup.visible = false;
    this.group.add(this.mcBeamGroup);
  }

  public setMindControlBeam(
    active: boolean,
    fromForeheadPos?: THREE.Vector3,
    toTargetHeadPos?: THREE.Vector3,
  ): void {
    this.mcBeamActive = active;
    this.mcBeamGroup.visible = active;
    if (!active || !fromForeheadPos || !toTargetHeadPos) {
      this.mcEmitAccum = 0;
      return;
    }

    const pulse = 1 + Math.sin(this.time * 24) * 0.14;
    this.mcOriginFlare.position.copy(fromForeheadPos);
    this.mcOriginFlare.scale.setScalar(0.45 * pulse);

    this.mcTargetFlare.position.copy(toTargetHeadPos);
    this.mcTargetFlare.scale.setScalar(0.78 * pulse);

    // Subtle psychic wave arc between Emma's forehead and target head
    this._tmpCtrl0.lerpVectors(fromForeheadPos, toTargetHeadPos, 0.33);
    this._tmpCtrl0.y += 0.28 + Math.sin(this.time * 7) * 0.12;
    this._tmpCtrl0.x += Math.cos(this.time * 5.2) * 0.14;

    this._tmpCtrl1.lerpVectors(fromForeheadPos, toTargetHeadPos, 0.67);
    this._tmpCtrl1.y += 0.22 + Math.cos(this.time * 6.5) * 0.12;
    this._tmpCtrl1.z += Math.sin(this.time * 5.8) * 0.14;

    this.mcBeamMain.updatePoints(
      fromForeheadPos,
      toTargetHeadPos,
      0.016,
      this._tmpCtrl0,
      this._tmpCtrl1,
      0.03,
    );
    this.mcBeamPsi.updatePoints(
      fromForeheadPos,
      toTargetHeadPos,
      0.016,
      this._tmpCtrl0,
      this._tmpCtrl1,
      0.09,
    );

    this.mcEmitAccum += 0.016 * 22;
    while (this.mcEmitAccum >= 1) {
      this.mcEmitAccum -= 1;
      const frac = Math.random();
      this._tmpSpawnPos.lerpVectors(fromForeheadPos, toTargetHeadPos, frac);
      this._tmpSpawnPos.y += Math.sin(frac * Math.PI) * 0.25 + (Math.random() - 0.5) * 0.18;
      this._tmpSpawnVel.set(
        (Math.random() - 0.5) * 0.9,
        0.5 + Math.random() * 0.8,
        (Math.random() - 0.5) * 0.9,
      );
      this.particlePool.emit({
        sprite: Math.random() > 0.4 ? 'diamond' : 'spark',
        pos: this._tmpSpawnPos,
        vel: this._tmpSpawnVel,
        life: 0.32 + Math.random() * 0.16,
        sizeStart: 0.2,
        sizeEnd: 0.03,
        colorStart: '#FFFFFF',
        colorEnd: '#8BE2FF',
        glow: 1.95,
        opacityStart: 0.92,
      });
    }
  }

  public spawnMentalAttack(
    foreheadPos: THREE.Vector3,
    targetHeadPos: THREE.Vector3,
    targetId: string | null,
    onArrive: () => void,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: this.psychicWispTex,
      color: new THREE.Color(0xffffff).multiplyScalar(1.8),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.95,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(foreheadPos);
    sp.scale.set(0.72, 0.38, 1);
    this.group.add(sp);

    const trail = new RobloxTrail({
      maxPoints: 16,
      width: 0.34,
      colorStart: '#FFFFFF',
      colorEnd: '#8CE2FF',
      glow: 2.05,
      opacity: 0.9,
      lifetime: 0.22,
      texture: 'energy',
    });
    trail.reset(foreheadPos);
    this.group.add(trail.mesh);

    const dir = this._tmpDir.copy(targetHeadPos).sub(foreheadPos);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    else dir.normalize();

    this.mentalBolts.push({
      sprite: sp,
      trail,
      pos: foreheadPos.clone(),
      vel: dir.clone().multiplyScalar(32),
      targetPos: targetHeadPos.clone(),
      targetId,
      age: 0,
      maxAge: 0.65,
      emitAccum: 0,
      onArrive,
    });
  }

  public spawnMentalHeadExplosion(headPos: THREE.Vector3): void {
    const mat = new THREE.SpriteMaterial({
      map: this.whiteBurstTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      opacity: 1,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(headPos);
    sp.scale.setScalar(1.35);
    this.group.add(sp);
    this.starbursts.push({
      sprite: sp,
      age: 0,
      life: 0.38,
    });

    this.impactPool.spawnShockRing(headPos, '#BCEEFF', 0.35, 2.15, 0.85, 0.3, 2.05);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 2.8 + Math.random() * 3.2;
      this._tmpSpawnVel.set(Math.cos(a) * spd, (Math.random() - 0.3) * 2.4, Math.sin(a) * spd);
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'starburst' : 'diamond',
        pos: headPos,
        vel: this._tmpSpawnVel,
        life: 0.28 + Math.random() * 0.14,
        sizeStart: 0.32,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: '#9AE4FF',
        glow: 2.1,
        velocityStretch: 0.05,
      });
    }
  }

  public spawnDiamondProjectile(
    origin: THREE.Vector3,
    targetPoint: THREE.Vector3,
  ): void {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xeaf8ff,
      roughness: 0.06,
      metalness: 0.65,
      emissive: 0x8cd6ff,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.94,
    });
    const mesh = new THREE.Mesh(this.diamondGeo, mat);
    mesh.position.copy(origin);
    mesh.scale.set(0.75, 1.45, 0.75);

    const haloMat = new THREE.SpriteMaterial({
      map: this.psychicWispTex,
      color: new THREE.Color(0xd9f4ff).multiplyScalar(1.85),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.75,
      toneMapped: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(0.66);
    mesh.add(halo);
    this.group.add(mesh);

    const trail = new RobloxTrail({
      maxPoints: 18,
      width: 0.32,
      colorStart: '#FFFFFF',
      colorEnd: '#7FD4FF',
      glow: 1.95,
      opacity: 0.88,
      lifetime: 0.25,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(trail.mesh);

    const dir = this._tmpDir.copy(targetPoint).sub(origin);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    else dir.normalize();

    this.diamondProjectiles.push({
      mesh,
      halo,
      trail,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(28),
      age: 0,
      maxAge: 1.6,
      emitAccum: 0,
      hitIds: new Set(),
    });
  }

  private spawnCrystalBurst(pos: THREE.Vector3): void {
    this.impactPool.spawnShockRing(pos, '#AEE8FF', 0.35, 2.35, 0.95, 0.28, 2.0);
    this._tmpEuler.set(Math.random() * 0.6, Math.random() * Math.PI, Math.random() * 0.6);
    this.impactPool.spawnSlash(pos, this._tmpEuler, '#D9F4FF', 0.45, 1.5, 0.22, 11, 1.9);

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 3.2 + Math.random() * 4.4;
      this._tmpSpawnVel.set(
        Math.cos(a) * spd,
        1.6 + Math.random() * 3.4,
        Math.sin(a) * spd,
      );
      this.particlePool.emit({
        sprite: i % 3 === 0 ? 'diamond' : 'shard',
        pos,
        vel: this._tmpSpawnVel,
        accel: this._tmpVec.set(0, -10.5, 0),
        life: 0.36 + Math.random() * 0.16,
        sizeStart: 0.28 + Math.random() * 0.12,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: '#7FD4FF',
        glow: 1.95,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }
  }

  public spawnTelepathicWaveRing(
    foreheadPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
  ): void {
    const dir = this._tmpDir.copy(forwardDir).normalize();
    this.impactPool.spawnShockRing(foreheadPos, '#BCEEFF', 0.35, 2.8, 0.85, 0.42, 2.05, dir);

    const mat = new THREE.SpriteMaterial({
      map: this.waveRingTex,
      color: new THREE.Color(0xdff6ff).multiplyScalar(1.75),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.92,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(foreheadPos);
    sp.scale.setScalar(0.45);
    this.group.add(sp);

    this.waveRings.push({
      sprite: sp,
      pos: foreheadPos.clone(),
      vel: dir.clone().multiplyScalar(9.8),
      age: 0,
      life: 0.78,
      emitAccum: 0,
    });
  }

  public update(
    dt: number,
    targets: ReadonlyArray<CombatTargetProbe>,
    onDiamondHit: (targetId: string, hitDir: THREE.Vector3) => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);

    if (this.mcBeamActive) {
      this.mcBeamMain.setOpacity(0.86 + Math.sin(this.time * 18) * 0.12);
    }

    // 1. Mental Attack wind bolts
    for (let i = this.mentalBolts.length - 1; i >= 0; i--) {
      const b = this.mentalBolts[i];
      b.age += safeDt;
      const stepDist = b.vel.length() * safeDt;
      this._tmpVec.copy(b.targetPos).sub(b.pos);
      const dist = this._tmpVec.length();

      if (dist <= stepDist + 0.28 || b.age >= b.maxAge) {
        b.onArrive();
        this.group.remove(b.sprite);
        (b.sprite.material as THREE.Material).dispose();
        this.group.remove(b.trail.mesh);
        b.trail.dispose();
        this.mentalBolts.splice(i, 1);
      } else {
        this._tmpVec.normalize();
        b.pos.addScaledVector(this._tmpVec, stepDist);
        b.sprite.position.copy(b.pos);
        const wisp = 1 + Math.sin(this.time * 28 + i) * 0.14;
        b.sprite.scale.set(0.72 * wisp, 0.36 * wisp, 1);
        b.trail.update(safeDt, true, b.pos);

        b.emitAccum += safeDt * 28;
        while (b.emitAccum >= 1) {
          b.emitAccum -= 1;
          this._tmpSpawnVel.set(
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
          );
          this.particlePool.emit({
            sprite: 'spark',
            pos: b.pos,
            vel: this._tmpSpawnVel,
            life: 0.22,
            sizeStart: 0.2,
            sizeEnd: 0.03,
            colorStart: '#FFFFFF',
            colorEnd: '#9AE4FF',
            glow: 2.0,
          });
        }
      }
    }

    // 2. White cartoon starburst head explosions
    for (let i = this.starbursts.length - 1; i >= 0; i--) {
      const sb = this.starbursts[i];
      sb.age += safeDt;
      const t = THREE.MathUtils.clamp(sb.age / sb.life, 0, 1);
      const scale =
        t < 0.25
          ? THREE.MathUtils.lerp(0.45, 1.52, t / 0.25)
          : THREE.MathUtils.lerp(1.52, 1.9, (t - 0.25) / 0.75);
      sb.sprite.scale.setScalar(scale);
      const mat = sb.sprite.material as THREE.SpriteMaterial;
      mat.opacity = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65;
      mat.rotation = t * 0.5;
      if (sb.age >= sb.life) {
        this.group.remove(sb.sprite);
        mat.dispose();
        this.starbursts.splice(i, 1);
      }
    }

    // 3. Diamond Form crystal projectiles
    for (let i = this.diamondProjectiles.length - 1; i >= 0; i--) {
      const dp = this.diamondProjectiles[i];
      dp.age += safeDt;
      dp.pos.addScaledVector(dp.vel, safeDt);
      dp.mesh.position.copy(dp.pos);
      dp.mesh.rotation.x += safeDt * 12;
      dp.mesh.rotation.y += safeDt * 15;
      dp.trail.update(safeDt, true, dp.pos);

      dp.emitAccum += safeDt * 24;
      while (dp.emitAccum >= 1) {
        dp.emitAccum -= 1;
        this._tmpSpawnVel.set(
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 1.2,
        );
        this.particlePool.emit({
          sprite: 'diamond',
          pos: dp.pos,
          vel: this._tmpSpawnVel,
          life: 0.24,
          sizeStart: 0.18,
          sizeEnd: 0.02,
          colorStart: '#FFFFFF',
          colorEnd: '#8CD6FF',
          glow: 1.9,
        });
      }

      let done = dp.age >= dp.maxAge || dp.pos.y <= 0.08;
      if (!done) {
        for (let k = 0; k < targets.length; k++) {
          const trg = targets[k];
          if (dp.hitIds.has(trg.id)) continue;
          const dx = dp.pos.x - trg.position.x;
          const dz = dp.pos.z - trg.position.z;
          const dy = dp.pos.y - (trg.position.y + trg.height * 0.56);
          const hitR = trg.radius + 0.34;
          if (dx * dx + dz * dz <= hitR * hitR && Math.abs(dy) <= trg.height * 0.65) {
            dp.hitIds.add(trg.id);
            this._tmpDir.copy(dp.vel).setY(0).normalize();
            onDiamondHit(trg.id, this._tmpDir);
            this.spawnCrystalBurst(dp.pos);
            done = true;
            break;
          }
        }
      } else if (dp.pos.y <= 0.08) {
        this.spawnCrystalBurst(dp.pos);
      }

      if (done) {
        this.group.remove(dp.mesh);
        (dp.mesh.material as THREE.Material).dispose();
        (dp.halo.material as THREE.Material).dispose();
        this.group.remove(dp.trail.mesh);
        dp.trail.dispose();
        this.diamondProjectiles.splice(i, 1);
      }
    }

    // 4. Forehead telepathic circular wave rings
    for (let i = this.waveRings.length - 1; i >= 0; i--) {
      const wr = this.waveRings[i];
      wr.age += safeDt;
      const t = THREE.MathUtils.clamp(wr.age / wr.life, 0, 1);
      wr.pos.addScaledVector(wr.vel, safeDt);
      wr.sprite.position.copy(wr.pos);
      wr.sprite.scale.setScalar(THREE.MathUtils.lerp(0.45, 3.25, t));
      const mat = wr.sprite.material as THREE.SpriteMaterial;
      mat.opacity = Math.sin(t * Math.PI) * 0.78;

      wr.emitAccum += safeDt * 18;
      while (wr.emitAccum >= 1) {
        wr.emitAccum -= 1;
        const ang = Math.random() * Math.PI * 2;
        const rad = THREE.MathUtils.lerp(0.25, 1.35, t);
        this._tmpSpawnPos.set(
          wr.pos.x + Math.cos(ang) * rad * 0.5,
          wr.pos.y + Math.sin(ang) * rad * 0.5,
          wr.pos.z,
        );
        this._tmpSpawnVel.set(0, 0.35, 0);
        this.particlePool.emit({
          sprite: Math.random() > 0.5 ? 'rune' : 'diamond',
          pos: this._tmpSpawnPos,
          vel: this._tmpSpawnVel,
          life: 0.25,
          sizeStart: 0.22,
          sizeEnd: 0.04,
          colorStart: '#FFFFFF',
          colorEnd: '#9AE4FF',
          glow: 1.8,
        });
      }

      if (wr.age >= wr.life) {
        this.group.remove(wr.sprite);
        mat.dispose();
        this.waveRings.splice(i, 1);
      }
    }
  }

  public clearActiveEffects(): void {
    this.setMindControlBeam(false);
    this.particlePool.clear();
    this.impactPool.clear();

    for (const b of this.mentalBolts) {
      this.group.remove(b.sprite);
      (b.sprite.material as THREE.Material).dispose();
      this.group.remove(b.trail.mesh);
      b.trail.dispose();
    }
    this.mentalBolts.length = 0;

    for (const sb of this.starbursts) {
      this.group.remove(sb.sprite);
      (sb.sprite.material as THREE.Material).dispose();
    }
    this.starbursts.length = 0;

    for (const dp of this.diamondProjectiles) {
      this.group.remove(dp.mesh);
      (dp.mesh.material as THREE.Material).dispose();
      (dp.halo.material as THREE.Material).dispose();
      this.group.remove(dp.trail.mesh);
      dp.trail.dispose();
    }
    this.diamondProjectiles.length = 0;

    for (const wr of this.waveRings) {
      this.group.remove(wr.sprite);
      (wr.sprite.material as THREE.Material).dispose();
    }
    this.waveRings.length = 0;
  }

  public dispose(): void {
    this.clearActiveEffects();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.mcBeamMain.dispose();
    this.mcBeamPsi.dispose();
    (this.mcOriginFlare.material as THREE.Material).dispose();
    (this.mcTargetFlare.material as THREE.Material).dispose();
    this.diamondGeo.dispose();
  }
}
