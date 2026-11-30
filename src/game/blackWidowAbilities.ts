import * as THREE from 'three';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

const HOOK_BODY_GEO = new THREE.ConeGeometry(0.078, 0.24, 4);
HOOK_BODY_GEO.rotateX(Math.PI * 0.5);

const BULLET_BOLT_GEO = new THREE.CylinderGeometry(0.032, 0.018, 1.0, 6);
BULLET_BOLT_GEO.rotateX(Math.PI * 0.5);

const TASER_ORB_GEO = new THREE.OctahedronGeometry(0.095, 0);
const GAS_RING_GEO = new THREE.RingGeometry(0.82, 1.0, 28);
GAS_RING_GEO.rotateX(-Math.PI * 0.5);

interface TransientBeam {
  beam: RobloxBeam;
  start: THREE.Vector3;
  end: THREE.Vector3;
  baseOpacity: number;
  jitterAmp: number;
  age: number;
  duration: number;
}

interface MovingProjectileFx {
  group: THREE.Group;
  trail: RobloxTrail | null;
  mats: THREE.Material[];
  start: THREE.Vector3;
  end: THREE.Vector3;
  age: number;
  duration: number;
  spinSpeed: number;
}

interface ToxicGasCloudFx {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  radius: number;
  puffAccum: number;
}

const _delta = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _tmpVel = new THREE.Vector3();
const _tmpAccel = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

export class BlackWidowVfxSystem {
  private readonly parent: THREE.Object3D;
  private readonly addPool = new RobloxParticlePool(200, THREE.AdditiveBlending, 5);
  private readonly smokePool = new RobloxParticlePool(160, THREE.NormalBlending, 4);
  private readonly impactPool = new RobloxImpactMeshPool(10, 12);

  private readonly beams: TransientBeam[] = [];
  private readonly projectiles: MovingProjectileFx[] = [];
  private readonly gasClouds: ToxicGasCloudFx[] = [];

  // Active single grapple cable + hook claw visual
  private grappleGroup: THREE.Group | null = null;
  private grappleBeam: RobloxBeam | null = null;
  private grappleHook: THREE.Mesh | null = null;
  private grappleHookMat: THREE.MeshBasicMaterial | null = null;

  constructor(parent: THREE.Object3D) {
    this.parent = parent;
    this.parent.add(this.smokePool.mesh, this.addPool.mesh, this.impactPool.group);
  }

  public setGrappleCable(
    active: boolean,
    origin?: THREE.Vector3,
    anchor?: THREE.Vector3,
  ): void {
    if (!active || !origin || !anchor) {
      if (this.grappleGroup) {
        this.grappleGroup.visible = false;
      }
      return;
    }

    if (!this.grappleGroup) {
      this.grappleGroup = new THREE.Group();
      this.grappleBeam = new RobloxBeam({
        texture: 'energy',
        color0: '#E0F2FE',
        color1: '#38BDF8',
        width0: 0.075,
        width1: 0.055,
        glow: 1.75,
        opacity: 0.96,
        segments: 8,
        textureSpeed: 7.5,
        textureRepeat: 2.0,
        crossed: true,
      });
      this.grappleHookMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x38bdf8).multiplyScalar(1.6),
        transparent: true,
        opacity: 0.98,
        toneMapped: false,
      });
      this.grappleHook = new THREE.Mesh(HOOK_BODY_GEO, this.grappleHookMat);
      this.grappleGroup.add(this.grappleBeam.mesh, this.grappleHook);
      this.parent.add(this.grappleGroup);
    }

    this.grappleGroup.visible = true;
    _delta.subVectors(anchor, origin);
    this.grappleBeam?.updatePoints(origin, anchor, 0.016);
    if (this.grappleHook) {
      this.grappleHook.position.copy(anchor);
      this.grappleHook.lookAt(anchor.x + _delta.x, anchor.y + _delta.y, anchor.z + _delta.z);
    }
  }

  public spawnGrappleImpact(pos: THREE.Vector3, isTargetHit: boolean): void {
    this.spawnRingBurst(
      pos,
      isTargetHit ? 0x38bdf8 : 0xbae6fd,
      isTargetHit ? 2.4 : 1.35,
      isTargetHit ? 10 : 6,
      0.34,
    );
  }

  public spawnOrangePistolShot(origin: THREE.Vector3, target: THREE.Vector3): void {
    _delta.subVectors(target, origin);
    const dist = Math.max(0.5, _delta.length());
    const travelDur = THREE.MathUtils.clamp(dist / 64, 0.05, 0.22);

    const beam = new RobloxBeam({
      texture: 'energy',
      color0: '#FFF3C4',
      color1: '#FF7A00',
      width0: 0.09,
      width1: 0.05,
      glow: 2.2,
      opacity: 0.85,
      segments: 8,
      textureSpeed: 12,
      textureRepeat: 2.2,
      crossed: true,
    });
    beam.updatePoints(origin, target, 0.016);
    this.parent.add(beam.mesh);
    this.beams.push({
      beam,
      start: origin.clone(),
      end: target.clone(),
      baseOpacity: 0.85,
      jitterAmp: 0,
      age: 0,
      duration: 0.09,
    });

    this.addPool.emit({
      sprite: 'starburst',
      pos: origin,
      colorStart: '#FFF9D6',
      colorEnd: '#FF7A00',
      glow: 2.25,
      sizeStart: 0.52,
      sizeEnd: 0.08,
      life: 0.11,
    });

    // Glowing visible orange gun bolt projectile flying toward target
    const group = new THREE.Group();
    group.position.copy(origin);
    group.lookAt(target);
    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff6d00).multiplyScalar(1.6),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfff3c4).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const outerBolt = new THREE.Mesh(BULLET_BOLT_GEO, outerMat);
    outerBolt.scale.set(1.6, 1.6, 0.72);
    const innerBolt = new THREE.Mesh(BULLET_BOLT_GEO, coreMat);
    innerBolt.scale.set(0.9, 0.9, 0.56);
    group.add(outerBolt, innerBolt);

    const trail = new RobloxTrail({
      maxPoints: 10,
      width: 0.2,
      colorStart: '#FFF3C4',
      colorEnd: '#FF6D00',
      glow: 2.0,
      opacity: 0.9,
      lifetime: 0.14,
      texture: 'energy',
    });
    trail.reset(origin);
    this.parent.add(group, trail.mesh);

    this.projectiles.push({
      group,
      trail,
      mats: [outerMat, coreMat],
      start: origin.clone(),
      end: target.clone(),
      age: 0,
      duration: travelDur,
      spinSpeed: 18,
    });

    this.spawnRingBurst(target, 0xff8c24, 1.05, 5, 0.2);
  }

  public spawnTaserProjectile(origin: THREE.Vector3, target: THREE.Vector3): void {
    _delta.subVectors(target, origin);
    const dist = Math.max(0.5, _delta.length());
    const travelDur = THREE.MathUtils.clamp(dist / 42, 0.06, 0.3);

    const group = new THREE.Group();
    group.position.copy(origin);
    group.lookAt(target);

    const orbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xe0f2fe).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x22d3ee).multiplyScalar(1.6),
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const coreOrb = new THREE.Mesh(TASER_ORB_GEO, orbMat);
    coreOrb.scale.setScalar(0.95);
    const haloOrb = new THREE.Mesh(TASER_ORB_GEO, haloMat);
    haloOrb.scale.setScalar(1.65);
    const tail = new THREE.Mesh(BULLET_BOLT_GEO, haloMat);
    tail.position.z = -0.26;
    tail.scale.set(1.1, 1.1, 0.52);
    group.add(coreOrb, haloOrb, tail);

    const trail = new RobloxTrail({
      maxPoints: 12,
      width: 0.28,
      colorStart: '#E0F2FE',
      colorEnd: '#0EA5E9',
      glow: 2.2,
      opacity: 0.94,
      lifetime: 0.2,
      texture: 'lightning',
    });
    trail.reset(origin);
    this.parent.add(group, trail.mesh);

    this.projectiles.push({
      group,
      trail,
      mats: [orbMat, haloMat],
      start: origin.clone(),
      end: target.clone(),
      age: 0,
      duration: travelDur,
      spinSpeed: 26,
    });
  }

  public spawnTaserImpact(pos: THREE.Vector3): void {
    this.spawnRingBurst(pos, 0x38bdf8, 2.35, 14, 0.36);
    this.spawnBodyLightningArcs(pos, 4);
  }

  public spawnBodyLightningArcs(centerPos: THREE.Vector3, boltCount = 3): void {
    for (let i = 0; i < boltCount; i++) {
      const a0 = Math.random() * Math.PI * 2;
      const a1 = a0 + 1.2 + Math.random() * 1.4;
      const rad = 0.28 + Math.random() * 0.24;
      const start = new THREE.Vector3(
        centerPos.x + Math.cos(a0) * rad,
        centerPos.y + (Math.random() - 0.5) * 0.85,
        centerPos.z + Math.sin(a0) * rad,
      );
      const end = new THREE.Vector3(
        centerPos.x + Math.cos(a1) * rad,
        centerPos.y + (Math.random() - 0.5) * 0.85,
        centerPos.z + Math.sin(a1) * rad,
      );
      const beam = new RobloxBeam({
        texture: 'lightning',
        color0: '#E0F2FE',
        color1: '#38BDF8',
        width0: 0.14,
        width1: 0.12,
        glow: 2.3,
        opacity: 0.98,
        segments: 8,
        textureSpeed: 10,
        textureRepeat: 1.8,
        crossed: true,
      });
      beam.updatePoints(start, end, 0.016, undefined, undefined, 0.12);
      this.parent.add(beam.mesh);
      this.beams.push({
        beam,
        start,
        end,
        baseOpacity: 0.98,
        jitterAmp: 0.12,
        age: 0,
        duration: 0.16,
      });
    }
  }

  public spawnToxicCanisterThrow(
    origin: THREE.Vector3,
    landingPos: THREE.Vector3,
    travelSec: number,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);

    const bodyMat = new THREE.MeshBasicMaterial({
      color: 0x16a34a,
      transparent: true,
      opacity: 0.96,
    });
    const bandMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x86efac).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.98,
      toneMapped: false,
    });
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.24, 8),
      bodyMat,
    );
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.092, 0.092, 0.075, 8),
      bandMat,
    );
    group.add(body, band);

    const trail = new RobloxTrail({
      maxPoints: 10,
      width: 0.22,
      colorStart: '#86EFAC',
      colorEnd: '#16A34A',
      glow: 1.6,
      opacity: 0.85,
      lifetime: 0.22,
      texture: 'chaos',
    });
    trail.reset(origin);
    this.parent.add(group, trail.mesh);

    this.projectiles.push({
      group,
      trail,
      mats: [bodyMat, bandMat],
      start: origin.clone(),
      end: landingPos.clone(),
      age: 0,
      duration: Math.max(0.08, travelSec),
      spinSpeed: 20,
    });
  }

  public spawnToxicGasCloud(
    pos: THREE.Vector3,
    durationSec = 3.0,
    radius = 3.4,
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.05, pos.z);
    this.parent.add(group);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x4ade80).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ringMesh = new THREE.Mesh(GAS_RING_GEO, ringMat);
    ringMesh.scale.setScalar(radius);
    group.add(ringMesh);

    this.impactPool.spawnShockRing(pos, '#4ADE80', 0.5, radius, 0.85, 0.34, 1.7);

    // Initial dense green gas cloud burst
    const puffColors = ['#22C55E', '#4ADE80', '#16A34A', '#84CC16'];
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.35;
      const dist = (0.15 + Math.random() * 0.72) * radius;
      _tmpPos.set(
        pos.x + Math.cos(ang) * dist,
        pos.y + 0.35 + Math.random() * 0.75,
        pos.z + Math.sin(ang) * dist,
      );
      _tmpVel.set(
        -Math.sin(ang) * 0.8,
        0.35 + Math.random() * 0.45,
        Math.cos(ang) * 0.8,
      );
      this.smokePool.emit({
        sprite: i % 3 === 0 ? 'bubble' : 'smoke',
        pos: _tmpPos,
        vel: _tmpVel,
        colorStart: puffColors[i % puffColors.length],
        colorEnd: '#15803D',
        glow: 1.0,
        sizeStart: 1.15 + Math.random() * 0.75,
        sizeEnd: 1.7 + Math.random() * 0.65,
        opacityStart: 0.56,
        opacityEnd: 0,
        life: 0.9 + Math.random() * 0.65,
        drag: 0.9,
        rotSpeed: (Math.random() - 0.5) * 2.5,
      });
    }

    this.gasClouds.push({
      group,
      ringMesh,
      ringMat,
      age: 0,
      duration: durationSec,
      radius,
      puffAccum: 0,
    });
  }

  public spawnPunchImpact(pos: THREE.Vector3, dir: THREE.Vector3, isFinisher: boolean): void {
    const color = isFinisher ? 0x38bdf8 : 0xfde047;
    const maxRadius = isFinisher ? 2.85 : 1.55;
    const sparkCount = isFinisher ? 14 : 7;
    _tmpEuler.set(0.24, Math.atan2(dir.x, dir.z), isFinisher ? 0.32 : -0.24);
    this.impactPool.spawnSlash(
      pos,
      _tmpEuler,
      color,
      isFinisher ? 0.95 : 0.65,
      isFinisher ? 3.1 : 1.9,
      isFinisher ? 0.28 : 0.18,
      12,
      2.1,
    );
    this.spawnRingBurst(pos, color, maxRadius, sparkCount, isFinisher ? 0.36 : 0.24, dir);
  }

  private spawnRingBurst(
    pos: THREE.Vector3,
    colorHex: number,
    maxRadius: number,
    sparkCount: number,
    duration: number,
    dir?: THREE.Vector3,
  ): void {
    this.impactPool.spawnShockRing(pos, colorHex, 0.25, maxRadius, 0.95, duration, 2.05, dir);
    this.addPool.emit({
      sprite: 'starburst',
      pos,
      colorStart: '#FFFFFF',
      colorEnd: colorHex,
      glow: 2.25,
      sizeStart: 0.75 * Math.min(1.6, maxRadius),
      sizeEnd: 0.1,
      life: Math.min(0.22, duration),
    });

    for (let i = 0; i < sparkCount; i++) {
      const a = (i / Math.max(1, sparkCount)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 2.6 + Math.random() * 4.2;
      _dir.set(
        Math.cos(a) * spd + (dir ? dir.x * 2.0 : 0),
        1.0 + Math.random() * 2.8,
        Math.sin(a) * spd + (dir ? dir.z * 2.0 : 0),
      );
      this.addPool.emit({
        sprite: i % 3 === 0 ? 'bolt' : 'spark',
        pos,
        vel: _dir,
        accel: _tmpAccel.set(0, -9.8, 0),
        colorStart: '#FFFFFF',
        colorEnd: colorHex,
        glow: 2.05,
        sizeStart: 0.28,
        sizeEnd: 0.04,
        life: duration,
        drag: 2.6,
        velocityStretch: 0.08,
      });
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const fx = this.beams[i];
      fx.age += safeDt;
      const t = fx.age / fx.duration;
      if (t >= 1) {
        this.parent.remove(fx.beam.mesh);
        fx.beam.dispose();
        this.beams.splice(i, 1);
      } else {
        fx.beam.updatePoints(fx.start, fx.end, safeDt, undefined, undefined, fx.jitterAmp);
        fx.beam.setOpacity(fx.baseOpacity * (1 - t));
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += safeDt;
      const t = THREE.MathUtils.clamp(p.age / p.duration, 0, 1);
      p.group.position.lerpVectors(p.start, p.end, t);
      p.group.rotation.z += safeDt * p.spinSpeed;
      p.trail?.update(safeDt, true, p.group.position);
      if (t >= 1) {
        this.parent.remove(p.group);
        if (p.trail) {
          this.parent.remove(p.trail.mesh);
          p.trail.dispose();
        }
        for (const m of p.mats) m.dispose();
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.gasClouds.length - 1; i >= 0; i--) {
      const c = this.gasClouds[i];
      c.age += safeDt;
      const t = c.age / c.duration;
      if (t >= 1) {
        this.parent.remove(c.group);
        c.ringMat.dispose();
        this.gasClouds.splice(i, 1);
        continue;
      }
      const fadeIn = THREE.MathUtils.clamp(c.age / 0.22, 0, 1);
      const fadeOut = THREE.MathUtils.clamp((c.duration - c.age) / 0.55, 0, 1);
      const alphaEnv = fadeIn * fadeOut;

      c.ringMesh.scale.setScalar(c.radius * (0.94 + Math.sin(c.age * 3.5) * 0.04));
      c.ringMat.opacity = 0.42 * alphaEnv;

      c.puffAccum += safeDt * 18;
      while (c.puffAccum >= 1) {
        c.puffAccum -= 1;
        const ang = Math.random() * Math.PI * 2;
        const dist = (0.1 + Math.random() * 0.78) * c.radius;
        _tmpPos.set(
          c.group.position.x + Math.cos(ang) * dist,
          c.group.position.y + 0.25 + Math.random() * 0.65,
          c.group.position.z + Math.sin(ang) * dist,
        );
        _tmpVel.set(
          -Math.sin(ang) * 0.75,
          0.45 + Math.random() * 0.55,
          Math.cos(ang) * 0.75,
        );
        const puffColors = ['#22C55E', '#4ADE80', '#16A34A', '#84CC16'];
        this.smokePool.emit({
          sprite: Math.random() > 0.35 ? 'smoke' : 'bubble',
          pos: _tmpPos,
          vel: _tmpVel,
          colorStart: puffColors[Math.floor(Math.random() * puffColors.length)],
          colorEnd: '#15803D',
          glow: 1.0,
          sizeStart: 1.05 + Math.random() * 0.65,
          sizeEnd: 1.65 + Math.random() * 0.6,
          opacityStart: 0.48 * fadeOut,
          opacityEnd: 0,
          life: 0.75 + Math.random() * 0.45,
          drag: 1.0,
          rotSpeed: (Math.random() - 0.5) * 2.5,
        });
        if (Math.random() > 0.45) {
          this.addPool.emit({
            sprite: 'bubble',
            pos: _tmpPos,
            vel: _tmpVel,
            colorStart: '#86EFAC',
            colorEnd: '#22C55E',
            glow: 1.65,
            sizeStart: 0.26,
            sizeEnd: 0.08,
            opacityStart: 0.75 * fadeOut,
            opacityEnd: 0,
            life: 0.55,
            drag: 1.2,
          });
        }
      }
    }

    this.smokePool.update(safeDt);
    this.addPool.update(safeDt);
    this.impactPool.update(safeDt);
  }

  public dispose(): void {
    this.setGrappleCable(false);
    if (this.grappleGroup) {
      this.parent.remove(this.grappleGroup);
      this.grappleGroup = null;
    }
    this.grappleBeam?.dispose();
    this.grappleBeam = null;
    this.grappleHookMat?.dispose();
    this.grappleHookMat = null;

    for (const fx of this.beams) {
      this.parent.remove(fx.beam.mesh);
      fx.beam.dispose();
    }
    this.beams.length = 0;

    for (const p of this.projectiles) {
      this.parent.remove(p.group);
      if (p.trail) {
        this.parent.remove(p.trail.mesh);
        p.trail.dispose();
      }
      for (const m of p.mats) m.dispose();
    }
    this.projectiles.length = 0;

    for (const c of this.gasClouds) {
      this.parent.remove(c.group);
      c.ringMat.dispose();
    }
    this.gasClouds.length = 0;

    this.parent.remove(this.smokePool.mesh, this.addPool.mesh, this.impactPool.group);
    this.smokePool.dispose();
    this.addPool.dispose();
    this.impactPool.dispose();
  }
}
