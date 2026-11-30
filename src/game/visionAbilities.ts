import * as THREE from 'three';
import { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

let cachedGoldGlowTex: THREE.CanvasTexture | null = null;

function createGoldGlowTexture(): THREE.CanvasTexture {
  if (cachedGoldGlowTex) return cachedGoldGlowTex;
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - half, y - half) / (size * 0.48);
      if (d > 1) continue;
      if (d < 0.25) ctx.fillStyle = 'rgba(255, 252, 224, 1.0)';
      else if (d < 0.52) ctx.fillStyle = 'rgba(255, 222, 72, 0.88)';
      else if (d < 0.8) ctx.fillStyle = 'rgba(245, 168, 22, 0.36)';
      else ctx.fillStyle = 'rgba(180, 108, 0, 0.14)';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedGoldGlowTex = tex;
  return tex;
}

interface GoldBolt {
  group: THREE.Group;
  trail: RobloxTrail;
  shell: THREE.Mesh;
  ring: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  sparkAccum: number;
}

interface SmallGoldBolt {
  group: THREE.Group;
  trail: RobloxTrail;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

export class VisionVfxSystem {
  public readonly group = new THREE.Group();

  private readonly glowTex: THREE.CanvasTexture;
  private readonly particlePool = new RobloxParticlePool(240, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(10, 14);

  // Mind Stone Continuous Solar Laser (Dual HDR RobloxBeams)
  private laserActive = false;
  private readonly laserGroup = new THREE.Group();
  private readonly laserCoreBeam: RobloxBeam;
  private readonly laserArcBeam: RobloxBeam;
  private readonly laserImpactFlare: THREE.Sprite;
  private readonly laserOriginFlare: THREE.Sprite;
  private laserDamageTimer = 0;
  private laserSparkAccum = 0;

  // Mind Stone Explosive Bolt Charge-up
  private boltChargeActive = false;
  private boltChargeProgress = 0;
  private readonly chargeGroup = new THREE.Group();
  private readonly chargeCore: THREE.Mesh;
  private readonly chargeRingA: THREE.Mesh;
  private readonly chargeRingB: THREE.Mesh;
  private readonly chargeFlare: THREE.Sprite;
  private chargeSparkAccum = 0;

  // Mind Stone Explosive Bolts & Subtle Small Bolts
  private readonly bolts: GoldBolt[] = [];
  private readonly smallBolts: SmallGoldBolt[] = [];
  private readonly boltCoreGeo = new THREE.SphereGeometry(0.28, 12, 12);
  private readonly boltShellGeo = new THREE.SphereGeometry(0.46, 12, 12);
  private readonly boltRingGeo = new THREE.TorusGeometry(0.58, 0.032, 8, 24);
  private readonly smallCoreGeo = new THREE.SphereGeometry(0.105, 8, 8);
  private readonly smallHaloGeo = new THREE.SphereGeometry(0.18, 8, 8);
  private animTime = 0;

  private readonly _dir = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();
  private readonly _tmpFwd = new THREE.Vector3();
  private readonly _tmpDetPos = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpAccel = new THREE.Vector3(0, -8, 0);
  private readonly _tmpEuler = new THREE.Euler();

  constructor() {
    this.glowTex = createGoldGlowTexture();
    this.group.add(this.particlePool.mesh, this.impactPool.group);

    this.laserCoreBeam = new RobloxBeam({
      texture: 'energy',
      color0: '#FFFBE0',
      color1: '#FFD426',
      width0: 0.24,
      width1: 0.34,
      glow: 2.35,
      opacity: 0.98,
      segments: 14,
      textureSpeed: 9.0,
      textureRepeat: 3.0,
      crossed: true,
    });
    this.laserArcBeam = new RobloxBeam({
      texture: 'lightning',
      color0: '#FFE87A',
      color1: '#FFA81A',
      width0: 0.44,
      width1: 0.62,
      glow: 1.9,
      opacity: 0.72,
      segments: 14,
      textureSpeed: 12.0,
      textureRepeat: 2.4,
      crossed: true,
    });

    this.laserOriginFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.laserOriginFlare.scale.setScalar(0.62);

    this.laserImpactFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.laserImpactFlare.scale.setScalar(1.35);

    this.laserGroup.add(
      this.laserCoreBeam.mesh,
      this.laserArcBeam.mesh,
      this.laserOriginFlare,
      this.laserImpactFlare,
    );
    this.laserGroup.visible = false;
    this.group.add(this.laserGroup);

    // Explosive Bolt Charge-up at Mind Stone
    this.chargeCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 12),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xfff8c6).multiplyScalar(1.6),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeRingA = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.025, 8, 24),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffd842).multiplyScalar(1.5),
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeRingB = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.02, 8, 24),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffe985).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeGroup.add(
      this.chargeCore,
      this.chargeRingA,
      this.chargeRingB,
      this.chargeFlare,
    );
    this.chargeGroup.visible = false;
    this.group.add(this.chargeGroup);
  }

  public setLaserActive(active: boolean): void {
    this.laserActive = active;
    this.laserGroup.visible = active;
    if (active) {
      this.laserDamageTimer = 0.22;
      this.laserSparkAccum = 0.04;
    }
  }

  public setBoltCharging(active: boolean, progress = 0): void {
    this.boltChargeActive = active;
    this.boltChargeProgress = THREE.MathUtils.clamp(progress, 0, 1);
    this.chargeGroup.visible = active;
  }

  public spawnMindBolt(origin: THREE.Vector3, targetPoint: THREE.Vector3): void {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      this.boltCoreGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xfff8ce).multiplyScalar(1.8),
        toneMapped: false,
      }),
    );
    g.add(core);

    const shell = new THREE.Mesh(
      this.boltShellGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffce2e).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    g.add(shell);

    const ring = new THREE.Mesh(
      this.boltRingGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffe97a).multiplyScalar(1.5),
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    g.add(ring);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    glow.scale.setScalar(2.15);
    g.add(glow);

    g.position.copy(origin);
    g.lookAt(targetPoint);

    const trail = new RobloxTrail({
      maxPoints: 16,
      width: 0.58,
      colorStart: '#FFF9D6',
      colorEnd: '#FFA81A',
      glow: 2.1,
      opacity: 0.92,
      lifetime: 0.26,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(g, trail.mesh);

    const dir = this._dir.copy(targetPoint).sub(origin);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();

    this.particlePool.emit({
      sprite: 'starburst',
      pos: origin,
      colorStart: '#FFFBE0',
      colorEnd: '#FFD426',
      glow: 2.2,
      sizeStart: 0.95,
      sizeEnd: 0.12,
      life: 0.2,
    });

    this.bolts.push({
      group: g,
      trail,
      shell,
      ring,
      pos: origin.clone(),
      vel: dir.multiplyScalar(38),
      age: 0,
      maxAge: 1.45,
      sparkAccum: 0,
    });
  }

  public spawnSmallMindBolt(origin: THREE.Vector3, targetPoint: THREE.Vector3): void {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      this.smallCoreGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xfff8d4).multiplyScalar(1.75),
        toneMapped: false,
      }),
    );
    const halo = new THREE.Mesh(
      this.smallHaloGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffd238).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const flare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    flare.scale.setScalar(0.65);
    g.add(core, halo, flare);
    g.position.copy(origin);

    const trail = new RobloxTrail({
      maxPoints: 12,
      width: 0.24,
      colorStart: '#FFF9D6',
      colorEnd: '#FFB81C',
      glow: 1.95,
      opacity: 0.88,
      lifetime: 0.18,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(g, trail.mesh);

    const dir = this._dir.copy(targetPoint).sub(origin);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();

    this.smallBolts.push({
      group: g,
      trail,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(42),
      age: 0,
      maxAge: 1.25,
    });
  }

  private spawnBurst(pos: THREE.Vector3, scale = 1): void {
    const isHeavy = scale > 1.4;
    this._tmpPos.set(pos.x, Math.max(0.12, pos.y), pos.z);
    this.impactPool.spawnShockRing(
      this._tmpPos,
      '#FFD842',
      0.35 * scale,
      2.6 * scale,
      1.2 * scale,
      isHeavy ? 0.42 : 0.26,
      2.1,
    );
    this.impactPool.spawnShockRing(
      this._tmpPos,
      '#FFFCE0',
      0.22 * scale,
      1.6 * scale,
      1.6 * scale,
      0.24,
      2.3,
    );
    if (isHeavy) {
      this._tmpEuler.set(0, Math.random() * Math.PI * 2, 0.16);
      this.impactPool.spawnSlash(this._tmpPos, this._tmpEuler, '#FFE066', 0.9, 3.8, 0.28, 9, 2.0);
    }

    this.particlePool.emit({
      sprite: 'starburst',
      pos: this._tmpPos,
      colorStart: '#FFFFFF',
      colorEnd: '#FFD426',
      glow: 2.4,
      sizeStart: 1.55 * scale,
      sizeEnd: 0.18 * scale,
      life: isHeavy ? 0.28 : 0.18,
    });

    const n = isHeavy ? 18 : 8;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const spd = (3.5 + Math.random() * 6.5) * Math.min(1.6, scale);
      this._tmpVel.set(Math.cos(ang) * spd, 1.5 + Math.random() * 4.8, Math.sin(ang) * spd);
      this.particlePool.emit({
        sprite: i % 3 === 0 ? 'diamond' : 'spark',
        pos: this._tmpPos,
        vel: this._tmpVel,
        accel: this._tmpAccel,
        colorStart: '#FFFBE0',
        colorEnd: '#FFAE19',
        glow: 2.1,
        sizeStart: isHeavy ? 0.38 : 0.22,
        sizeEnd: 0.04,
        life: 0.28 + Math.random() * 0.2,
        drag: 2.6,
        velocityStretch: 0.09,
      });
    }
  }

  public update(
    dt: number,
    mindStoneWorldPos: THREE.Vector3,
    laserEndPoint: THREE.Vector3,
    targets: ReadonlyArray<CombatTargetProbe>,
    callbacks: {
      onLaserHitTarget?: (targetId: string, dir: THREE.Vector3, damage: number) => void;
      onBoltHitTarget?: (targetId: string, dir: THREE.Vector3, damage: number) => void;
      onExplosiveBoltDetonate?: (impactPos: THREE.Vector3, forwardDir: THREE.Vector3) => void;
    },
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.animTime += safeDt;

    // 0. Mind Stone Bolt Charge-up
    if (this.boltChargeActive) {
      const p = this.boltChargeProgress;
      const pulse = 1 + Math.sin(this.animTime * 36) * 0.14;
      const grow = 0.35 + p * 1.15;
      this.chargeGroup.position.copy(mindStoneWorldPos);
      this.chargeCore.scale.setScalar(grow * pulse);
      this.chargeRingA.scale.setScalar(1.35 - p * 0.35);
      this.chargeRingA.rotation.set(this.animTime * 4.5, this.animTime * 3.2, 0);
      this.chargeRingB.scale.setScalar(1.55 - p * 0.5);
      this.chargeRingB.rotation.set(-this.animTime * 3.6, 0, this.animTime * 4.8);
      this.chargeFlare.scale.setScalar((0.75 + p * 1.35) * pulse);

      this.chargeSparkAccum += safeDt;
      if (this.chargeSparkAccum >= 0.05) {
        this.chargeSparkAccum = 0;
        const ang = Math.random() * Math.PI * 2;
        this._tmpPos.set(
          mindStoneWorldPos.x + Math.cos(ang) * 0.85,
          mindStoneWorldPos.y + (Math.random() - 0.5) * 0.65,
          mindStoneWorldPos.z + Math.sin(ang) * 0.85,
        );
        this._tmpVel.subVectors(mindStoneWorldPos, this._tmpPos).multiplyScalar(4.4);
        this.particlePool.emit({
          sprite: 'diamond',
          pos: this._tmpPos,
          vel: this._tmpVel,
          colorStart: '#FFFBE0',
          colorEnd: '#FFD426',
          glow: 2.1,
          sizeStart: 0.24,
          sizeEnd: 0.04,
          life: 0.2,
          drag: 1.5,
        });
      }
    }

    // 1. Mind Stone Continuous Solar Laser
    if (this.laserActive) {
      this._dir.subVectors(laserEndPoint, mindStoneWorldPos);
      const len = Math.max(0.2, this._dir.length());
      const normDir = this._mid.copy(this._dir).divideScalar(len);

      const pulse = 1 + Math.sin(this.animTime * 48) * 0.14;
      this.laserOriginFlare.position.copy(mindStoneWorldPos);
      this.laserOriginFlare.scale.setScalar(0.68 * pulse);

      this.laserImpactFlare.position.copy(laserEndPoint);
      this.laserImpactFlare.scale.setScalar(1.5 * pulse);

      this.laserCoreBeam.width0 = 0.24 * pulse;
      this.laserCoreBeam.width1 = 0.34 * pulse;
      this.laserCoreBeam.updatePoints(mindStoneWorldPos, laserEndPoint, safeDt);

      this.laserArcBeam.width0 = 0.44 * pulse;
      this.laserArcBeam.width1 = 0.64 * pulse;
      this.laserArcBeam.updatePoints(
        mindStoneWorldPos,
        laserEndPoint,
        safeDt,
        undefined,
        undefined,
        0.09,
      );

      this.laserSparkAccum += safeDt;
      if (this.laserSparkAccum >= 0.035) {
        this.laserSparkAccum = 0;
        this.particlePool.emit({
          sprite: Math.random() > 0.35 ? 'spark' : 'starburst',
          pos: laserEndPoint,
          vel: this._tmpVel.set(
            (Math.random() - 0.5) * 6.5,
            1.5 + Math.random() * 4.5,
            (Math.random() - 0.5) * 6.5,
          ),
          colorStart: '#FFFFFF',
          colorEnd: '#FFD426',
          glow: 2.25,
          sizeStart: 0.42,
          sizeEnd: 0.06,
          life: 0.22,
          drag: 2.8,
          velocityStretch: 0.08,
        });
      }

      // Periodic beam damage against NPCs intersected along laser segment
      this.laserDamageTimer += safeDt;
      if (this.laserDamageTimer >= 0.25) {
        this.laserDamageTimer -= 0.25;
        this.impactPool.spawnShockRing(laserEndPoint, '#FFD842', 0.25, 1.85, 0.9, 0.22, 2.0);
        const seg = this._dir;
        for (const t of targets) {
          const targetCenterY = t.position.y + 1.05;
          const toNpcX = t.position.x - mindStoneWorldPos.x;
          const toNpcY = targetCenterY - mindStoneWorldPos.y;
          const toNpcZ = t.position.z - mindStoneWorldPos.z;
          const proj =
            toNpcX * normDir.x + toNpcY * normDir.y + toNpcZ * normDir.z;
          if (proj < 0 || proj > len + 0.6) continue;
          const closestX = mindStoneWorldPos.x + normDir.x * proj;
          const closestY = mindStoneWorldPos.y + normDir.y * proj;
          const closestZ = mindStoneWorldPos.z + normDir.z * proj;
          const perpDist = Math.hypot(
            t.position.x - closestX,
            targetCenterY - closestY,
            t.position.z - closestZ,
          );
          if (perpDist <= 0.92) {
            this._tmpFwd.copy(seg).setY(0).normalize();
            callbacks.onLaserHitTarget?.(t.id, this._tmpFwd, 12);
          }
        }
      }
    }

    // 2. Mind Stone Explosive Bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += safeDt;
      b.pos.addScaledVector(b.vel, safeDt);
      b.group.position.copy(b.pos);
      b.trail.update(safeDt, true, b.pos);
      const pulse = 1 + Math.sin(this.animTime * 28 + i) * 0.1;
      b.shell.scale.setScalar(pulse);
      b.ring.rotation.x += safeDt * 7.5;
      b.ring.rotation.y += safeDt * 5.2;

      b.sparkAccum += safeDt;
      if (b.sparkAccum >= 0.025) {
        b.sparkAccum = 0;
        this.particlePool.emit({
          sprite: 'spark',
          pos: b.pos,
          vel: this._tmpVel.set(
            (Math.random() - 0.5) * 2.5,
            (Math.random() - 0.5) * 2.5,
            (Math.random() - 0.5) * 2.5,
          ),
          colorStart: '#FFFBE0',
          colorEnd: '#FFD426',
          glow: 2.0,
          sizeStart: 0.28,
          sizeEnd: 0.04,
          life: 0.18,
          drag: 3.2,
        });
      }

      let hitId: string | null = null;
      for (const t of targets) {
        const d = Math.hypot(
          b.pos.x - t.position.x,
          b.pos.y - (t.position.y + 1.0),
          b.pos.z - t.position.z,
        );
        if (d <= 1.08) {
          hitId = t.id;
          break;
        }
      }

      if (hitId || b.pos.y <= 0.2 || b.age >= b.maxAge) {
        const detPos = this._tmpDetPos.copy(b.pos);
        if (detPos.y < 0.15) detPos.y = 0.15;
        const fwd = this._tmpFwd.copy(b.vel).setY(0);
        if (fwd.lengthSq() > 0.0001) fwd.normalize();
        else fwd.set(0, 0, -1);

        callbacks.onExplosiveBoltDetonate?.(detPos, fwd);
        if (!callbacks.onExplosiveBoltDetonate && hitId) {
          callbacks.onBoltHitTarget?.(hitId, fwd, 40);
        }
        this.spawnBurst(detPos, 2.35);
        this.disposeBolt(b);
        this.bolts.splice(i, 1);
      }
    }

    // 2b. Small Subtle Mind Stone Bolts
    for (let i = this.smallBolts.length - 1; i >= 0; i--) {
      const sb = this.smallBolts[i];
      sb.age += safeDt;
      sb.pos.addScaledVector(sb.vel, safeDt);
      sb.group.position.copy(sb.pos);
      sb.trail.update(safeDt, true, sb.pos);

      let hitId: string | null = null;
      for (const t of targets) {
        const d = Math.hypot(
          sb.pos.x - t.position.x,
          sb.pos.y - (t.position.y + 1.0),
          sb.pos.z - t.position.z,
        );
        if (d <= 0.85) {
          hitId = t.id;
          break;
        }
      }

      if (hitId || sb.pos.y <= 0.14 || sb.age >= sb.maxAge) {
        const fwd = this._tmpFwd.copy(sb.vel).setY(0);
        if (fwd.lengthSq() > 0.0001) fwd.normalize();
        else fwd.set(0, 0, -1);
        if (hitId) {
          callbacks.onBoltHitTarget?.(hitId, fwd, 14);
        }
        this.spawnBurst(sb.pos, 0.72);
        this.disposeSmallBolt(sb);
        this.smallBolts.splice(i, 1);
      }
    }

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);
  }

  private disposeBolt(b: GoldBolt): void {
    this.disposeGroupMaterials(b.group);
    this.group.remove(b.trail.mesh);
    b.trail.dispose();
  }

  private disposeSmallBolt(sb: SmallGoldBolt): void {
    this.disposeGroupMaterials(sb.group);
    this.group.remove(sb.trail.mesh);
    sb.trail.dispose();
  }

  private disposeGroupMaterials(grp: THREE.Group): void {
    this.group.remove(grp);
    grp.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        (obj.material as THREE.Material).dispose();
      }
    });
  }

  public clearAll(): void {
    this.setLaserActive(false);
    this.setBoltCharging(false, 0);
    for (const b of this.bolts) this.disposeBolt(b);
    this.bolts.length = 0;
    for (const sb of this.smallBolts) this.disposeSmallBolt(sb);
    this.smallBolts.length = 0;
    this.particlePool.clear();
    this.impactPool.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.boltCoreGeo.dispose();
    this.boltShellGeo.dispose();
    this.boltRingGeo.dispose();
    this.smallCoreGeo.dispose();
    this.smallHaloGeo.dispose();
    this.laserCoreBeam.dispose();
    this.laserArcBeam.dispose();
    (this.laserOriginFlare.material as THREE.Material).dispose();
    (this.laserImpactFlare.material as THREE.Material).dispose();
    this.chargeCore.geometry.dispose();
    (this.chargeCore.material as THREE.Material).dispose();
    this.chargeRingA.geometry.dispose();
    (this.chargeRingA.material as THREE.Material).dispose();
    this.chargeRingB.geometry.dispose();
    (this.chargeRingB.material as THREE.Material).dispose();
    (this.chargeFlare.material as THREE.Material).dispose();
  }
}
