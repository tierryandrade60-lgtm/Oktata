import * as THREE from 'three';
import { getGroundSurfaceY, hasLineOfSight } from './physics';
import { buildMjolnirGroup, MjolnirRig } from './mjolnir';
import type { CombatTargetProbe } from './scarletWitchAbilities';
import {
  getPixelMandalaTexture,
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

export type MjolnirThrowPhase = 'idle' | 'outbound' | 'summon-wait' | 'returning';

interface TransientBolt {
  segments: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
  age: number;
  maxAge: number;
}

interface BifrostRuneFlash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
}

const BEAM_MAIN_SEGMENTS = 18;
const BEAM_BRANCH_COUNT = 10;
const BEAM_BRANCH_SEGS = 3;

/**
 * Thor Visual Effects & Mjolnir / Storm Lightning System:
 * 1. Mjolnir Combo electric slashes, arcs & thunder hits
 * 2. Mjolnir Throw spinning hammer + HDR lightning RobloxTrail + summon-back catch
 * 3. Lightning Slam ascent lightning bolts + Bifrost rune ground impact + shockwave cones
 * 4. Lightning Storm Beam: T-pose sky-to-Thor lightning channeling + dual HDR RobloxBeam core
 *    paired with jagged rectangular lightning & randomized branching arcs
 */
export class ThorVfxSystem {
  public readonly group = new THREE.Group();

  private readonly particlePool = new RobloxParticlePool(260, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(14, 16);

  // Spinning thrown Mjolnir + RobloxTrail
  private readonly hammerRig: MjolnirRig;
  private readonly hammerWrapper = new THREE.Group();
  private readonly hammerGlow: THREE.Mesh;
  private readonly hammerGlowMat: THREE.MeshBasicMaterial;
  private readonly hammerTrail: RobloxTrail;

  private throwPhase: MjolnirThrowPhase = 'idle';
  private throwElapsed = 0;
  private summonWaitTimer = 0;
  private hammerPos = new THREE.Vector3();
  private hammerPrevPos = new THREE.Vector3();
  private hammerDir = new THREE.Vector3(0, 0, -1);
  private hammerTargetId: string | null = null;
  private hammerAimDest = new THREE.Vector3();
  private hammerHitSent = false;
  private hammerSparkAccum = 0;

  // Ascent / Channel body aura ring
  private readonly auraGroup = new THREE.Group();
  private readonly auraRingMat: THREE.MeshBasicMaterial;

  // Lightning Storm Beam Pool (RobloxBeams + crisp jagged rectangular segments)
  private readonly beamGroup = new THREE.Group();
  private readonly stormEnergyBeam: RobloxBeam;
  private readonly stormLightningBeam: RobloxBeam;
  private readonly stormBranchBeams: RobloxBeam[] = [];
  private readonly rectUnitGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly mainCoreMat: THREE.MeshBasicMaterial;
  private readonly mainGlowMat: THREE.MeshBasicMaterial;
  private readonly branchMat: THREE.MeshBasicMaterial;
  private readonly beamMainCores: THREE.Mesh[] = [];
  private readonly beamMainGlows: THREE.Mesh[] = [];
  private readonly beamBranchSegs: THREE.Mesh[] = [];
  private readonly beamNodes: THREE.Vector3[] = [];
  private readonly branchData: Array<{
    anchorIdx: number;
    nodes: THREE.Vector3[];
    active: boolean;
  }> = [];
  private beamRegenTimer = 0;
  private beamSparkAccum = 0;

  // Transient jagged bolts & Bifrost rune decals
  private readonly transientBolts: TransientBolt[] = [];
  private readonly runeFlashes: BifrostRuneFlash[] = [];
  private readonly runePlaneGeo = new THREE.PlaneGeometry(1, 1);

  private time = 0;
  private readonly _tmpA = new THREE.Vector3();
  private readonly _tmpB = new THREE.Vector3();
  private readonly _tmpC = new THREE.Vector3();
  private readonly _tmpD = new THREE.Vector3();
  private readonly _tmpE = new THREE.Vector3();
  private readonly _tmpMid = new THREE.Vector3();
  private readonly _tmpRight = new THREE.Vector3();
  private readonly _tmpUp = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpRot = new THREE.Euler();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.runePlaneGeo.rotateX(-Math.PI * 0.5);
    this.group.add(this.particlePool.mesh, this.impactPool.group);

    this.hammerRig = buildMjolnirGroup(1.06);
    this.hammerWrapper.add(this.hammerRig.group);

    this.hammerGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7CE4FF').multiplyScalar(1.9),
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.hammerGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      this.hammerGlowMat,
    );
    this.hammerGlow.position.set(0, 0.24, 0);
    this.hammerWrapper.add(this.hammerGlow);
    this.hammerWrapper.visible = false;
    this.group.add(this.hammerWrapper);

    this.hammerTrail = new RobloxTrail({
      maxPoints: 20,
      width: 0.46,
      colorStart: '#FFFFFF',
      colorEnd: '#38BDF8',
      glow: 2.2,
      opacity: 0.94,
      lifetime: 0.3,
      texture: 'lightning',
    });
    this.group.add(this.hammerTrail.mesh);

    // Body lightning aura ring
    this.auraRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7CE4FF').multiplyScalar(1.85),
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const auraRingA = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.038, 6, 24), this.auraRingMat);
    auraRingA.rotation.x = Math.PI * 0.44;
    const auraRingB = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 6, 20), this.auraRingMat);
    auraRingB.rotation.set(Math.PI * 0.35, 0, Math.PI * 0.32);
    this.auraGroup.add(auraRingA, auraRingB);
    this.auraGroup.visible = false;
    this.group.add(this.auraGroup);

    // Storm Beam primary HDR RobloxBeams + crackling branches
    this.stormEnergyBeam = new RobloxBeam({
      texture: 'energy',
      color0: '#FFFFFF',
      color1: '#38BDF8',
      width0: 0.42,
      width1: 0.58,
      glow: 2.25,
      opacity: 0.94,
      segments: 18,
      textureSpeed: 9.5,
      textureRepeat: 3.0,
    });
    this.stormLightningBeam = new RobloxBeam({
      texture: 'lightning',
      color0: '#E0FAFF',
      color1: '#60D8FF',
      width0: 0.54,
      width1: 0.68,
      glow: 2.4,
      opacity: 0.88,
      segments: 18,
      textureSpeed: 13.0,
      textureRepeat: 2.4,
    });
    this.beamGroup.add(this.stormEnergyBeam.mesh, this.stormLightningBeam.mesh);

    for (let i = 0; i < 4; i++) {
      const bBeam = new RobloxBeam({
        texture: 'lightning',
        color0: '#FFFFFF',
        color1: '#38BDF8',
        width0: 0.18,
        width1: 0.08,
        glow: 2.2,
        opacity: 0.9,
        segments: 6,
        textureSpeed: 11,
        textureRepeat: 1.5,
      });
      this.stormBranchBeams.push(bBeam);
      this.beamGroup.add(bBeam.mesh);
    }

    // Lightning Storm Beam rectangular segment pool for crisp pixel jagged core
    this.mainCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFFFFF').multiplyScalar(2.15),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.mainGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38BDF8').multiplyScalar(1.85),
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.branchMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7CE4FF').multiplyScalar(1.95),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    for (let i = 0; i <= BEAM_MAIN_SEGMENTS; i++) {
      this.beamNodes.push(new THREE.Vector3());
    }
    for (let i = 0; i < BEAM_MAIN_SEGMENTS; i++) {
      const core = new THREE.Mesh(this.rectUnitGeo, this.mainCoreMat);
      const glow = new THREE.Mesh(this.rectUnitGeo, this.mainGlowMat);
      this.beamMainCores.push(core);
      this.beamMainGlows.push(glow);
      this.beamGroup.add(glow, core);
    }

    for (let b = 0; b < BEAM_BRANCH_COUNT; b++) {
      const nodes: THREE.Vector3[] = [];
      for (let n = 0; n <= BEAM_BRANCH_SEGS; n++) {
        nodes.push(new THREE.Vector3());
      }
      this.branchData.push({
        anchorIdx: 2 + (b % (BEAM_MAIN_SEGMENTS - 3)),
        nodes,
        active: false,
      });
      for (let s = 0; s < BEAM_BRANCH_SEGS; s++) {
        const seg = new THREE.Mesh(this.rectUnitGeo, this.branchMat);
        seg.visible = false;
        this.beamBranchSegs.push(seg);
        this.beamGroup.add(seg);
      }
    }
    this.beamGroup.visible = false;
    this.group.add(this.beamGroup);
  }

  public getThrowPhase(): MjolnirThrowPhase {
    return this.throwPhase;
  }

  public isHammerAway(): boolean {
    return this.throwPhase !== 'idle';
  }

  public launchMjolnirThrow(
    startPos: THREE.Vector3,
    aimPoint: THREE.Vector3,
    targetId: string | null,
  ): void {
    this.throwPhase = 'outbound';
    this.throwElapsed = 0;
    this.summonWaitTimer = 0;
    this.hammerHitSent = false;
    this.hammerSparkAccum = 0;
    this.hammerPos.copy(startPos);
    this.hammerPrevPos.copy(startPos);
    this.hammerTargetId = targetId;
    this.hammerAimDest.copy(aimPoint);

    this.hammerDir.subVectors(aimPoint, startPos);
    if (this.hammerDir.lengthSq() < 1e-4) {
      this.hammerDir.set(0, 0, -1);
    } else {
      this.hammerDir.normalize();
    }

    this.hammerTrail.reset(startPos);
    this.hammerWrapper.position.copy(startPos);
    this.hammerWrapper.visible = true;
    this.impactPool.spawnShockRing(startPos, '#7CE4FF', 0.25, 1.5, 0.7, 0.22, 1.9, this.hammerDir);
  }

  public spawnComboSlash(pos: THREE.Vector3, forward: THREE.Vector3, step: 1 | 2 | 3): void {
    const scale = step === 3 ? 3.2 : step === 2 ? 2.15 : 1.75;
    const hitCenter = this._tmpA.copy(pos).addScaledVector(forward, 1.05);
    hitCenter.y += 1.05;

    const yaw = Math.atan2(forward.x, forward.z);
    const roll = step === 3 ? 0.55 : step === 2 ? -0.45 : 0.35;
    this._tmpRot.set(0.22, yaw + Math.PI, roll);
    this.impactPool.spawnSlash(
      hitCenter,
      this._tmpRot,
      step === 3 ? '#FFFFFF' : '#6CE2FF',
      0.55,
      scale * 0.92,
      step === 3 ? 0.28 : 0.22,
      step % 2 === 0 ? -11 : 11,
      2.15,
    );

    this.spawnThunderBurst(hitCenter, scale, step === 3 ? 0.42 : 0.28);

    const side = this._tmpB.set(-forward.z, 0, forward.x).normalize();
    const pStart = hitCenter.clone().addScaledVector(side, -1.1 * (step === 3 ? 1.4 : 1));
    const pEnd = hitCenter.clone().addScaledVector(side, 1.1 * (step === 3 ? 1.4 : 1));
    if (step === 3) {
      pStart.y += 1.5;
      pEnd.y -= 0.7;
    }
    this.spawnJaggedBolt(pStart, pEnd, step === 3 ? 0.08 : 0.055, 7, 0.22, '#9BEBFF');
  }

  public spawnThunderBurst(pos: THREE.Vector3, maxScale = 2.6, duration = 0.34): void {
    this.impactPool.spawnShockRing(pos, '#56D4FF', 0.35, maxScale, 1.1, duration, 2.1);
    this.impactPool.spawnShockRing(pos, '#FFFFFF', 0.25, maxScale * 0.65, 0.7, duration * 0.75, 2.25);

    this._tmpVel.set(0, 0, 0);
    this.particlePool.emit({
      sprite: 'starburst',
      pos,
      vel: this._tmpVel,
      life: 0.22,
      sizeStart: 0.85,
      sizeEnd: maxScale * 0.9,
      colorStart: '#FFFFFF',
      colorEnd: '#56D4FF',
      glow: 2.3,
    });

    const count = maxScale > 4 ? 26 : maxScale > 2.5 ? 16 : 10;
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI * 0.65;
      const spd = (maxScale > 4 ? 13 : 8.5) * (0.55 + Math.random() * 0.7);
      this._tmpVel.set(
        Math.cos(theta) * Math.cos(phi) * spd,
        Math.sin(phi) * spd + 2.4,
        Math.sin(theta) * Math.cos(phi) * spd,
      );
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'bolt' : 'spark',
        pos,
        vel: this._tmpVel,
        accel: this._tmpE.set(0, -14, 0),
        drag: 1.4,
        life: 0.26 + Math.random() * 0.18,
        sizeStart: 0.28 + Math.random() * 0.14,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: '#38BDF8',
        glow: 2.15,
        velocityStretch: 0.08,
      });
    }
  }

  /**
   * Spawns a transient jagged lightning bolt made of HDR connected thin rectangular segments.
   */
  public spawnJaggedBolt(
    start: THREE.Vector3,
    end: THREE.Vector3,
    thickness = 0.065,
    segCount = 8,
    duration = 0.24,
    colorHex = '#7CE4FF',
  ): void {
    const segments: THREE.Mesh[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];

    const totalVec = this._tmpB.subVectors(end, start);
    const totalLen = Math.max(0.2, totalVec.length());
    const dir = this._tmpC.copy(totalVec).divideScalar(totalLen);
    const perpA = this._tmpD.set(-dir.z, 0.2, dir.x);
    if (perpA.lengthSq() < 1e-4) perpA.set(1, 0, 0);
    perpA.normalize();
    const perpB = this._tmpE.crossVectors(dir, perpA).normalize();

    let prev = start.clone();
    for (let i = 1; i <= segCount; i++) {
      const t = i / segCount;
      const curr = new THREE.Vector3().lerpVectors(start, end, t);
      if (i < segCount) {
        const jitterAmp = Math.sin(t * Math.PI) * Math.min(0.85, totalLen * 0.12);
        curr.addScaledVector(perpA, (Math.random() - 0.5) * 2 * jitterAmp);
        curr.addScaledVector(perpB, (Math.random() - 0.5) * 2 * jitterAmp);
      }

      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(i % 2 === 0 ? '#FFFFFF' : colorHex).multiplyScalar(2.05),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.rectUnitGeo, mat);
      this.orientRectSegment(mesh, prev, curr, thickness);
      this.group.add(mesh);
      segments.push(mesh);
      mats.push(mat);
      prev = curr;
    }

    this.transientBolts.push({
      segments,
      mats,
      age: 0,
      maxAge: duration,
    });
  }

  public spawnGroundToThorBolt(groundPos: THREE.Vector3, thorTorsoPos: THREE.Vector3): void {
    this.spawnJaggedBolt(groundPos, thorTorsoPos, 0.072, 8, 0.24, '#6CE2FF');
    this.spawnThunderBurst(groundPos, 1.35, 0.22);
  }

  public spawnSkyToTargetBolt(targetPos: THREE.Vector3): void {
    const skyStart = new THREE.Vector3(
      targetPos.x + (Math.random() - 0.5) * 2.2,
      targetPos.y + 13.5,
      targetPos.z + (Math.random() - 0.5) * 2.2,
    );
    this.spawnJaggedBolt(skyStart, targetPos, 0.095, 10, 0.34, '#7CE4FF');
    this.spawnThunderBurst(targetPos, 2.2, 0.32);
  }

  public spawnSlamImpact(pos: THREE.Vector3, radius: number): void {
    this.spawnThunderBurst(pos, radius * 1.02, 0.48);
    this.spawnThunderBurst(pos, radius * 0.62, 0.32);

    // Bifrost pixel rune shock decal on the ground
    const runeMat = new THREE.MeshBasicMaterial({
      map: getPixelMandalaTexture(),
      color: new THREE.Color('#7CE4FF').multiplyScalar(1.95),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const runeMesh = new THREE.Mesh(this.runePlaneGeo, runeMat);
    runeMesh.position.set(pos.x, pos.y + 0.06, pos.z);
    runeMesh.scale.setScalar(1.2);
    this.group.add(runeMesh);
    this.runeFlashes.push({
      mesh: runeMesh,
      mat: runeMat,
      age: 0,
      maxAge: 0.65,
      maxScale: radius * 1.45,
    });

    const skyStart = new THREE.Vector3(pos.x, pos.y + 16, pos.z);
    this.spawnJaggedBolt(skyStart, pos, 0.16, 12, 0.4, '#9BEBFF');
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.55;
      const rEnd = radius * (0.72 + Math.random() * 0.25);
      const endPt = new THREE.Vector3(
        pos.x + Math.cos(ang) * rEnd,
        pos.y + 0.18,
        pos.z + Math.sin(ang) * rEnd,
      );
      this.spawnJaggedBolt(
        new THREE.Vector3(pos.x, pos.y + 0.45, pos.z),
        endPt,
        0.075,
        7,
        0.26,
        '#7CE4FF',
      );
    }
  }

  public spawnSkyChannelBolt(thorPos: THREE.Vector3): void {
    const skyStart = new THREE.Vector3(
      thorPos.x + (Math.random() - 0.5) * 4.5,
      thorPos.y + 15.5,
      thorPos.z + (Math.random() - 0.5) * 4.5,
    );
    const targetBody = new THREE.Vector3(
      thorPos.x + (Math.random() - 0.5) * 0.35,
      thorPos.y + 1.15 + Math.random() * 0.35,
      thorPos.z + (Math.random() - 0.5) * 0.35,
    );
    this.spawnJaggedBolt(skyStart, targetBody, 0.075, 10, 0.19, '#7CE4FF');
  }

  /**
   * Updates Thor's forward Lightning Storm Beam built from dual HDR RobloxBeams,
   * jagged pixel lightning core segments, and crackling randomized branches.
   */
  public updateStormBeam(
    active: boolean,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    beamLength: number,
    dt: number,
  ): void {
    if (!active) {
      this.beamGroup.visible = false;
      this.beamSparkAccum = 0;
      return;
    }

    this.beamGroup.visible = true;
    const safeDt = Math.min(dt, 0.05);
    this.beamRegenTimer -= safeDt;
    const regenStep = this.beamRegenTimer <= 0;
    if (regenStep) {
      this.beamRegenTimer = 0.036;
    }

    const pulse = 1 + Math.sin(this.time * 42) * 0.14;
    this._tmpA.copy(origin).addScaledVector(dir, beamLength);
    this.stormEnergyBeam.width0 = 0.38 * pulse;
    this.stormEnergyBeam.width1 = 0.56 * pulse;
    this.stormLightningBeam.width0 = 0.52 * pulse;
    this.stormLightningBeam.width1 = 0.68 * pulse;
    this.stormEnergyBeam.updatePoints(origin, this._tmpA, safeDt);
    this.stormLightningBeam.updatePoints(origin, this._tmpA, safeDt, undefined, undefined, 0.22);

    this._tmpRight.crossVectors(dir, this._worldUp);
    if (this._tmpRight.lengthSq() < 1e-4) {
      this._tmpRight.set(1, 0, 0);
    } else {
      this._tmpRight.normalize();
    }
    this._tmpUp.crossVectors(this._tmpRight, dir).normalize();

    this.beamNodes[0].copy(origin);
    const stepLen = beamLength / BEAM_MAIN_SEGMENTS;
    for (let i = 1; i <= BEAM_MAIN_SEGMENTS; i++) {
      const n = this.beamNodes[i];
      n.copy(origin).addScaledVector(dir, i * stepLen);
      if (i < BEAM_MAIN_SEGMENTS) {
        const edgeFade = Math.min(1, i * 0.35) * (1 - (i / BEAM_MAIN_SEGMENTS) * 0.15);
        const waveA =
          Math.sin(this.time * 42 + i * 1.9) * 0.24 +
          (regenStep ? (Math.random() - 0.5) * 0.44 : Math.cos(this.time * 63 + i * 3.7) * 0.14);
        const waveB =
          Math.cos(this.time * 37 + i * 2.4) * 0.22 +
          (regenStep ? (Math.random() - 0.5) * 0.44 : Math.sin(this.time * 58 + i * 2.9) * 0.14);
        n.addScaledVector(this._tmpRight, waveA * edgeFade);
        n.addScaledVector(this._tmpUp, waveB * edgeFade);
      }
    }

    for (let i = 0; i < BEAM_MAIN_SEGMENTS; i++) {
      const p0 = this.beamNodes[i];
      const p1 = this.beamNodes[i + 1];
      const coreThickness = 0.078 + Math.sin(this.time * 52 + i) * 0.016;
      const glowThickness = coreThickness * 2.25;
      this.orientRectSegment(this.beamMainCores[i], p0, p1, coreThickness);
      this.orientRectSegment(this.beamMainGlows[i], p0, p1, glowThickness);
    }

    for (let b = 0; b < BEAM_BRANCH_COUNT; b++) {
      const br = this.branchData[b];
      if (regenStep) {
        br.active = Math.random() < 0.75;
        if (br.active) {
          br.anchorIdx = 1 + Math.floor(Math.random() * (BEAM_MAIN_SEGMENTS - 2));
          const anchor = this.beamNodes[br.anchorIdx];
          br.nodes[0].copy(anchor);
          const angle = Math.random() * Math.PI * 2;
          const outDir = this._tmpB
            .copy(dir)
            .multiplyScalar(0.75 + Math.random() * 0.45)
            .addScaledVector(this._tmpRight, Math.cos(angle) * (0.65 + Math.random() * 0.85))
            .addScaledVector(this._tmpUp, Math.sin(angle) * (0.65 + Math.random() * 0.85))
            .normalize();
          const bLen = 1.6 + Math.random() * 2.2;
          this._tmpC.copy(anchor);
          for (let s = 1; s <= BEAM_BRANCH_SEGS; s++) {
            this._tmpC
              .addScaledVector(outDir, bLen / BEAM_BRANCH_SEGS)
              .addScaledVector(this._tmpRight, (Math.random() - 0.5) * 0.42)
              .addScaledVector(this._tmpUp, (Math.random() - 0.5) * 0.42);
            br.nodes[s].copy(this._tmpC);
          }
        }
      } else if (br.active) {
        const delta = this._tmpB.subVectors(this.beamNodes[br.anchorIdx], br.nodes[0]);
        for (let s = 0; s <= BEAM_BRANCH_SEGS; s++) {
          br.nodes[s].add(delta);
        }
      }

      for (let s = 0; s < BEAM_BRANCH_SEGS; s++) {
        const mesh = this.beamBranchSegs[b * BEAM_BRANCH_SEGS + s];
        mesh.visible = br.active;
        if (br.active) {
          const thick = 0.048 * (1 - s * 0.22);
          this.orientRectSegment(mesh, br.nodes[s], br.nodes[s + 1], thick);
        }
      }

      if (b < this.stormBranchBeams.length) {
        const bBeam = this.stormBranchBeams[b];
        bBeam.mesh.visible = br.active;
        if (br.active) {
          bBeam.updatePoints(
            br.nodes[0],
            br.nodes[BEAM_BRANCH_SEGS],
            safeDt,
            br.nodes[1],
            br.nodes[2],
            0.16,
          );
        }
      }
    }

    this.beamSparkAccum += safeDt * 38;
    while (this.beamSparkAccum >= 1) {
      this.beamSparkAccum -= 1;
      const frac = Math.random();
      this._tmpC.copy(origin).addScaledVector(dir, frac * beamLength);
      this._tmpVel.set(
        (Math.random() - 0.5) * 5.2,
        (Math.random() - 0.5) * 5.2,
        (Math.random() - 0.5) * 5.2,
      );
      this.particlePool.emit({
        sprite: Math.random() > 0.4 ? 'bolt' : 'spark',
        pos: this._tmpC,
        vel: this._tmpVel,
        drag: 2.0,
        life: 0.22,
        sizeStart: 0.28,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: '#38BDF8',
        glow: 2.2,
        velocityStretch: 0.07,
      });
    }

    this.mainCoreMat.opacity = 0.88 + Math.sin(this.time * 60) * 0.12;
    this.mainGlowMat.opacity = 0.52 + Math.cos(this.time * 48) * 0.16;
  }

  private orientRectSegment(
    mesh: THREE.Mesh,
    a: THREE.Vector3,
    b: THREE.Vector3,
    thickness: number,
  ): void {
    this._tmpMid.addVectors(a, b).multiplyScalar(0.5);
    mesh.position.copy(this._tmpMid);
    const len = a.distanceTo(b);
    mesh.scale.set(thickness, thickness, Math.max(0.05, len));
    mesh.lookAt(b);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerRightHandPos: THREE.Vector3,
    auraActive: boolean,
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onHammerImpact: (targetId: string | null, hitDir: THREE.Vector3, hitPos: THREE.Vector3) => void,
    onHammerSummonStart: () => void,
    onHammerCatch: () => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);

    if (auraActive) {
      this.auraGroup.visible = true;
      this.auraGroup.position.set(playerPos.x, playerPos.y + 1.05, playerPos.z);
      this.auraGroup.rotation.y += safeDt * 12;
      this.auraRingMat.opacity = 0.52 + Math.sin(this.time * 28) * 0.18;
    } else {
      this.auraGroup.visible = false;
    }

    // 1. Update Mjolnir Throw + HDR lightning trail
    if (this.throwPhase !== 'idle') {
      this.throwElapsed += safeDt;
      this.hammerPrevPos.copy(this.hammerPos);

      if (this.throwPhase === 'outbound') {
        const dest = this._tmpA.copy(this.hammerAimDest);
        if (this.hammerTargetId) {
          for (let i = 0; i < targetProbes.length; i++) {
            const p = targetProbes[i];
            if (p.id === this.hammerTargetId) {
              dest.set(p.position.x, p.position.y + 1.1, p.position.z);
              break;
            }
          }
        }
        const toDest = this._tmpB.subVectors(dest, this.hammerPos);
        const dist = toDest.length();
        const speed = 34;
        if (dist > 0.01) {
          this.hammerDir.copy(toDest).divideScalar(dist);
        }
        const step = Math.min(dist, speed * safeDt);
        this.hammerPos.addScaledVector(this.hammerDir, step);

        let hitProbe: CombatTargetProbe | null = null;
        for (let i = 0; i < targetProbes.length; i++) {
          const p = targetProbes[i];
          this._tmpC.set(p.position.x, p.position.y + 1.08, p.position.z);
          if (this._tmpC.distanceToSquared(this.hammerPos) <= 1.32 * 1.32) {
            hitProbe = p;
            break;
          }
        }
        const hitWall = !hasLineOfSight(
          this.hammerPrevPos.x,
          this.hammerPrevPos.y,
          this.hammerPrevPos.z,
          this.hammerPos.x,
          this.hammerPos.y,
          this.hammerPos.z,
        );

        if (hitProbe || dist <= 0.45 || hitWall || this.throwElapsed >= 0.85) {
          if (!this.hammerHitSent) {
            this.hammerHitSent = true;
            this.spawnThunderBurst(this.hammerPos, 3.3, 0.36);
            this.spawnSkyToTargetBolt(this.hammerPos);
            onHammerImpact(hitProbe?.id ?? null, this.hammerDir, this.hammerPos);
          }
          this.throwPhase = 'summon-wait';
          this.summonWaitTimer = 0.22;
          onHammerSummonStart();
        }
      } else if (this.throwPhase === 'summon-wait') {
        this.summonWaitTimer -= safeDt;
        this.hammerWrapper.rotation.z += safeDt * 18;
        if (this.summonWaitTimer <= 0) {
          this.throwPhase = 'returning';
        }
      } else if (this.throwPhase === 'returning') {
        const toHand = this._tmpA.subVectors(playerRightHandPos, this.hammerPos);
        const dist = toHand.length();
        const retSpeed = 38;
        if (dist > 0.01) {
          this.hammerDir.copy(toHand).divideScalar(dist);
        }
        const step = Math.min(dist, retSpeed * safeDt);
        this.hammerPos.addScaledVector(this.hammerDir, step);

        const gY = getGroundSurfaceY(this.hammerPos.x, this.hammerPos.z, this.hammerPos.y + 0.5);
        if (this.hammerPos.y < gY + 0.38) {
          this.hammerPos.y = gY + 0.38;
        }

        if (dist <= 1.05 || this.throwElapsed >= 3.0) {
          this.throwPhase = 'idle';
          this.hammerWrapper.visible = false;
          this.hammerTrail.update(safeDt, false, this.hammerPos);
          this.spawnThunderBurst(playerRightHandPos, 1.45, 0.24);
          onHammerCatch();
        }
      }

      if (this.throwPhase !== 'idle') {
        this.hammerWrapper.position.copy(this.hammerPos);
        this.hammerWrapper.rotation.x += safeDt * 24;
        this.hammerWrapper.rotation.y += safeDt * 12;
        this.hammerTrail.update(safeDt, true, this.hammerPos);

        this.hammerSparkAccum += safeDt * 30;
        while (this.hammerSparkAccum >= 1) {
          this.hammerSparkAccum -= 1;
          this._tmpVel.set(
            (Math.random() - 0.5) * 3.0,
            (Math.random() - 0.5) * 3.0,
            (Math.random() - 0.5) * 3.0,
          );
          this.particlePool.emit({
            sprite: 'bolt',
            pos: this.hammerPos,
            vel: this._tmpVel,
            life: 0.22,
            sizeStart: 0.24,
            sizeEnd: 0.04,
            colorStart: '#FFFFFF',
            colorEnd: '#38BDF8',
            glow: 2.1,
          });
        }
      }
    }

    // 2. Update Transient Jagged Bolts
    for (let i = this.transientBolts.length - 1; i >= 0; i--) {
      const tb = this.transientBolts[i];
      tb.age += safeDt;
      const t = tb.age / tb.maxAge;
      if (t >= 1) {
        for (let s = 0; s < tb.segments.length; s++) {
          this.group.remove(tb.segments[s]);
          tb.mats[s].dispose();
        }
        this.transientBolts.splice(i, 1);
        continue;
      }
      const op = 1 - t;
      for (let s = 0; s < tb.mats.length; s++) {
        tb.mats[s].opacity = op * 0.96;
      }
    }

    // 3. Update Bifrost Rune Slam Flashes
    for (let i = this.runeFlashes.length - 1; i >= 0; i--) {
      const rf = this.runeFlashes[i];
      rf.age += safeDt;
      const t = rf.age / rf.maxAge;
      if (t >= 1) {
        this.group.remove(rf.mesh);
        rf.mat.dispose();
        this.runeFlashes.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        rf.mesh.scale.setScalar(1.2 + ease * rf.maxScale);
        rf.mesh.rotation.y += safeDt * 2.5;
        rf.mat.opacity = 0.92 * Math.pow(1 - t, 1.4);
      }
    }
  }

  public clearAll(): void {
    this.throwPhase = 'idle';
    this.hammerTargetId = null;
    this.hammerWrapper.visible = false;
    this.hammerTrail.reset();
    this.auraGroup.visible = false;
    this.beamGroup.visible = false;
    this.particlePool.clear();
    this.impactPool.clear();

    for (const tb of this.transientBolts) {
      for (let s = 0; s < tb.segments.length; s++) {
        this.group.remove(tb.segments[s]);
        tb.mats[s].dispose();
      }
    }
    this.transientBolts.length = 0;

    for (const rf of this.runeFlashes) {
      this.group.remove(rf.mesh);
      rf.mat.dispose();
    }
    this.runeFlashes.length = 0;
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.hammerRig.dispose();
    this.hammerGlowMat.dispose();
    this.hammerGlow.geometry.dispose();
    this.hammerTrail.dispose();
    this.stormEnergyBeam.dispose();
    this.stormLightningBeam.dispose();
    for (const bBeam of this.stormBranchBeams) {
      bBeam.dispose();
    }
    this.auraRingMat.dispose();
    this.rectUnitGeo.dispose();
    this.runePlaneGeo.dispose();
    this.mainCoreMat.dispose();
    this.mainGlowMat.dispose();
    this.branchMat.dispose();
  }
}
