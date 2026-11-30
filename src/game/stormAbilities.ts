import * as THREE from 'three';
import { getGroundSurfaceY, hasLineOfSight } from './physics';
import type { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

interface ActiveBeamBolt {
  beam: RobloxBeam;
  start: THREE.Vector3;
  end: THREE.Vector3;
  ctrl0: THREE.Vector3;
  ctrl1: THREE.Vector3;
  age: number;
  maxAge: number;
  jitterAmp: number;
}

interface ActiveIceSpear {
  group: THREE.Group;
  trail: RobloxTrail;
  mats: THREE.MeshStandardMaterial[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  sparkAccum: number;
}

interface TornadoCaughtEnemy {
  angle: number;
  angularSpeed: number;
  orbitRadius: number;
  baseLift: number;
  bobPhase: number;
  bobSpeed: number;
  bobAmp: number;
  spinYaw: number;
  spinRate: number;
  tiltPitch: number;
  tiltRoll: number;
}

function buildIceSpearMesh(): {
  group: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
} {
  const g = new THREE.Group();
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#A6EBFF',
    emissive: '#38BDF8',
    emissiveIntensity: 0.9,
    roughness: 0.14,
    metalness: 0.18,
    transparent: true,
    opacity: 0.94,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#E8FAFF',
    emissive: '#8CE8FF',
    emissiveIntensity: 1.15,
    roughness: 0.1,
    metalness: 0.12,
    transparent: true,
    opacity: 0.96,
  });

  const tipGeo = new THREE.ConeGeometry(0.145, 0.72, 6);
  tipGeo.rotateX(Math.PI * 0.5);
  const tip = new THREE.Mesh(tipGeo, coreMat);
  tip.position.z = 0.62;
  g.add(tip);

  const shaftGeo = new THREE.CylinderGeometry(0.115, 0.055, 1.05, 6);
  shaftGeo.rotateX(Math.PI * 0.5);
  const shaft = new THREE.Mesh(shaftGeo, crystalMat);
  shaft.position.z = -0.22;
  g.add(shaft);

  const barbGeo = new THREE.ConeGeometry(0.065, 0.34, 5);
  for (let i = 0; i < 4; i++) {
    const barb = new THREE.Mesh(barbGeo, crystalMat);
    const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    barb.position.set(Math.cos(ang) * 0.11, Math.sin(ang) * 0.11, -0.05);
    barb.rotation.z = ang - Math.PI * 0.5;
    barb.rotation.x = 0.42;
    g.add(barb);
  }

  return { group: g, mats: [crystalMat, coreMat] };
}

export class StormVfxSystem {
  public readonly group = new THREE.Group();

  private readonly addPool = new RobloxParticlePool(340, THREE.AdditiveBlending, 5);
  private readonly leafPool = new RobloxParticlePool(180, THREE.NormalBlending, 4);
  private readonly impactPool = new RobloxImpactMeshPool(12, 18);

  private readonly ringGeo = new THREE.RingGeometry(0.42, 0.86, 28);
  private readonly caughtTargets = new Map<string, TornadoCaughtEnemy>();

  // Ice Spear creation preview beside Storm's right side
  private readonly spearPreview: { group: THREE.Group; mats: THREE.MeshStandardMaterial[] };
  private readonly spearRing: THREE.Mesh;
  private readonly spearRingMat: THREE.MeshBasicMaterial;
  private spearPreviewSparkAccum = 0;

  // Dynamic pools
  private readonly bolts: ActiveBeamBolt[] = [];
  private readonly iceSpears: ActiveIceSpear[] = [];

  private time = 0;
  private flightAccum = 0;
  private tornadoTickTimer = 0;
  private tornadoSpawnAccum = 0;
  private tornadoShockAccum = 0;
  private windBlastTickTimer = 0;
  private windBlastSpawnAccum = 0;

  private readonly _tmpA = new THREE.Vector3();
  private readonly _tmpB = new THREE.Vector3();
  private readonly _tmpRight = new THREE.Vector3();
  private readonly _tmpHead = new THREE.Vector3();
  private readonly _tmpPosePos = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpAccel = new THREE.Vector3();
  private readonly _tmpEuler = new THREE.Euler();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.ringGeo.rotateX(-Math.PI * 0.5);
    this.group.add(this.leafPool.mesh, this.addPool.mesh, this.impactPool.group);

    this.spearPreview = buildIceSpearMesh();
    this.spearRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#BAE6FD').multiplyScalar(1.4),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.spearRing = new THREE.Mesh(this.ringGeo, this.spearRingMat);
    this.spearRing.rotation.x = Math.PI * 0.5;
    this.spearPreview.group.add(this.spearRing);
    this.spearPreview.group.visible = false;
    this.group.add(this.spearPreview.group);
  }

  public updateFlightWind(
    flying: boolean,
    pos: THREE.Vector3,
    moveSpeed: number,
    dt: number,
  ): void {
    if (!flying) {
      this.flightAccum = 0;
      return;
    }
    this.flightAccum += dt * (moveSpeed > 2 ? 22 : 9);
    while (this.flightAccum >= 1) {
      this.flightAccum -= 1;
      this._tmpA.set(
        pos.x + (Math.random() - 0.5) * 1.15,
        pos.y + 0.15 + Math.random() * 1.15,
        pos.z + (Math.random() - 0.5) * 1.15,
      );
      this._tmpVel.set(
        (Math.random() - 0.5) * 2.8,
        0.5 + Math.random() * 0.9,
        (Math.random() - 0.5) * 2.8,
      );
      this.addPool.emit({
        sprite: Math.random() > 0.35 ? 'leaf' : 'spark',
        pos: this._tmpA,
        vel: this._tmpVel,
        colorStart: '#F0FAFF',
        colorEnd: '#7CE0FF',
        glow: 1.55,
        sizeStart: 0.32,
        sizeEnd: 0.05,
        life: 0.32,
        drag: 2.2,
        velocityStretch: 0.16,
      });
    }
  }

  public spawnLightningStrike(handOrigin: THREE.Vector3, impactPos: THREE.Vector3): void {
    this.spawnBoltBeam(handOrigin, impactPos, 0.24, 0.34, 0.28, 0.55);

    const skyStart = new THREE.Vector3(
      impactPos.x + (Math.random() - 0.5) * 2.4,
      impactPos.y + 22,
      impactPos.z + (Math.random() - 0.5) * 2.4,
    );
    this.spawnBoltBeam(skyStart, impactPos, 0.44, 0.54, 0.42, 0.95);

    for (let b = 0; b < 3; b++) {
      const branchStart = skyStart.clone().lerp(impactPos, 0.35 + b * 0.2);
      const branchEnd = branchStart.clone().add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          -2.4 - Math.random() * 2.5,
          (Math.random() - 0.5) * 4.5,
        ),
      );
      this.spawnBoltBeam(branchStart, branchEnd, 0.18, 0.12, 0.28, 0.45);
    }

    this._tmpA.set(impactPos.x, impactPos.y + 0.1, impactPos.z);
    this.impactPool.spawnShockRing(this._tmpA, '#FFE45E', 0.4, 4.6, 1.4, 0.42, 2.2);
    this.impactPool.spawnShockRing(this._tmpA, '#FFFFFF', 0.25, 2.8, 2.1, 0.28, 2.4);
    this._tmpEuler.set(0, Math.random() * Math.PI * 2, 0);
    this.impactPool.spawnSlash(this._tmpA, this._tmpEuler, '#FFF4A3', 0.9, 3.8, 0.28, 10, 2.1);

    this.addPool.emit({
      sprite: 'starburst',
      pos: this._tmpA.set(impactPos.x, impactPos.y + 0.32, impactPos.z),
      colorStart: '#FFFFFF',
      colorEnd: '#FFE047',
      glow: 2.6,
      sizeStart: 2.6,
      sizeEnd: 0.2,
      life: 0.28,
    });

    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 9.0;
      this._tmpVel.set(Math.cos(ang) * spd, 2.5 + Math.random() * 6.5, Math.sin(ang) * spd);
      this.addPool.emit({
        sprite: i % 2 === 0 ? 'bolt' : 'spark',
        pos: this._tmpA,
        vel: this._tmpVel,
        accel: this._tmpAccel.set(0, -12, 0),
        colorStart: '#FFFDE2',
        colorEnd: '#FFD833',
        glow: 2.2,
        sizeStart: 0.42,
        sizeEnd: 0.05,
        life: 0.36 + Math.random() * 0.2,
        drag: 2.4,
        velocityStretch: 0.1,
      });
    }
  }

  private spawnBoltBeam(
    start: THREE.Vector3,
    end: THREE.Vector3,
    width0: number,
    width1: number,
    maxAge: number,
    jitterAmp: number,
  ): void {
    const beam = new RobloxBeam({
      texture: 'lightning',
      color0: '#FFFDF0',
      color1: '#FFE14D',
      width0,
      width1,
      glow: 2.35,
      opacity: 0.98,
      segments: 14,
      textureSpeed: 10,
      textureRepeat: 2.5,
      crossed: true,
    });
    const ctrl0 = new THREE.Vector3().lerpVectors(start, end, 0.33);
    ctrl0.x += (Math.random() - 0.5) * jitterAmp * 2.2;
    ctrl0.z += (Math.random() - 0.5) * jitterAmp * 2.2;
    const ctrl1 = new THREE.Vector3().lerpVectors(start, end, 0.67);
    ctrl1.x += (Math.random() - 0.5) * jitterAmp * 2.2;
    ctrl1.z += (Math.random() - 0.5) * jitterAmp * 2.2;
    beam.updatePoints(start, end, 0.016, ctrl0, ctrl1, jitterAmp * 0.45);
    this.group.add(beam.mesh);

    this.bolts.push({
      beam,
      start: start.clone(),
      end: end.clone(),
      ctrl0,
      ctrl1,
      age: 0,
      maxAge,
      jitterAmp,
    });
  }

  private releaseCaughtTargets(onReleaseTarget?: (targetId: string) => void): void {
    if (this.caughtTargets.size === 0) return;
    if (onReleaseTarget) {
      for (const id of this.caughtTargets.keys()) {
        onReleaseTarget(id);
      }
    }
    this.caughtTargets.clear();
  }

  public updateTornado(
    active: boolean,
    centerPos: THREE.Vector3,
    dt: number,
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onCapturePose: (
      targetId: string,
      worldPos: THREE.Vector3,
      yaw: number,
      pitch: number,
      roll: number,
      dealDamage: boolean,
    ) => void,
    onReleaseTarget: (targetId: string) => void,
  ): void {
    if (!active) {
      this.tornadoTickTimer = 0;
      this.tornadoSpawnAccum = 0;
      this.tornadoShockAccum = 0;
      this.releaseCaughtTargets(onReleaseTarget);
      return;
    }

    // Funnel cloud, wind ribbons, crackling electric motes & crisp pixel leaves
    this.tornadoSpawnAccum += dt * 95;
    while (this.tornadoSpawnAccum >= 1) {
      this.tornadoSpawnAccum -= 1;
      const frac = Math.random();
      const ang = Math.random() * Math.PI * 2;
      const h = 0.25 + frac * 5.8;
      const funnelR = 1.15 + frac * 4.1;
      const px = centerPos.x + Math.cos(ang) * funnelR;
      const pz = centerPos.z + Math.sin(ang) * funnelR;
      this._tmpA.set(px, centerPos.y + h, pz);

      const tangentSpeed = 9.5 + (1 - frac) * 5.5;
      this._tmpVel.set(
        -Math.sin(ang) * tangentSpeed - Math.cos(ang) * 1.4,
        2.6 + Math.random() * 2.4,
        Math.cos(ang) * tangentSpeed - Math.sin(ang) * 1.4,
      );

      const roll = Math.random();
      if (roll < 0.32) {
        const leafPalette = ['#66B85C', '#8EE075', '#C9E77A', '#4B9D4E'];
        this.leafPool.emit({
          sprite: 'leaf',
          pos: this._tmpA,
          vel: this._tmpVel,
          colorStart: leafPalette[Math.floor(Math.random() * leafPalette.length)],
          glow: 1.0,
          sizeStart: 0.42 + Math.random() * 0.25,
          sizeEnd: 0.28,
          opacityStart: 0.92,
          opacityEnd: 0,
          life: 0.48 + Math.random() * 0.25,
          drag: 0.65,
          rotSpeed: (Math.random() - 0.5) * 12,
        });
      } else if (roll < 0.72) {
        this.addPool.emit({
          sprite: 'smoke',
          pos: this._tmpA,
          vel: this._tmpVel,
          colorStart: '#EBF8FF',
          colorEnd: '#8EDBFF',
          glow: 1.35,
          sizeStart: 0.75 + frac * 0.9,
          sizeEnd: 1.3 + frac * 1.1,
          opacityStart: 0.46,
          opacityEnd: 0,
          life: 0.45 + Math.random() * 0.2,
          drag: 0.75,
          rotSpeed: (Math.random() - 0.5) * 5,
        });
      } else {
        this.addPool.emit({
          sprite: Math.random() > 0.3 ? 'crescent' : 'bolt',
          pos: this._tmpA,
          vel: this._tmpVel,
          colorStart: '#FFFFFF',
          colorEnd: '#7CD9FF',
          glow: 1.75,
          sizeStart: 0.44 + Math.random() * 0.3,
          sizeEnd: 0.08,
          life: 0.36,
          drag: 0.5,
          velocityStretch: 0.14,
        });
      }
    }

    this.tornadoShockAccum += dt;
    if (this.tornadoShockAccum >= 0.28) {
      this.tornadoShockAccum = 0;
      this._tmpA.set(centerPos.x, centerPos.y + 0.14, centerPos.z);
      this.impactPool.spawnShockRing(this._tmpA, '#BCEFFF', 1.2, 5.4, 0.85, 0.38, 1.55);
    }

    this.tornadoTickTimer += dt;
    const dealDamageNow = this.tornadoTickTimer >= 0.45;
    if (dealDamageNow) {
      this.tornadoTickTimer = 0;
    }

    const presentIds = new Set<string>();
    const captureRadius = 6.6;
    for (const probe of targetProbes) {
      presentIds.add(probe.id);
      const dx = probe.position.x - centerPos.x;
      const dz = probe.position.z - centerPos.z;
      const horizDist = Math.hypot(dx, dz);

      let entry = this.caughtTargets.get(probe.id);
      if (!entry && horizDist <= captureRadius && Math.abs(probe.position.y - centerPos.y) <= 6.5) {
        entry = {
          angle: Math.atan2(dz, dx),
          angularSpeed: (Math.random() > 0.3 ? 1 : -1) * (3.6 + Math.random() * 2.4),
          orbitRadius: THREE.MathUtils.clamp(horizDist * 0.72, 1.5, 4.6),
          baseLift: 1.4 + Math.random() * 2.2,
          bobPhase: Math.random() * Math.PI * 2,
          bobSpeed: 2.8 + Math.random() * 2.6,
          bobAmp: 0.75 + Math.random() * 1.15,
          spinYaw: Math.random() * Math.PI * 2,
          spinRate: (Math.random() > 0.5 ? 1 : -1) * (6.5 + Math.random() * 4.5),
          tiltPitch: (Math.random() - 0.5) * 0.65,
          tiltRoll: (Math.random() - 0.5) * 0.65,
        };
        this.caughtTargets.set(probe.id, entry);
      }

      if (entry) {
        entry.angle += entry.angularSpeed * dt;
        entry.bobPhase += entry.bobSpeed * dt;
        entry.spinYaw += entry.spinRate * dt;
        const rPulse = entry.orbitRadius + Math.sin(entry.bobPhase * 0.7) * 0.55;
        const tx = centerPos.x + Math.cos(entry.angle) * rPulse;
        const tz = centerPos.z + Math.sin(entry.angle) * rPulse;
        const riseFall = entry.baseLift + Math.sin(entry.bobPhase) * entry.bobAmp;
        const minSurface = getGroundSurfaceY(tx, tz, centerPos.y + 4.0);
        const ty = Math.max(minSurface + 0.45, centerPos.y + riseFall);
        this._tmpPosePos.set(tx, ty, tz);

        onCapturePose(
          probe.id,
          this._tmpPosePos,
          entry.spinYaw,
          entry.tiltPitch * Math.sin(entry.bobPhase * 1.3),
          entry.tiltRoll * Math.cos(entry.bobPhase * 1.1),
          dealDamageNow,
        );
      }
    }

    for (const id of this.caughtTargets.keys()) {
      if (!presentIds.has(id)) {
        this.caughtTargets.delete(id);
        onReleaseTarget(id);
      }
    }
  }

  public updateIceSpearCreation(
    active: boolean,
    rightSideWorldPos: THREE.Vector3,
    aimPoint: THREE.Vector3,
    progress01: number,
  ): void {
    this.spearPreview.group.visible = active;
    if (!active) return;

    this.spearPreview.group.position.copy(rightSideWorldPos);
    this.spearPreview.group.lookAt(aimPoint);
    const eased = 1 - Math.pow(1 - THREE.MathUtils.clamp(progress01, 0, 1), 2.2);
    const scale = 0.15 + eased * 1.15;
    this.spearPreview.group.scale.setScalar(scale);
    this.spearPreview.group.rotateZ(this.time * 2.4);
    this.spearRingMat.opacity = 0.78 * (1 - eased * 0.4);

    this.spearPreviewSparkAccum += 0.016;
    if (this.spearPreviewSparkAccum >= 0.05) {
      this.spearPreviewSparkAccum = 0;
      const ang = Math.random() * Math.PI * 2;
      this._tmpA.set(
        rightSideWorldPos.x + Math.cos(ang) * 0.9,
        rightSideWorldPos.y + (Math.random() - 0.5) * 0.8,
        rightSideWorldPos.z + Math.sin(ang) * 0.9,
      );
      this._tmpVel.subVectors(rightSideWorldPos, this._tmpA).multiplyScalar(4.0);
      this.addPool.emit({
        sprite: 'shard',
        pos: this._tmpA,
        vel: this._tmpVel,
        colorStart: '#E8FAFF',
        colorEnd: '#38BDF8',
        glow: 1.9,
        sizeStart: 0.24,
        sizeEnd: 0.04,
        life: 0.22,
        drag: 1.5,
      });
    }
  }

  public spawnIceSpear(origin: THREE.Vector3, aimTarget: THREE.Vector3): void {
    const built = buildIceSpearMesh();
    built.group.position.copy(origin);
    built.group.scale.setScalar(1.3);
    built.group.lookAt(aimTarget);

    const trail = new RobloxTrail({
      maxPoints: 16,
      width: 0.44,
      colorStart: '#E8FAFF',
      colorEnd: '#38BDF8',
      glow: 1.9,
      opacity: 0.92,
      lifetime: 0.24,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(built.group, trail.mesh);

    const vel = aimTarget.clone().sub(origin);
    if (vel.lengthSq() < 0.001) vel.set(0, 0, -1);
    vel.normalize().multiplyScalar(46);

    this.iceSpears.push({
      group: built.group,
      trail,
      mats: built.mats,
      pos: origin.clone(),
      vel,
      age: 0,
      maxAge: 2.2,
      sparkAccum: 0,
    });
  }

  public spawnIceShatter(impactPos: THREE.Vector3): void {
    this._tmpA.set(impactPos.x, impactPos.y + 0.12, impactPos.z);
    this.impactPool.spawnShockRing(this._tmpA, '#8CE8FF', 0.35, 3.4, 1.15, 0.34, 2.1);
    this.impactPool.spawnShockRing(this._tmpA, '#FFFFFF', 0.25, 2.0, 1.8, 0.24, 2.2);
    this._tmpEuler.set(0, Math.random() * Math.PI * 2, 0.15);
    this.impactPool.spawnSlash(this._tmpA, this._tmpEuler, '#BAE6FD', 0.85, 2.8, 0.24, 10, 1.9);

    this.addPool.emit({
      sprite: 'starburst',
      pos: impactPos,
      colorStart: '#FFFFFF',
      colorEnd: '#7CE0FF',
      glow: 2.2,
      sizeStart: 1.85,
      sizeEnd: 0.15,
      life: 0.22,
    });

    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.2 + Math.random() * 8.5;
      this._tmpVel.set(Math.cos(ang) * spd, 2.2 + Math.random() * 6.0, Math.sin(ang) * spd);
      this.addPool.emit({
        sprite: i % 3 === 0 ? 'spark' : 'shard',
        pos: impactPos,
        vel: this._tmpVel,
        accel: this._tmpAccel.set(0, -14, 0),
        colorStart: '#E8FAFF',
        colorEnd: '#38BDF8',
        glow: 1.9,
        sizeStart: 0.34,
        sizeEnd: 0.06,
        life: 0.45 + Math.random() * 0.25,
        drag: 2.2,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }
  }

  public updateWindBlast(
    active: boolean,
    origin: THREE.Vector3,
    horizontalForward: THREE.Vector3,
    dt: number,
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onWindPush: (targetId: string, pushImpulse: THREE.Vector3, dealDamage: boolean) => void,
  ): void {
    if (!active) {
      this.windBlastTickTimer = 0;
      this.windBlastSpawnAccum = 0;
      return;
    }

    const fwd = horizontalForward.clone();
    fwd.y = 0;
    if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
    fwd.normalize();
    this._tmpRight.crossVectors(fwd, this._worldUp);
    if (this._tmpRight.lengthSq() < 0.001) this._tmpRight.set(1, 0, 0);
    this._tmpRight.normalize();

    this.windBlastSpawnAccum += dt * 88;
    while (this.windBlastSpawnAccum >= 1) {
      this.windBlastSpawnAccum -= 1;
      const roll = Math.random();
      const spreadX = (Math.random() - 0.5) * 4.4;
      const spreadY = -0.35 + Math.random() * 3.1;
      this._tmpA
        .copy(origin)
        .addScaledVector(fwd, 0.8 + Math.random() * 0.9)
        .addScaledVector(this._tmpRight, spreadX);
      this._tmpA.y += spreadY;

      if (roll < 0.58) {
        const spd = 28 + Math.random() * 14;
        this._tmpVel
          .copy(fwd)
          .multiplyScalar(spd)
          .addScaledVector(this._tmpRight, (Math.random() - 0.5) * 6.5);
        this._tmpVel.y += (Math.random() - 0.35) * 2.8;
        this.addPool.emit({
          sprite: 'leaf',
          pos: this._tmpA,
          vel: this._tmpVel,
          colorStart: '#F0FAFF',
          colorEnd: '#8EE0FF',
          glow: 1.65,
          sizeStart: 0.42 + Math.random() * 0.25,
          sizeEnd: 0.08,
          life: 0.52,
          drag: 1.2,
          velocityStretch: 0.18,
        });
      } else if (roll < 0.86) {
        const leafColors = ['#66B85C', '#93DB7A', '#C8E67A', '#4EA352'];
        const spd = 20 + Math.random() * 10;
        this._tmpVel
          .copy(fwd)
          .multiplyScalar(spd)
          .addScaledVector(this._tmpRight, (Math.random() - 0.5) * 8.5);
        this._tmpVel.y += (Math.random() - 0.3) * 4.5;
        this.leafPool.emit({
          sprite: 'leaf',
          pos: this._tmpA,
          vel: this._tmpVel,
          accel: this._tmpAccel.set(0, 0.7, 0),
          colorStart: leafColors[Math.floor(Math.random() * leafColors.length)],
          glow: 1.0,
          sizeStart: 0.48 + Math.random() * 0.24,
          sizeEnd: 0.28,
          opacityStart: 0.92,
          opacityEnd: 0,
          life: 0.68,
          drag: 1.0,
          rotSpeed: 12,
        });
      } else {
        this._tmpVel
          .copy(fwd)
          .multiplyScalar(24 + Math.random() * 11)
          .addScaledVector(this._tmpRight, (Math.random() - 0.5) * 5.2);
        this._tmpVel.y += (Math.random() - 0.35) * 2.4;
        this.addPool.emit({
          sprite: 'smoke',
          pos: this._tmpA,
          vel: this._tmpVel,
          colorStart: '#F2FAFF',
          colorEnd: '#BAE6FD',
          glow: 1.35,
          sizeStart: 0.65,
          sizeEnd: 1.25,
          opacityStart: 0.5,
          opacityEnd: 0,
          life: 0.54,
          drag: 1.4,
          rotSpeed: 5,
        });
      }
    }

    this.windBlastTickTimer += dt;
    const dealDmg = this.windBlastTickTimer >= 0.42;
    if (dealDmg) {
      this.windBlastTickTimer = 0;
      this._tmpA.copy(origin).addScaledVector(fwd, 1.4);
      this._tmpB.copy(fwd);
      this.impactPool.spawnShockRing(this._tmpA, '#BAE6FD', 0.7, 3.2, 1.1, 0.28, 1.65, this._tmpB);
    }

    const maxRange = 19.5;
    for (const probe of targetProbes) {
      const dx = probe.position.x - origin.x;
      const dz = probe.position.z - origin.z;
      const along = dx * fwd.x + dz * fwd.z;
      if (along < 0.1 || along > maxRange) continue;

      const lateral = Math.abs(dx * this._tmpRight.x + dz * this._tmpRight.z);
      const maxLateral = 2.9 + (along / maxRange) * 3.4;
      if (lateral > maxLateral) continue;

      const targetCenterY = probe.position.y + probe.height * 0.5;
      const vertOffset = targetCenterY - origin.y;
      if (vertOffset < -2.4 || vertOffset > 3.6 + (along / maxRange) * 1.4) continue;

      this._tmpHead.set(
        probe.position.x,
        probe.position.y + probe.height * 0.85,
        probe.position.z,
      );
      if (
        hasLineOfSight(
          origin.x,
          origin.y + 0.6,
          origin.z,
          this._tmpHead.x,
          this._tmpHead.y,
          this._tmpHead.z,
        )
      ) {
        const pushVec = fwd.clone().multiplyScalar(21.5 * dt);
        pushVec.y = 2.0 * dt;
        onWindPush(probe.id, pushVec, dealDmg);
      }
    }
  }

  public update(
    dt: number,
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onIceSpearImpact: (pos: THREE.Vector3, directTargetId: string | null) => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    // 1. Ice Spears
    for (let i = this.iceSpears.length - 1; i >= 0; i--) {
      const s = this.iceSpears[i];
      s.age += safeDt;
      s.pos.addScaledVector(s.vel, safeDt);
      s.group.position.copy(s.pos);
      s.group.rotateZ(safeDt * 8.5);
      s.trail.update(safeDt, true, s.pos);

      s.sparkAccum += safeDt;
      if (s.sparkAccum >= 0.03) {
        s.sparkAccum = 0;
        this.addPool.emit({
          sprite: 'shard',
          pos: s.pos,
          vel: this._tmpVel.set(
            (Math.random() - 0.5) * 2.5,
            (Math.random() - 0.5) * 2.5,
            (Math.random() - 0.5) * 2.5,
          ),
          colorStart: '#E8FAFF',
          colorEnd: '#38BDF8',
          glow: 1.8,
          sizeStart: 0.22,
          sizeEnd: 0.03,
          life: 0.2,
          drag: 3.0,
        });
      }

      let impacted = false;
      let hitTargetId: string | null = null;
      for (const probe of targetProbes) {
        this._tmpA.set(probe.position.x, probe.position.y + 0.95, probe.position.z);
        if (this._tmpA.distanceToSquared(s.pos) <= 1.2 * 1.2) {
          impacted = true;
          hitTargetId = probe.id;
          break;
        }
      }

      const groundY = getGroundSurfaceY(s.pos.x, s.pos.z, s.pos.y + 0.6);
      if (!impacted && s.pos.y <= groundY + 0.14) {
        s.pos.y = groundY + 0.14;
        impacted = true;
      }

      if (impacted || s.age >= s.maxAge) {
        if (impacted) {
          this.spawnIceShatter(s.pos);
          onIceSpearImpact(s.pos.clone(), hitTargetId);
        }
        this.group.remove(s.group, s.trail.mesh);
        s.mats.forEach((m) => m.dispose());
        s.trail.dispose();
        this.iceSpears.splice(i, 1);
      }
    }

    // 2. Active Lightning Beam Bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += safeDt;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        this.group.remove(b.beam.mesh);
        b.beam.dispose();
        this.bolts.splice(i, 1);
      } else {
        b.beam.updatePoints(b.start, b.end, safeDt, b.ctrl0, b.ctrl1, b.jitterAmp * (1 - t * 0.5));
        b.beam.setOpacity(0.98 * (1 - t));
      }
    }

    this.addPool.update(safeDt);
    this.leafPool.update(safeDt);
    this.impactPool.update(safeDt);
  }

  public clearAll(onReleaseTarget?: (targetId: string) => void): void {
    this.releaseCaughtTargets(onReleaseTarget);
    this.spearPreview.group.visible = false;

    for (const s of this.iceSpears) {
      this.group.remove(s.group, s.trail.mesh);
      s.mats.forEach((m) => m.dispose());
      s.trail.dispose();
    }
    this.iceSpears.length = 0;

    for (const b of this.bolts) {
      this.group.remove(b.beam.mesh);
      b.beam.dispose();
    }
    this.bolts.length = 0;

    this.addPool.clear();
    this.leafPool.clear();
    this.impactPool.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.addPool.dispose();
    this.leafPool.dispose();
    this.impactPool.dispose();
    this.spearPreview.mats.forEach((m) => m.dispose());
    this.spearRingMat.dispose();
    this.ringGeo.dispose();
  }
}
