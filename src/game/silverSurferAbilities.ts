import * as THREE from 'three';
import { getGroundSurfaceY, hasLineOfSight } from './physics';
import type { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

interface CosmicBlastBolt {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  ring: THREE.Mesh;
  trail: RobloxTrail;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  sparkAccum: number;
}

interface SonicWindRing {
  group: THREE.Group;
  mainRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  outerRing: THREE.Mesh;
  trail: RobloxTrail;
  mats: THREE.MeshBasicMaterial[];
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  age: number;
  maxAge: number;
  trailAccum: number;
  hitIds: Set<string>;
}

interface SilverBurst {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  dome: THREE.Mesh;
  domeMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  targetScale: number;
}

interface PooledLightningArc {
  beam: RobloxBeam;
  active: boolean;
  start: THREE.Vector3;
  end: THREE.Vector3;
  ctrl0: THREE.Vector3;
  ctrl1: THREE.Vector3;
  age: number;
  maxAge: number;
}

export class SilverSurferVfxSystem {
  public readonly group = new THREE.Group();

  // Roblox-grade shared VFX primitives
  private readonly particlePool = new RobloxParticlePool(240, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(10, 14);

  // Dual surfboard wingtip flight trails
  private readonly flightTrailLeft: RobloxTrail;
  private readonly flightTrailRight: RobloxTrail;
  private readonly wingLeftPos = new THREE.Vector3();
  private readonly wingRightPos = new THREE.Vector3();

  // Shared geometries
  private readonly sphereGeo = new THREE.SphereGeometry(0.32, 14, 14);
  private readonly ringGeo = new THREE.TorusGeometry(0.48, 0.032, 8, 28);
  private readonly sonicTorusMainGeo = new THREE.TorusGeometry(0.88, 0.068, 10, 36);
  private readonly sonicTorusInnerGeo = new THREE.TorusGeometry(0.58, 0.038, 8, 32);
  private readonly sonicTorusOuterGeo = new THREE.TorusGeometry(1.16, 0.026, 8, 36);
  private readonly burstRingGeo = new THREE.RingGeometry(0.36, 0.72, 32);
  private readonly domeGeo = new THREE.SphereGeometry(0.85, 18, 14);

  // Damage Absorption body/chest glow
  private readonly absorbGroup = new THREE.Group();
  private readonly absorbCore: THREE.Mesh;
  private readonly absorbRing: THREE.Mesh;
  private readonly absorbCoreMat: THREE.MeshBasicMaterial;
  private readonly absorbRingMat: THREE.MeshBasicMaterial;

  // Cosmic Blast charge orb
  private readonly chargeGroup = new THREE.Group();
  private readonly chargeCore: THREE.Mesh;
  private readonly chargeRing: THREE.Mesh;

  // Dual Cosmic Beam system (RobloxBeam energy + crackling cosmic lightning per hand)
  private readonly dualBeamGroup = new THREE.Group();
  private readonly leftBeamEnergy: RobloxBeam;
  private readonly leftBeamArc: RobloxBeam;
  private readonly rightBeamEnergy: RobloxBeam;
  private readonly rightBeamArc: RobloxBeam;
  private readonly leftHandFlare: THREE.Mesh;
  private readonly rightHandFlare: THREE.Mesh;
  private readonly convergeCore: THREE.Mesh;
  private readonly convergeHalo: THREE.Mesh;
  private readonly convergeRing: THREE.Mesh;
  private dualBeamSparkAccum = 0;

  // Active collections
  private readonly cosmicBlasts: CosmicBlastBolt[] = [];
  private readonly sonicWaves: SonicWindRing[] = [];
  private readonly bursts: SilverBurst[] = [];
  private readonly absorbArcs: PooledLightningArc[] = [];

  private time = 0;
  private flightTrailAccum = 0;
  private absorbArcAccum = 0;
  private readonly _tmpDir = new THREE.Vector3();
  private readonly _tmpRight = new THREE.Vector3();
  private readonly _tmpA = new THREE.Vector3();
  private readonly _tmpB = new THREE.Vector3();
  private readonly _tmpMid = new THREE.Vector3();
  private readonly _tmpHead = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.burstRingGeo.rotateX(-Math.PI * 0.5);

    this.group.add(this.particlePool.mesh, this.impactPool.group);

    this.flightTrailLeft = new RobloxTrail({
      maxPoints: 20,
      width: 0.24,
      colorStart: '#FFFFFF',
      colorEnd: '#68D8FF',
      glow: 1.95,
      opacity: 0.85,
      lifetime: 0.34,
      texture: 'energy',
    });
    this.flightTrailRight = new RobloxTrail({
      maxPoints: 20,
      width: 0.24,
      colorStart: '#FFFFFF',
      colorEnd: '#68D8FF',
      glow: 1.95,
      opacity: 0.85,
      lifetime: 0.34,
      texture: 'energy',
    });
    this.group.add(this.flightTrailLeft.mesh, this.flightTrailRight.mesh);

    // Damage Absorption aura around chest
    this.absorbCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#DCF2FF').multiplyScalar(1.45),
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.absorbCore = new THREE.Mesh(this.sphereGeo, this.absorbCoreMat);
    this.absorbCore.scale.setScalar(1.1);

    this.absorbRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#8CE0FF').multiplyScalar(1.75),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.absorbRing = new THREE.Mesh(this.ringGeo, this.absorbRingMat);
    this.absorbGroup.add(this.absorbCore, this.absorbRing);
    this.absorbGroup.visible = false;
    this.group.add(this.absorbGroup);

    // Pooled RobloxBeams for silver cosmic lightning arcs
    for (let i = 0; i < 6; i++) {
      const beam = new RobloxBeam({
        texture: 'lightning',
        color0: '#FFFFFF',
        color1: '#8CE0FF',
        width0: 0.14,
        width1: 0.1,
        glow: 2.25,
        opacity: 0.96,
        segments: 8,
        textureSpeed: 9.0,
        textureRepeat: 1.6,
      });
      beam.mesh.visible = false;
      this.group.add(beam.mesh);
      this.absorbArcs.push({
        beam,
        active: false,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        ctrl0: new THREE.Vector3(),
        ctrl1: new THREE.Vector3(),
        age: 0,
        maxAge: 0.2,
      });
    }

    // Cosmic Blast charge orb
    this.chargeCore = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFFFFF').multiplyScalar(1.85),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#8CE0FF').multiplyScalar(1.85),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeGroup.add(this.chargeCore, this.chargeRing);
    this.chargeGroup.visible = false;
    this.group.add(this.chargeGroup);

    // Dual Cosmic Beam system (RobloxBeam)
    this.leftBeamEnergy = new RobloxBeam({
      texture: 'energy',
      color0: '#FFFFFF',
      color1: '#7CE4FF',
      width0: 0.24,
      width1: 0.38,
      glow: 2.15,
      opacity: 0.95,
      segments: 14,
      textureSpeed: 7.5,
      textureRepeat: 2.5,
    });
    this.leftBeamArc = new RobloxBeam({
      texture: 'lightning',
      color0: '#E0F7FF',
      color1: '#38BDF8',
      width0: 0.34,
      width1: 0.46,
      glow: 2.35,
      opacity: 0.82,
      segments: 14,
      textureSpeed: 10.5,
      textureRepeat: 2.2,
    });
    this.rightBeamEnergy = new RobloxBeam({
      texture: 'energy',
      color0: '#FFFFFF',
      color1: '#7CE4FF',
      width0: 0.24,
      width1: 0.38,
      glow: 2.15,
      opacity: 0.95,
      segments: 14,
      textureSpeed: 7.5,
      textureRepeat: 2.5,
    });
    this.rightBeamArc = new RobloxBeam({
      texture: 'lightning',
      color0: '#E0F7FF',
      color1: '#38BDF8',
      width0: 0.34,
      width1: 0.46,
      glow: 2.35,
      opacity: 0.82,
      segments: 14,
      textureSpeed: 10.5,
      textureRepeat: 2.2,
    });

    const flareMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E6F8FF').multiplyScalar(1.95),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.leftHandFlare = new THREE.Mesh(this.sphereGeo, flareMat);
    this.rightHandFlare = new THREE.Mesh(this.sphereGeo, flareMat.clone());

    this.convergeCore = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFFFFF').multiplyScalar(2.2),
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.convergeHalo = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#7CE4FF').multiplyScalar(1.7),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.convergeRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#DCF6FF').multiplyScalar(1.95),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );

    this.dualBeamGroup.add(
      this.leftBeamEnergy.mesh,
      this.leftBeamArc.mesh,
      this.rightBeamEnergy.mesh,
      this.rightBeamArc.mesh,
      this.leftHandFlare,
      this.rightHandFlare,
      this.convergeHalo,
      this.convergeCore,
      this.convergeRing,
    );
    this.dualBeamGroup.visible = false;
    this.group.add(this.dualBeamGroup);
  }

  public updateCosmicFlightTrail(
    flying: boolean,
    boardWorldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    moveSpeed: number,
    dt: number,
  ): void {
    if (!flying) {
      this.flightTrailAccum = 0;
      this.flightTrailLeft.update(dt, false, this.wingLeftPos);
      this.flightTrailRight.update(dt, false, this.wingRightPos);
      return;
    }

    const fwd = this._tmpDir.copy(forwardDir);
    if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
    fwd.normalize();
    this._tmpRight.crossVectors(fwd, this._worldUp);
    if (this._tmpRight.lengthSq() < 0.001) this._tmpRight.set(1, 0, 0);
    this._tmpRight.normalize();

    const speedFactor = THREE.MathUtils.clamp(moveSpeed / 12, 0.25, 2.2);

    this.wingLeftPos
      .copy(boardWorldPos)
      .addScaledVector(this._tmpRight, -0.32)
      .addScaledVector(fwd, -0.58);
    this.wingLeftPos.y += 0.08;

    this.wingRightPos
      .copy(boardWorldPos)
      .addScaledVector(this._tmpRight, 0.32)
      .addScaledVector(fwd, -0.58);
    this.wingRightPos.y += 0.08;

    const showRibbons = moveSpeed > 1.8;
    this.flightTrailLeft.update(dt, showRibbons, this.wingLeftPos);
    this.flightTrailRight.update(dt, showRibbons, this.wingRightPos);

    // Cosmic stardust & slipstream sparks behind board tail
    this.flightTrailAccum += dt * (moveSpeed > 3 ? 34 * speedFactor : 10);
    while (this.flightTrailAccum >= 1) {
      this.flightTrailAccum -= 1;
      this._tmpA
        .copy(boardWorldPos)
        .addScaledVector(fwd, -0.78)
        .addScaledVector(this._tmpRight, (Math.random() - 0.5) * 0.56);
      this._tmpA.y += 0.08 + (Math.random() - 0.5) * 0.14;
      this._tmpVel
        .copy(fwd)
        .multiplyScalar(-3.2 - speedFactor * 2.8)
        .set(
          -fwd.x * (3.2 + speedFactor * 2.8) + (Math.random() - 0.5) * 1.4,
          -fwd.y * (3.2 + speedFactor * 2.8) + 0.25 + Math.random() * 0.75,
          -fwd.z * (3.2 + speedFactor * 2.8) + (Math.random() - 0.5) * 1.4,
        );

      this.particlePool.emit({
        sprite: Math.random() > 0.45 ? 'diamond' : 'spark',
        pos: this._tmpA,
        vel: this._tmpVel,
        drag: 2.5,
        life: 0.34 + Math.random() * 0.16,
        sizeStart: 0.22 + Math.random() * 0.14,
        sizeEnd: 0.03,
        colorStart: '#FFFFFF',
        colorEnd: '#7CE4FF',
        glow: 1.9,
        opacityStart: 0.85,
        opacityEnd: 0,
        rotSpeed: (Math.random() - 0.5) * 8,
        velocityStretch: 0.05,
      });
    }
  }

  public updateAbsorptionAura(
    active: boolean,
    chestWorldPos: THREE.Vector3,
    energyNorm: number,
    dt: number,
  ): void {
    this.absorbGroup.visible = active;
    if (!active) {
      this.absorbArcAccum = 0;
      return;
    }
    this.absorbGroup.position.copy(chestWorldPos);
    const pulse = 1 + Math.sin(this.time * 12) * 0.1 + energyNorm * 0.35;
    this.absorbCore.scale.setScalar(0.68 * pulse);
    this.absorbCoreMat.opacity = 0.2 + energyNorm * 0.26;
    this.absorbRing.rotation.x = this.time * 3.2;
    this.absorbRing.rotation.y = this.time * 4.4;
    this.absorbRing.scale.setScalar(0.9 * pulse);
    this.absorbRingMat.opacity = 0.4 + energyNorm * 0.38;

    if (energyNorm >= 0.65) {
      this.absorbArcAccum += dt * 7.5;
      if (this.absorbArcAccum >= 1) {
        this.absorbArcAccum -= 1;
        this.spawnBodySilverLightning(chestWorldPos, 1);
      }
    }
  }

  public triggerAbsorptionHit(centerWorldPos: THREE.Vector3): void {
    this.spawnBodySilverLightning(centerWorldPos, 3);
    this.impactPool.spawnShockRing(centerWorldPos, '#8CE0FF', 1.4, 0.35, 0.7, 0.26, 1.8);
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 0.75 + Math.random() * 0.5;
      this._tmpA.set(
        centerWorldPos.x + Math.cos(ang) * r,
        centerWorldPos.y + (Math.random() - 0.3) * 0.75,
        centerWorldPos.z + Math.sin(ang) * r,
      );
      this._tmpVel
        .subVectors(centerWorldPos, this._tmpA)
        .normalize()
        .multiplyScalar(5.2);
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'diamond' : 'spark',
        pos: this._tmpA,
        vel: this._tmpVel,
        drag: 1.5,
        life: 0.24,
        sizeStart: 0.26,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: '#9BE4FF',
        glow: 2.1,
        velocityStretch: 0.08,
      });
    }
  }

  private spawnBodySilverLightning(centerPos: THREE.Vector3, arcCount: number): void {
    for (let a = 0; a < arcCount; a++) {
      let slot = this.absorbArcs.find((arc) => !arc.active) ?? this.absorbArcs[0];
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 0.16 + Math.random() * 0.08;
      slot.start.set(
        centerPos.x + (Math.random() - 0.5) * 0.75,
        centerPos.y + (Math.random() - 0.5) * 1.1,
        centerPos.z + (Math.random() - 0.5) * 0.75,
      );
      slot.end.set(
        centerPos.x + (Math.random() - 0.5) * 0.75,
        centerPos.y + (Math.random() - 0.5) * 1.1,
        centerPos.z + (Math.random() - 0.5) * 0.75,
      );
      slot.ctrl0
        .lerpVectors(slot.start, slot.end, 0.33)
        .add(this._tmpA.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6));
      slot.ctrl1
        .lerpVectors(slot.start, slot.end, 0.67)
        .add(this._tmpB.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6));
      slot.beam.mesh.visible = true;
      slot.beam.setOpacity(0.95);
      slot.beam.updatePoints(slot.start, slot.end, 0.016, slot.ctrl0, slot.ctrl1, 0.14);
    }
  }

  /**
   * Sonic Blast (unlocked at 80 energy):
   * Fast-moving aerodynamic cosmic ring with crisp RobloxTrail slipstream & pulse echoes.
   */
  public spawnSonicBlast(origin: THREE.Vector3, dir: THREE.Vector3): void {
    const waveGroup = new THREE.Group();
    const normDir = dir.clone().normalize();
    waveGroup.position.copy(origin);
    waveGroup.lookAt(
      origin.x + normDir.x,
      origin.y + normDir.y,
      origin.z + normDir.z,
    );

    const mats: THREE.MeshBasicMaterial[] = [];

    const mainMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#EAF7FF').multiplyScalar(1.95),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mainRing = new THREE.Mesh(this.sonicTorusMainGeo, mainMat);

    const innerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7CE4FF').multiplyScalar(1.8),
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const innerRing = new THREE.Mesh(this.sonicTorusInnerGeo, innerMat);
    innerRing.position.z = 0.18;

    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#CFE8FF').multiplyScalar(1.5),
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const outerRing = new THREE.Mesh(this.sonicTorusOuterGeo, outerMat);
    outerRing.position.z = -0.14;

    mats.push(mainMat, innerMat, outerMat);
    waveGroup.add(outerRing, mainRing, innerRing);
    this.group.add(waveGroup);

    const trail = new RobloxTrail({
      maxPoints: 16,
      width: 0.72,
      colorStart: '#FFFFFF',
      colorEnd: '#7CE4FF',
      glow: 2.0,
      opacity: 0.85,
      lifetime: 0.24,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(trail.mesh);

    // Muzzle sonic shock cone
    this.impactPool.spawnShockRing(origin, '#A5E8FF', 0.35, 2.2, 0.9, 0.24, 1.9, normDir);

    this.sonicWaves.push({
      group: waveGroup,
      mainRing,
      innerRing,
      outerRing,
      trail,
      mats,
      pos: origin.clone(),
      dir: normDir,
      speed: 48,
      age: 0,
      maxAge: 0.68,
      trailAccum: 0,
      hitIds: new Set<string>(),
    });
  }

  public updateCosmicCharge(
    active: boolean,
    centerPos: THREE.Vector3,
    progress01: number,
  ): void {
    this.chargeGroup.visible = active;
    if (!active) return;
    this.chargeGroup.position.copy(centerPos);
    const s = 0.28 + progress01 * 0.98;
    this.chargeCore.scale.setScalar(s);
    this.chargeRing.scale.setScalar(s * 1.4);
    this.chargeRing.rotation.x = this.time * 6.5;
    this.chargeRing.rotation.y = this.time * 4.8;

    if (Math.random() < 0.45) {
      const ang = Math.random() * Math.PI * 2;
      this._tmpA.set(
        centerPos.x + Math.cos(ang) * (0.55 + (1 - progress01) * 0.45),
        centerPos.y + (Math.random() - 0.5) * 0.55,
        centerPos.z + Math.sin(ang) * (0.55 + (1 - progress01) * 0.45),
      );
      this._tmpVel.subVectors(centerPos, this._tmpA).multiplyScalar(4.2);
      this.particlePool.emit({
        sprite: 'diamond',
        pos: this._tmpA,
        vel: this._tmpVel,
        life: 0.2,
        sizeStart: 0.16,
        sizeEnd: 0.03,
        colorStart: '#FFFFFF',
        colorEnd: '#7CE4FF',
        glow: 1.9,
      });
    }
  }

  public spawnCosmicBlast(origin: THREE.Vector3, target: THREE.Vector3): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFFFFF').multiplyScalar(2.1),
        transparent: true,
        opacity: 0.98,
        toneMapped: false,
      }),
    );
    core.scale.setScalar(0.84);

    const halo = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#8CE0FF').multiplyScalar(1.75),
        transparent: true,
        opacity: 0.54,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    halo.scale.setScalar(1.52);

    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#E0F7FF').multiplyScalar(1.9),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    ring.scale.setScalar(1.08);

    group.add(halo, core, ring);
    group.position.copy(origin);
    this.group.add(group);

    const trail = new RobloxTrail({
      maxPoints: 18,
      width: 0.44,
      colorStart: '#FFFFFF',
      colorEnd: '#52C8FF',
      glow: 2.1,
      opacity: 0.9,
      lifetime: 0.28,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(trail.mesh);

    const vel = target.clone().sub(origin);
    if (vel.lengthSq() < 0.001) vel.set(0, 0, -1);
    vel.normalize().multiplyScalar(42);

    this.cosmicBlasts.push({
      group,
      core,
      halo,
      ring,
      trail,
      pos: origin.clone(),
      vel,
      age: 0,
      maxAge: 2.1,
      sparkAccum: 0,
    });
  }

  public spawnCosmicExplosion(pos: THREE.Vector3, radius = 4.0): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#DDF6FF').multiplyScalar(1.9),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this.burstRingGeo, ringMat);
    ring.position.y = 0.08;

    const domeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#96E2FF').multiplyScalar(1.65),
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const dome = new THREE.Mesh(this.domeGeo, domeMat);

    group.add(ring, dome);
    this.group.add(group);
    this.bursts.push({
      group,
      ring,
      ringMat,
      dome,
      domeMat,
      age: 0,
      duration: 0.46,
      targetScale: radius,
    });

    // Pro Roblox flared shock cones + radiant silver starburst
    this.impactPool.spawnShockRing(pos, '#FFFFFF', 0.45, radius * 1.05, 1.35, 0.34, 2.0);
    this.impactPool.spawnShockRing(pos, '#7CE4FF', 0.3, radius * 0.78, 0.95, 0.42, 1.8);

    this._tmpVel.set(0, 0, 0);
    this.particlePool.emit({
      sprite: 'starburst',
      pos,
      vel: this._tmpVel,
      life: 0.24,
      sizeStart: 1.4,
      sizeEnd: radius * 0.95,
      colorStart: '#FFFFFF',
      colorEnd: '#8CE0FF',
      glow: 2.3,
    });

    for (let i = 0; i < 20; i++) {
      const theta = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 9.5;
      this._tmpVel.set(
        Math.cos(theta) * spd,
        2.0 + Math.random() * 5.8,
        Math.sin(theta) * spd,
      );
      this.particlePool.emit({
        sprite: i % 3 === 0 ? 'spark' : 'diamond',
        pos,
        vel: this._tmpVel,
        accel: this._tmpB.set(0, -9.5, 0),
        drag: 1.4,
        life: 0.38 + Math.random() * 0.25,
        sizeStart: 0.28 + Math.random() * 0.16,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: '#7CE4FF',
        glow: 2.0,
        velocityStretch: 0.06,
      });
    }
  }

  /**
   * Dual Cosmic Beam:
   * Fires glowing dual RobloxBeams from each outstretched hand, converging tightly at the aim point.
   */
  public updateDualCosmicBeam(
    active: boolean,
    leftHandPos: THREE.Vector3,
    rightHandPos: THREE.Vector3,
    convergePos: THREE.Vector3,
    dt: number,
  ): void {
    this.dualBeamGroup.visible = active;
    if (!active) {
      this.dualBeamSparkAccum = 0;
      return;
    }

    const pulse = 1 + Math.sin(this.time * 28) * 0.14;
    this.leftBeamEnergy.width0 = 0.22 * pulse;
    this.leftBeamEnergy.width1 = 0.36 * pulse;
    this.leftBeamArc.width0 = 0.32 * pulse;
    this.leftBeamArc.width1 = 0.44 * pulse;

    this.rightBeamEnergy.width0 = 0.22 * pulse;
    this.rightBeamEnergy.width1 = 0.36 * pulse;
    this.rightBeamArc.width0 = 0.32 * pulse;
    this.rightBeamArc.width1 = 0.44 * pulse;

    this.leftBeamEnergy.updatePoints(leftHandPos, convergePos, dt);
    this.leftBeamArc.updatePoints(leftHandPos, convergePos, dt, undefined, undefined, 0.12);
    this.rightBeamEnergy.updatePoints(rightHandPos, convergePos, dt);
    this.rightBeamArc.updatePoints(rightHandPos, convergePos, dt, undefined, undefined, 0.12);

    this.leftHandFlare.position.copy(leftHandPos);
    this.leftHandFlare.scale.setScalar(0.56 * pulse);
    this.rightHandFlare.position.copy(rightHandPos);
    this.rightHandFlare.scale.setScalar(0.56 * pulse);

    this.convergeCore.position.copy(convergePos);
    this.convergeCore.scale.setScalar(0.88 * pulse);
    this.convergeHalo.position.copy(convergePos);
    this.convergeHalo.scale.setScalar(1.75 * pulse);
    this.convergeRing.position.copy(convergePos);
    this.convergeRing.scale.setScalar(1.42 * pulse);
    this.convergeRing.rotation.x = this.time * 8.2;
    this.convergeRing.rotation.y = this.time * 10.5;

    // Sparks flying off convergence focal point
    this.dualBeamSparkAccum += dt * 40;
    while (this.dualBeamSparkAccum >= 1) {
      this.dualBeamSparkAccum -= 1;
      const theta = Math.random() * Math.PI * 2;
      const spd = 3.5 + Math.random() * 6.8;
      this._tmpVel.set(
        Math.cos(theta) * spd,
        1.4 + Math.random() * 4.5,
        Math.sin(theta) * spd,
      );
      this.particlePool.emit({
        sprite: Math.random() > 0.35 ? 'spark' : 'diamond',
        pos: convergePos,
        vel: this._tmpVel,
        accel: this._tmpB.set(0, -7.5, 0),
        drag: 1.5,
        life: 0.32 + Math.random() * 0.14,
        sizeStart: 0.24 + Math.random() * 0.12,
        sizeEnd: 0.03,
        colorStart: '#FFFFFF',
        colorEnd: '#7CE4FF',
        glow: 2.1,
        velocityStretch: 0.07,
      });
    }
  }

  public update(
    dt: number,
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onSonicHit: (targetId: string, hitDir: THREE.Vector3) => void,
    onCosmicBlastImpact: (pos: THREE.Vector3, directTargetId: string | null) => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);

    // 1. Sonic Blast wind rings + RobloxTrail & pulse ring echoes
    for (let i = this.sonicWaves.length - 1; i >= 0; i--) {
      const w = this.sonicWaves[i];
      w.age += safeDt;
      const lifeT = THREE.MathUtils.clamp(w.age / w.maxAge, 0, 1);
      w.pos.addScaledVector(w.dir, w.speed * safeDt);
      w.group.position.copy(w.pos);

      const scale = 1 + lifeT * 0.95;
      w.group.scale.setScalar(scale);
      w.mainRing.rotation.z += safeDt * 10.5;
      w.innerRing.rotation.z -= safeDt * 14.0;
      w.outerRing.rotation.z += safeDt * 7.8;

      const fade = 1 - lifeT * 0.78;
      w.mats[0].opacity = 0.92 * fade;
      w.mats[1].opacity = 0.78 * fade;
      w.mats[2].opacity = 0.62 * fade;

      w.trail.update(safeDt, true, w.pos);

      // Emit crisp pixel sonic ring echoes & slipstream specks
      w.trailAccum += safeDt * 30;
      while (w.trailAccum >= 1) {
        w.trailAccum -= 1;
        this._tmpVel.copy(w.dir).multiplyScalar(4.5);
        this.particlePool.emit({
          sprite: 'ring',
          pos: w.pos,
          vel: this._tmpVel,
          drag: 3.0,
          life: 0.24,
          sizeStart: 1.55 * scale,
          sizeEnd: 2.35 * scale,
          colorStart: '#EAF7FF',
          colorEnd: '#7CE4FF',
          glow: 1.75,
          opacityStart: 0.55 * (1 - lifeT),
          opacityEnd: 0,
        });
      }

      // Hit probes along fast sonic wind ring
      const hitRadius = 2.25 + lifeT * 1.1;
      for (const probe of targetProbes) {
        if (w.hitIds.has(probe.id)) continue;
        this._tmpHead.set(
          probe.position.x,
          probe.position.y + probe.height * 0.85,
          probe.position.z,
        );
        const dx = this._tmpHead.x - w.pos.x;
        const dy = probe.position.y + probe.height * 0.52 - w.pos.y;
        const dz = this._tmpHead.z - w.pos.z;
        if (
          dx * dx + dy * dy + dz * dz <= hitRadius * hitRadius &&
          hasLineOfSight(
            w.pos.x,
            w.pos.y,
            w.pos.z,
            this._tmpHead.x,
            this._tmpHead.y,
            this._tmpHead.z,
          )
        ) {
          w.hitIds.add(probe.id);
          this.impactPool.spawnShockRing(this._tmpHead, '#FFFFFF', 0.35, 1.9, 0.8, 0.24, 1.9);
          onSonicHit(probe.id, w.dir.clone());
        }
      }

      const groundY = getGroundSurfaceY(w.pos.x, w.pos.z, w.pos.y + 1.0);
      if (w.age >= w.maxAge || w.pos.y < groundY - 0.2) {
        this.group.remove(w.group);
        this.group.remove(w.trail.mesh);
        w.trail.dispose();
        w.mats.forEach((m) => m.dispose());
        this.sonicWaves.splice(i, 1);
      }
    }

    // 2. Cosmic Blast projectiles
    for (let i = this.cosmicBlasts.length - 1; i >= 0; i--) {
      const b = this.cosmicBlasts[i];
      b.age += safeDt;
      b.pos.addScaledVector(b.vel, safeDt);
      b.group.position.copy(b.pos);
      b.ring.rotation.x += safeDt * 8;
      b.ring.rotation.y += safeDt * 6;
      b.trail.update(safeDt, true, b.pos);

      b.sparkAccum += safeDt * 28;
      while (b.sparkAccum >= 1) {
        b.sparkAccum -= 1;
        this._tmpVel.set(
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
        );
        this.particlePool.emit({
          sprite: 'diamond',
          pos: b.pos,
          vel: this._tmpVel,
          life: 0.26,
          sizeStart: 0.22,
          sizeEnd: 0.03,
          colorStart: '#FFFFFF',
          colorEnd: '#7CE4FF',
          glow: 2.0,
        });
      }

      let impacted = false;
      let hitTargetId: string | null = null;
      for (const probe of targetProbes) {
        this._tmpA.set(probe.position.x, probe.position.y + 0.95, probe.position.z);
        if (this._tmpA.distanceToSquared(b.pos) <= 1.25 * 1.25) {
          impacted = true;
          hitTargetId = probe.id;
          break;
        }
      }

      const groundY = getGroundSurfaceY(b.pos.x, b.pos.z, b.pos.y + 0.6);
      if (!impacted && b.pos.y <= groundY + 0.14) {
        b.pos.y = groundY + 0.14;
        impacted = true;
      }

      if (impacted || b.age >= b.maxAge) {
        if (impacted) {
          this.spawnCosmicExplosion(b.pos, 4.2);
          onCosmicBlastImpact(b.pos.clone(), hitTargetId);
        }
        this.group.remove(b.group);
        this.group.remove(b.trail.mesh);
        b.trail.dispose();
        (b.core.material as THREE.Material).dispose();
        (b.halo.material as THREE.Material).dispose();
        (b.ring.material as THREE.Material).dispose();
        this.cosmicBlasts.splice(i, 1);
      }
    }

    // 3. Pooled absorption silver lightning arcs
    for (let i = 0; i < this.absorbArcs.length; i++) {
      const arc = this.absorbArcs[i];
      if (!arc.active) continue;
      arc.age += safeDt;
      const t = arc.age / arc.maxAge;
      if (t >= 1) {
        arc.active = false;
        arc.beam.mesh.visible = false;
      } else {
        arc.beam.setOpacity(0.95 * (1 - t));
        arc.beam.updatePoints(arc.start, arc.end, safeDt, arc.ctrl0, arc.ctrl1, 0.1);
      }
    }

    // 4. Cosmic explosion shock domes & ground rings
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += safeDt;
      const t = THREE.MathUtils.clamp(b.age / b.duration, 0, 1);
      const ease = 1 - Math.pow(1 - t, 2.5);
      b.ring.scale.setScalar(0.35 + b.targetScale * ease);
      b.ringMat.opacity = 0.92 * (1 - t);
      b.dome.scale.setScalar(0.4 + b.targetScale * 0.6 * ease);
      b.domeMat.opacity = 0.48 * (1 - t);
      if (t >= 1) {
        this.group.remove(b.group);
        b.ringMat.dispose();
        b.domeMat.dispose();
        this.bursts.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    this.absorbGroup.visible = false;
    this.chargeGroup.visible = false;
    this.dualBeamGroup.visible = false;
    this.flightTrailLeft.reset();
    this.flightTrailRight.reset();
    this.particlePool.clear();
    this.impactPool.clear();

    for (const w of this.sonicWaves) {
      this.group.remove(w.group);
      this.group.remove(w.trail.mesh);
      w.trail.dispose();
      w.mats.forEach((m) => m.dispose());
    }
    this.sonicWaves.length = 0;

    for (const b of this.cosmicBlasts) {
      this.group.remove(b.group);
      this.group.remove(b.trail.mesh);
      b.trail.dispose();
      (b.core.material as THREE.Material).dispose();
      (b.halo.material as THREE.Material).dispose();
      (b.ring.material as THREE.Material).dispose();
    }
    this.cosmicBlasts.length = 0;

    for (const arc of this.absorbArcs) {
      arc.active = false;
      arc.beam.mesh.visible = false;
    }

    for (const br of this.bursts) {
      this.group.remove(br.group);
      br.ringMat.dispose();
      br.domeMat.dispose();
    }
    this.bursts.length = 0;
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.flightTrailLeft.dispose();
    this.flightTrailRight.dispose();
    this.leftBeamEnergy.dispose();
    this.leftBeamArc.dispose();
    this.rightBeamEnergy.dispose();
    this.rightBeamArc.dispose();
    for (const arc of this.absorbArcs) {
      arc.beam.dispose();
    }
    this.sphereGeo.dispose();
    this.ringGeo.dispose();
    this.sonicTorusMainGeo.dispose();
    this.sonicTorusInnerGeo.dispose();
    this.sonicTorusOuterGeo.dispose();
    this.burstRingGeo.dispose();
    this.domeGeo.dispose();
    this.absorbCoreMat.dispose();
    this.absorbRingMat.dispose();
    (this.chargeCore.material as THREE.Material).dispose();
    (this.chargeRing.material as THREE.Material).dispose();
    (this.leftHandFlare.material as THREE.Material).dispose();
    (this.rightHandFlare.material as THREE.Material).dispose();
    (this.convergeCore.material as THREE.Material).dispose();
    (this.convergeHalo.material as THREE.Material).dispose();
    (this.convergeRing.material as THREE.Material).dispose();
  }
}
