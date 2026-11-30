import * as THREE from 'three';
import {
  createSeededRng,
  hashSeed,
  resolveBallisticImpulse,
} from './impactSystem';
import {
  getActiveWorldMaxBound,
  getGroundSurfaceY,
  resolveRagdollObstacleBounce,
} from './physics';
import { R16Rig } from './r16Character';

const GRAVITY = -28.0;
const SUBSTEPS = 5;
const CONSTRAINT_ITERS = 4;

// Node indices in the articulated 17-particle skeleton
export const RAGDOLL_NODE = {
  PELVIS: 0,
  HIP_L: 1,
  HIP_R: 2,
  PELVIS_FWD: 3,
  CHEST_BASE: 4,
  SHOULDER_L: 5,
  SHOULDER_R: 6,
  CHEST_FWD: 7,
  HEAD: 8,
  ELBOW_L: 9,
  HAND_L: 10,
  ELBOW_R: 11,
  HAND_R: 12,
  KNEE_L: 13,
  FOOT_L: 14,
  KNEE_R: 15,
  FOOT_R: 16,
} as const;

const NODE_COUNT = 17;

interface DistEdge {
  a: number;
  b: number;
  rest: number;
  stiffness: number;
}

const IDENTITY_QUAT = new THREE.Quaternion();

const BONE_COUNT = 15; // bodyPivot, pelvis, waist, chest, head, left/right UpperArm, LowerArm, Hand, UpperLeg, LowerLeg, Foot

export class R16Ragdoll {
  private readonly rig: R16Rig;
  public active = false;

  // Articulated simulation arrays (zero per-frame heap allocations)
  private readonly px = new Float64Array(NODE_COUNT);
  private readonly py = new Float64Array(NODE_COUNT);
  private readonly pz = new Float64Array(NODE_COUNT);
  private readonly ox = new Float64Array(NODE_COUNT);
  private readonly oy = new Float64Array(NODE_COUNT);
  private readonly oz = new Float64Array(NODE_COUNT);
  private readonly vx = new Float64Array(NODE_COUNT);
  private readonly vy = new Float64Array(NODE_COUNT);
  private readonly vz = new Float64Array(NODE_COUNT);
  private readonly invMass = new Float64Array(NODE_COUNT);
  private readonly radius = new Float64Array(NODE_COUNT);
  private readonly restitution = new Float64Array(NODE_COUNT);
  private readonly nodeGrounded = new Uint8Array(NODE_COUNT);
  private readonly floorClamped = new Uint8Array(NODE_COUNT);
  private readonly step1Vy = new Float64Array(NODE_COUNT);

  private readonly rigHipX: number;
  private readonly rigShoulderX: number;
  private readonly edges: DistEdge[] = [];

  private readonly pelvisWorldPos = new THREE.Vector3();
  private readonly pelvisVel = new THREE.Vector3();
  private readonly feetRefPos = new THREE.Vector3();

  private elapsedTime = 0;
  private settleTime = 0;
  private groundedContact = false;
  private settled = false;
  private bounceCount = 0;
  private pendingImpactSpeed = 0;
  private readonly pendingImpactPos = new THREE.Vector3();
  private readonly _impactOut = { pos: new THREE.Vector3(), speed: 0 };
  private rngState = 0x6d2b79f5;

  // Recovery pose snapshot for smooth ragdoll -> animator blend
  private hasRecoverySnapshot = false;
  private readonly recPelvisPos = new THREE.Vector3();
  private readonly recRootPos = new THREE.Vector3();
  private readonly recQuats: THREE.Quaternion[] = Array.from(
    { length: BONE_COUNT },
    () => new THREE.Quaternion(),
  );

  // Reusable math scratch objects (zero GC)
  private readonly _vRight = new THREE.Vector3();
  private readonly _vUp = new THREE.Vector3();
  private readonly _vBack = new THREE.Vector3();
  private readonly _vFwd = new THREE.Vector3();
  private readonly _cRight = new THREE.Vector3();
  private readonly _cUp = new THREE.Vector3();
  private readonly _cBack = new THREE.Vector3();
  private readonly _vA = new THREE.Vector3();
  private readonly _vB = new THREE.Vector3();
  private readonly _vC = new THREE.Vector3();
  private readonly _mat = new THREE.Matrix4();
  private readonly _qPelvisWorld = new THREE.Quaternion();
  private readonly _qPelvisInv = new THREE.Quaternion();
  private readonly _qChestWorld = new THREE.Quaternion();
  private readonly _qChestInv = new THREE.Quaternion();
  private readonly _qSpine = new THREE.Quaternion();
  private readonly _qHeadWorld = new THREE.Quaternion();
  private readonly _qBoneLocal = new THREE.Quaternion();
  private readonly _qParentWorld = new THREE.Quaternion();
  private readonly _qParentInv = new THREE.Quaternion();
  private readonly _qUpperWorld = new THREE.Quaternion();
  private readonly _qBlendTmp = new THREE.Quaternion();
  private readonly _scratchPos = { x: 0, y: 0, z: 0 };
  private readonly _scratchVel = { x: 0, y: 0, z: 0 };

  constructor(rig: R16Rig) {
    this.rig = rig;
    this.rigHipX = Math.max(0.11, Math.abs(rig.leftUpperLeg.position.x) || 0.145);
    this.rigShoulderX = Math.max(0.28, Math.abs(rig.leftUpperArm.position.x) || 0.38);

    this.initNodeProperties();
    this.buildSkeletonEdges();
  }

  private initNodeProperties(): void {
    const N = RAGDOLL_NODE;
    const masses = [
      3.2, // PELVIS
      1.4, // HIP_L
      1.4, // HIP_R
      1.2, // PELVIS_FWD
      3.0, // CHEST_BASE
      1.45, // SHOULDER_L
      1.45, // SHOULDER_R
      1.3, // CHEST_FWD
      1.9, // HEAD
      0.75, // ELBOW_L
      0.55, // HAND_L
      0.75, // ELBOW_R
      0.55, // HAND_R
      1.1, // KNEE_L
      0.85, // FOOT_L
      1.1, // KNEE_R
      0.85, // FOOT_R
    ];
    const radii = [
      0.16, // PELVIS
      0.125, // HIP_L
      0.125, // HIP_R
      0.115, // PELVIS_FWD
      0.165, // CHEST_BASE
      0.125, // SHOULDER_L
      0.125, // SHOULDER_R
      0.12, // CHEST_FWD
      0.21, // HEAD
      0.10, // ELBOW_L
      0.095, // HAND_L
      0.10, // ELBOW_R
      0.095, // HAND_R
      0.12, // KNEE_L
      0.115, // FOOT_L
      0.12, // KNEE_R
      0.115, // FOOT_R
    ];
    const bounces = [
      0.22, 0.18, 0.18, 0.14, 0.2, 0.16, 0.16, 0.14, 0.18, 0.1, 0.08, 0.1, 0.08,
      0.12, 0.1, 0.12, 0.1,
    ];
    for (let i = 0; i < NODE_COUNT; i++) {
      this.invMass[i] = 1 / masses[i];
      this.radius[i] = radii[i];
      this.restitution[i] = bounces[i];
    }
    void N;
  }

  private setStandingNodesRelative(
    rx: Float64Array,
    ry: Float64Array,
    rz: Float64Array,
  ): void {
    const N = RAGDOLL_NODE;
    const h = this.rigHipX;
    const s = this.rigShoulderX;

    rx[N.PELVIS] = 0;
    ry[N.PELVIS] = 0.90;
    rz[N.PELVIS] = 0;
    rx[N.HIP_L] = -h;
    ry[N.HIP_L] = 0.83;
    rz[N.HIP_L] = 0;
    rx[N.HIP_R] = h;
    ry[N.HIP_R] = 0.83;
    rz[N.HIP_R] = 0;
    rx[N.PELVIS_FWD] = 0;
    ry[N.PELVIS_FWD] = 0.88;
    rz[N.PELVIS_FWD] = -0.14;

    rx[N.CHEST_BASE] = 0;
    ry[N.CHEST_BASE] = 1.07;
    rz[N.CHEST_BASE] = 0;
    rx[N.SHOULDER_L] = -s;
    ry[N.SHOULDER_L] = 1.42;
    rz[N.SHOULDER_L] = 0;
    rx[N.SHOULDER_R] = s;
    ry[N.SHOULDER_R] = 1.42;
    rz[N.SHOULDER_R] = 0;
    rx[N.CHEST_FWD] = 0;
    ry[N.CHEST_FWD] = 1.26;
    rz[N.CHEST_FWD] = -0.14;

    rx[N.HEAD] = 0;
    ry[N.HEAD] = 1.77;
    rz[N.HEAD] = 0;

    rx[N.ELBOW_L] = -s;
    ry[N.ELBOW_L] = 1.18;
    rz[N.ELBOW_L] = 0.015;
    rx[N.HAND_L] = -s;
    ry[N.HAND_L] = 0.84;
    rz[N.HAND_L] = -0.01;

    rx[N.ELBOW_R] = s;
    ry[N.ELBOW_R] = 1.18;
    rz[N.ELBOW_R] = 0.015;
    rx[N.HAND_R] = s;
    ry[N.HAND_R] = 0.84;
    rz[N.HAND_R] = -0.01;

    rx[N.KNEE_L] = -h;
    ry[N.KNEE_L] = 0.50;
    rz[N.KNEE_L] = -0.02;
    rx[N.FOOT_L] = -h;
    ry[N.FOOT_L] = 0.09;
    rz[N.FOOT_L] = 0;

    rx[N.KNEE_R] = h;
    ry[N.KNEE_R] = 0.50;
    rz[N.KNEE_R] = -0.02;
    rx[N.FOOT_R] = h;
    ry[N.FOOT_R] = 0.09;
    rz[N.FOOT_R] = 0;
  }

  private buildSkeletonEdges(): void {
    const rx = new Float64Array(NODE_COUNT);
    const ry = new Float64Array(NODE_COUNT);
    const rz = new Float64Array(NODE_COUNT);
    this.setStandingNodesRelative(rx, ry, rz);

    const addEdge = (a: number, b: number, stiffness = 1.0) => {
      const rest = Math.hypot(rx[a] - rx[b], ry[a] - ry[b], rz[a] - rz[b]);
      this.edges.push({ a, b, rest, stiffness });
    };

    const N = RAGDOLL_NODE;
    // Rigid Pelvis tetrahedron
    addEdge(N.PELVIS, N.HIP_L, 1.0);
    addEdge(N.PELVIS, N.HIP_R, 1.0);
    addEdge(N.PELVIS, N.PELVIS_FWD, 1.0);
    addEdge(N.HIP_L, N.HIP_R, 1.0);
    addEdge(N.HIP_L, N.PELVIS_FWD, 1.0);
    addEdge(N.HIP_R, N.PELVIS_FWD, 1.0);

    // Rigid Chest tetrahedron
    addEdge(N.CHEST_BASE, N.SHOULDER_L, 1.0);
    addEdge(N.CHEST_BASE, N.SHOULDER_R, 1.0);
    addEdge(N.CHEST_BASE, N.CHEST_FWD, 1.0);
    addEdge(N.SHOULDER_L, N.SHOULDER_R, 1.0);
    addEdge(N.SHOULDER_L, N.CHEST_FWD, 1.0);
    addEdge(N.SHOULDER_R, N.CHEST_FWD, 1.0);

    // Articulated Spine
    addEdge(N.PELVIS, N.CHEST_BASE, 1.0);

    // Arms
    addEdge(N.SHOULDER_L, N.ELBOW_L, 1.0);
    addEdge(N.ELBOW_L, N.HAND_L, 1.0);
    addEdge(N.SHOULDER_R, N.ELBOW_R, 1.0);
    addEdge(N.ELBOW_R, N.HAND_R, 1.0);

    // Legs
    addEdge(N.HIP_L, N.KNEE_L, 1.0);
    addEdge(N.KNEE_L, N.FOOT_L, 1.0);
    addEdge(N.HIP_R, N.KNEE_R, 1.0);
    addEdge(N.KNEE_R, N.FOOT_R, 1.0);
  }

  public getVelocity(): THREE.Vector3 {
    return this.pelvisVel;
  }

  public getPosition(): THREE.Vector3 {
    return this.pelvisWorldPos;
  }

  public getFeetWorldPosition(out = this.feetRefPos): THREE.Vector3 {
    const px = this.pelvisWorldPos.x;
    const pz = this.pelvisWorldPos.z;
    const pelvisRefY = this.py[RAGDOLL_NODE.PELVIS] - this.radius[RAGDOLL_NODE.PELVIS] - 0.25;
    const surfY = getGroundSurfaceY(px, pz, pelvisRefY);
    const minY = Math.min(
      this.py[RAGDOLL_NODE.PELVIS] - this.radius[RAGDOLL_NODE.PELVIS],
      this.py[RAGDOLL_NODE.FOOT_L] - this.radius[RAGDOLL_NODE.FOOT_L],
      this.py[RAGDOLL_NODE.FOOT_R] - this.radius[RAGDOLL_NODE.FOOT_R],
    );
    out.set(px, Math.max(surfY, minY), pz);
    return out;
  }

  public isGroundedOrSettled(): boolean {
    return this.settled || (this.groundedContact && Math.abs(this.pelvisVel.y) < 1.8);
  }

  public getParticlePosition(index: number, out = new THREE.Vector3()): THREE.Vector3 {
    const i = Math.max(0, Math.min(NODE_COUNT - 1, index));
    out.set(this.px[i], this.py[i], this.pz[i]);
    return out;
  }

  public getMaxEdgeStretchError(): number {
    let maxErr = 0;
    for (let i = 0; i < this.edges.length; i++) {
      const e = this.edges[i];
      const d = Math.hypot(
        this.px[e.a] - this.px[e.b],
        this.py[e.a] - this.py[e.b],
        this.pz[e.a] - this.pz[e.b],
      );
      const err = Math.abs(d - e.rest);
      if (err > maxErr) maxErr = err;
    }
    return maxErr;
  }

  public consumeSurfaceImpact(): { pos: THREE.Vector3; speed: number } | null {
    if (this.pendingImpactSpeed < 3.0) return null;
    this._impactOut.pos.copy(this.pendingImpactPos);
    this._impactOut.speed = this.pendingImpactSpeed;
    this.pendingImpactSpeed = 0;
    return this._impactOut;
  }

  /**
   * Shifts all articulated ragdoll particles rigidly by a smoothed delta toward
   * authoritative network state, preventing joint stretching and respecting a post-launch grace window.
   */
  public reconcilePosition(
    targetRootPos: THREE.Vector3,
    rate = 10.5,
    dt = 0.016,
    minDriftMeters = 0.55,
  ): void {
    if (!this.active) return;

    const targetPelvisX = targetRootPos.x;
    const targetPelvisZ = targetRootPos.z;
    const groundAtTarget = getGroundSurfaceY(targetPelvisX, targetPelvisZ, targetRootPos.y - 0.15);
    const groundAtCurrent = getGroundSurfaceY(
      this.pelvisWorldPos.x,
      this.pelvisWorldPos.z,
      this.pelvisWorldPos.y - this.radius[RAGDOLL_NODE.PELVIS] - 0.25,
    );

    const errX = targetPelvisX - this.pelvisWorldPos.x;
    const errZ = targetPelvisZ - this.pelvisWorldPos.z;

    // Never lift a falling or grounded ragdoll upward to chase a higher/standing/flying sample.
    // Only pull down if significantly above targetRootPos + 0.95, or lift if clipped under target ground.
    let errY = 0;
    const minPelvisAtTarget = groundAtTarget + this.radius[RAGDOLL_NODE.PELVIS];
    if (this.pelvisWorldPos.y < minPelvisAtTarget - 0.04) {
      errY = minPelvisAtTarget - this.pelvisWorldPos.y;
    } else if (this.pelvisWorldPos.y > targetRootPos.y + 0.95) {
      errY = (targetRootPos.y + 0.45) - this.pelvisWorldPos.y;
    }

    const errMag = Math.hypot(errX, errY, errZ);
    if (errMag < minDriftMeters) return;

    const excessRatio = (errMag - minDriftMeters) / errMag;
    const alpha = (1 - Math.exp(-rate * Math.min(dt, 0.05))) * excessRatio;
    const dx = errX * alpha;
    const dy = errY * alpha;
    const dz = errZ * alpha;

    for (let i = 0; i < NODE_COUNT; i++) {
      this.px[i] += dx;
      this.py[i] += dy;
      this.pz[i] += dz;
    }
    this.pelvisWorldPos.set(
      this.px[RAGDOLL_NODE.PELVIS],
      this.py[RAGDOLL_NODE.PELVIS],
      this.pz[RAGDOLL_NODE.PELVIS],
    );
    if (groundAtTarget < groundAtCurrent - 0.08 || Math.abs(dy) > 0.04) {
      this.settled = false;
      this.settleTime = 0;
    } else if (this.settled) {
      this.syncRigFromParticles(groundAtTarget);
    }
  }

  public trigger(
    startPos: THREE.Vector3,
    initialVel: THREE.Vector3,
    facingYaw: number,
    knockbackImpulse?: THREE.Vector3,
    seed?: number,
  ): void {
    const resolvedSeed =
      typeof seed === 'number' && Number.isFinite(seed) && seed !== 0
        ? seed >>> 0
        : hashSeed(
            `${Math.round(startPos.x * 100)}:${Math.round(startPos.y * 100)}:${Math.round(startPos.z * 100)}:${Math.round(facingYaw * 100)}:${Math.round((knockbackImpulse?.x ?? 0) * 100)}`,
          );
    this.rngState = resolvedSeed;
    const rng = createSeededRng(resolvedSeed);

    this.active = true;
    this.elapsedTime = 0;
    this.settleTime = 0;
    this.settled = false;
    this.groundedContact = false;
    this.bounceCount = 0;
    this.pendingImpactSpeed = 0;
    this.nodeGrounded.fill(0);

    // Initialize particles from exact standing skeleton rotated by facingYaw at startPos
    const relX = new Float64Array(NODE_COUNT);
    const relY = new Float64Array(NODE_COUNT);
    const relZ = new Float64Array(NODE_COUNT);
    this.setStandingNodesRelative(relX, relY, relZ);

    const sinY = Math.sin(facingYaw);
    const cosY = Math.cos(facingYaw);
    for (let i = 0; i < NODE_COUNT; i++) {
      const lx = relX[i];
      const ly = relY[i];
      const lz = relZ[i];
      // Three.js Y-rotation matrix: x' = x*cos + z*sin, z' = -x*sin + z*cos
      this.px[i] = startPos.x + lx * cosY + lz * sinY;
      this.py[i] = startPos.y + ly;
      this.pz[i] = startPos.z - lx * sinY + lz * cosY;
    }

    // Clamp baseline so feet/body don't start underground
    const groundY = getGroundSurfaceY(startPos.x, startPos.z, startPos.y - 0.15);
    const minInitY = this.py[RAGDOLL_NODE.FOOT_L] - this.radius[RAGDOLL_NODE.FOOT_L];
    if (minInitY < groundY) {
      const lift = groundY - minInitY + 0.01;
      for (let i = 0; i < NODE_COUNT; i++) this.py[i] += lift;
    }

    // Seed initial velocity uniformly across particles in true m/s
    const baseVx = THREE.MathUtils.clamp(initialVel.x, -26, 26);
    const baseVy = THREE.MathUtils.clamp(initialVel.y, -22, 22);
    const baseVz = THREE.MathUtils.clamp(initialVel.z, -26, 26);
    for (let i = 0; i < NODE_COUNT; i++) {
      this.vx[i] = baseVx;
      this.vy[i] = baseVy;
      this.vz[i] = baseVz;
    }

    if (knockbackImpulse && knockbackImpulse.lengthSq() > 0.001) {
      this.applyWeightedImpulse(
        knockbackImpulse.x,
        knockbackImpulse.y,
        knockbackImpulse.z,
        rng,
      );
    } else {
      // Natural collapse/death slump without popping into the air
      const slumpDirX = -sinY * (0.45 + rng() * 0.45) + (rng() - 0.5) * 0.65;
      const slumpDirZ = -cosY * (0.45 + rng() * 0.45) + (rng() - 0.5) * 0.65;
      const N = RAGDOLL_NODE;
      for (let i = 0; i < NODE_COUNT; i++) {
        const upperScale =
          i === N.HEAD || i === N.SHOULDER_L || i === N.SHOULDER_R || i === N.CHEST_BASE
            ? 1.25
            : i === N.KNEE_L || i === N.KNEE_R || i === N.FOOT_L || i === N.FOOT_R
              ? 0.45
              : 0.9;
        this.vx[i] = THREE.MathUtils.clamp(this.vx[i] + slumpDirX * 1.15 * upperScale, -26, 26);
        this.vz[i] = THREE.MathUtils.clamp(this.vz[i] + slumpDirZ * 1.15 * upperScale, -26, 26);
      }
      this.vy[N.HEAD] -= 0.4;
      this.vy[N.CHEST_BASE] -= 0.2;
    }

    this.pelvisWorldPos.set(
      this.px[RAGDOLL_NODE.PELVIS],
      this.py[RAGDOLL_NODE.PELVIS],
      this.pz[RAGDOLL_NODE.PELVIS],
    );
    this.syncPelvisVelFromNodes();
    this.syncRigFromParticles(groundY);
  }

  public addImpulse(ix: number, iy: number, iz: number, seed?: number): void {
    if (!this.active) return;
    const nextSeed =
      typeof seed === 'number' && Number.isFinite(seed) && seed !== 0
        ? seed >>> 0
        : hashSeed(`${this.rngState}:${Math.round(ix * 100)}:${Math.round(iz * 100)}`);
    this.rngState = nextSeed;
    const rng = createSeededRng(nextSeed);

    this.settled = false;
    this.settleTime = 0;
    this.groundedContact = false;
    this.nodeGrounded.fill(0);

    this.applyWeightedImpulse(ix, iy, iz, rng);
    this.syncPelvisVelFromNodes();
  }

  private applyWeightedImpulse(
    rawIx: number,
    rawIy: number,
    rawIz: number,
    rng: () => number,
  ): void {
    const isNearGround = this.groundedContact || this.elapsedTime < 0.05;
    // Callers typically pass already-resolved ballistic impulses (rawIy > 0.25).
    // Only invoke resolveBallisticImpulse when rawIy has no upward arc yet on a grounded hit.
    let ix = Number.isFinite(rawIx) ? THREE.MathUtils.clamp(rawIx, -30, 30) : 0;
    let iy = Number.isFinite(rawIy) ? THREE.MathUtils.clamp(rawIy, -24, 24) : 0;
    let iz = Number.isFinite(rawIz) ? THREE.MathUtils.clamp(rawIz, -30, 30) : 0;
    let hSpeed = Math.hypot(ix, iz);

    if (iy <= 0.25 && isNearGround && hSpeed >= 0.65) {
      const resolved = resolveBallisticImpulse(ix, iy, iz, {
        wasGrounded: true,
        allowDownwardSpike: false,
      });
      ix = resolved.vx;
      iy = resolved.vy;
      iz = resolved.vz;
      hSpeed = resolved.horizSpeed;
    }

    // Normalized lateral perpendicular vector for asymmetric torque / shoulder roll
    let sideX = 1;
    let sideZ = 0;
    if (hSpeed > 0.05) {
      sideX = -iz / hSpeed;
      sideZ = ix / hSpeed;
    }

    // Seeded impact profile: high chest/head hit whips upper torso backward; low hit kicks legs out
    const hitBias = rng(); // 0..1
    const spinSign = rng() < 0.5 ? -1 : 1;
    const spinStrength = Math.min(4.2, 0.75 + hSpeed * 0.2) * spinSign * (0.55 + rng() * 0.6);

    const N = RAGDOLL_NODE;
    for (let i = 0; i < NODE_COUNT; i++) {
      let vx = this.vx[i];
      const vy = this.vy[i];
      let vz = this.vz[i];

      // Zero-mean rotational/whip variation across body segments (never biases net CoM upward)
      let segWeight = 1.0;
      let segUpDelta = 0;
      if (i === N.CHEST_BASE || i === N.CHEST_FWD) {
        segWeight = hitBias > 0.35 ? 1.12 : 0.94;
        segUpDelta = hitBias > 0.35 ? 0.15 : -0.1;
      } else if (i === N.SHOULDER_L) {
        segWeight = (hitBias > 0.35 ? 1.1 : 0.95) + spinSign * 0.14;
        vx += sideX * spinStrength * 0.55;
        vz += sideZ * spinStrength * 0.55;
      } else if (i === N.SHOULDER_R) {
        segWeight = (hitBias > 0.35 ? 1.1 : 0.95) - spinSign * 0.14;
        vx -= sideX * spinStrength * 0.55;
        vz -= sideZ * spinStrength * 0.55;
      } else if (i === N.HEAD) {
        segWeight = 1.15;
        segUpDelta = (rng() - 0.5) * 0.45;
        vx += (rng() - 0.5) * Math.min(3.2, hSpeed * 0.22);
        vz += (rng() - 0.5) * Math.min(3.2, hSpeed * 0.22);
      } else if (i === N.ELBOW_L || i === N.ELBOW_R) {
        segWeight = 0.92 + (rng() - 0.5) * 0.28;
        segUpDelta = (rng() - 0.5) * 0.75;
        vx += (rng() - 0.5) * 2.4;
        vz += (rng() - 0.5) * 2.4;
      } else if (i === N.HAND_L || i === N.HAND_R) {
        segWeight = 0.82 + (rng() - 0.5) * 0.36;
        segUpDelta = (rng() - 0.5) * 0.95;
        vx += (rng() - 0.5) * 3.4;
        vz += (rng() - 0.5) * 3.4;
      } else if (i === N.KNEE_L || i === N.KNEE_R) {
        segWeight = hitBias <= 0.35 ? 1.15 : 0.86 + (rng() - 0.5) * 0.18;
        segUpDelta = hitBias <= 0.35 ? 0.35 : -0.25;
      } else if (i === N.FOOT_L || i === N.FOOT_R) {
        segWeight = hitBias <= 0.35 ? 1.12 : 0.78 + (rng() - 0.5) * 0.22;
        segUpDelta = hitBias <= 0.35 ? 0.45 : -0.35;
        vx += (rng() - 0.5) * 2.0;
        vz += (rng() - 0.5) * 2.0;
      }

      this.vx[i] = THREE.MathUtils.clamp(vx + ix * segWeight, -32, 32);
      this.vy[i] = THREE.MathUtils.clamp(
        iy > 0.2 ? Math.max(vy, iy + segUpDelta) : vy + iy + segUpDelta,
        -24,
        24,
      );
      this.vz[i] = THREE.MathUtils.clamp(vz + iz * segWeight, -32, 32);
    }

    // Tiny clearance only on step 0 / grounded launch so feet don't catch ground friction immediately
    if (isNearGround && iy > 0.8) {
      for (let i = 0; i < NODE_COUNT; i++) {
        this.py[i] += 0.015;
      }
    }
  }

  private syncPelvisVelFromNodes(): void {
    const p = RAGDOLL_NODE.PELVIS;
    const c = RAGDOLL_NODE.CHEST_BASE;
    this.pelvisVel.set(
      this.vx[p] * 0.55 + this.vx[c] * 0.45,
      this.vy[p] * 0.55 + this.vy[c] * 0.45,
      this.vz[p] * 0.55 + this.vz[c] * 0.45,
    );
  }

  public update(dt: number): THREE.Vector3 {
    if (!this.active) return this.pelvisWorldPos;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.elapsedTime += safeDt;

    if (this.settled) {
      const pelvisIdx = RAGDOLL_NODE.PELVIS;
      const pelvisFloor = getGroundSurfaceY(
        this.px[pelvisIdx],
        this.pz[pelvisIdx],
        this.py[pelvisIdx] - this.radius[pelvisIdx] - 0.25,
      );
      if (this.py[pelvisIdx] > pelvisFloor + 0.38) {
        this.settled = false;
        this.settleTime = 0;
        this.groundedContact = false;
      } else {
        return this.pelvisWorldPos;
      }
    }

    const subDt = safeDt / SUBSTEPS;
    const invSubDt = 1 / subDt;
    const maxBound = getActiveWorldMaxBound() - 0.35;

    let stepHadGroundContact = false;
    let maxImpactVelThisFrame = 0;
    let impactNodeIdx: number = RAGDOLL_NODE.PELVIS;

    for (let step = 0; step < SUBSTEPS; step++) {
      // 1. XPBD Semi-implicit Euler prediction with gravity & aerodynamic damping
      const airDamp = Math.exp(-0.42 * subDt);
      const restDamp = Math.exp(-3.6 * subDt);

      for (let i = 0; i < NODE_COUNT; i++) {
        const damp = this.nodeGrounded[i] ? restDamp : airDamp;
        let vxi = this.vx[i] * damp;
        let vyi = this.vy[i] + GRAVITY * subDt;
        let vzi = this.vz[i] * damp;

        const speedSq = vxi * vxi + vyi * vyi + vzi * vzi;
        if (speedSq > 40 * 40) {
          const s = 40 / Math.sqrt(speedSq);
          vxi *= s;
          vyi *= s;
          vzi *= s;
        }

        this.step1Vy[i] = vyi;
        this.ox[i] = this.px[i];
        this.oy[i] = this.py[i];
        this.oz[i] = this.pz[i];

        this.px[i] += vxi * subDt;
        this.py[i] += vyi * subDt;
        this.pz[i] += vzi * subDt;
      }

      // 2. Iterative Distance + Anatomical + Chirality + Floor Constraints (true XPBD order)
      this.floorClamped.fill(0);
      for (let iter = 0; iter < CONSTRAINT_ITERS; iter++) {
        this.solveDistanceConstraints();
        this.enforceTorsoChirality();
        this.solveAnatomicalConstraints();
        for (let i = 0; i < NODE_COUNT; i++) {
          const r = this.radius[i];
          const floorY = getGroundSurfaceY(this.px[i], this.pz[i], this.py[i] - r - 0.43);
          if (this.py[i] < floorY + r) {
            this.py[i] = floorY + r;
            this.floorClamped[i] = 1;
          }
        }
      }

      // 3. Derive XPBD velocities from constrained step delta
      // Never convert static floor-depenetration projection into positive upward launch velocity.
      for (let i = 0; i < NODE_COUNT; i++) {
        this.vx[i] = (this.px[i] - this.ox[i]) * invSubDt;
        this.vy[i] = this.floorClamped[i]
          ? Math.min(0, this.step1Vy[i])
          : (this.py[i] - this.oy[i]) * invSubDt;
        this.vz[i] = (this.pz[i] - this.oz[i]) * invSubDt;
      }

      // 4. Per-node Terrain, Ramp, Obstacle & Arena Boundary Collisions (velocity response + friction)
      this.nodeGrounded.fill(0);
      for (let i = 0; i < NODE_COUNT; i++) {
        if (this.px[i] < -maxBound) {
          this.px[i] = -maxBound;
          if (this.vx[i] < 0) this.vx[i] = -this.vx[i] * 0.35;
        } else if (this.px[i] > maxBound) {
          this.px[i] = maxBound;
          if (this.vx[i] > 0) this.vx[i] = -this.vx[i] * 0.35;
        }

        if (this.pz[i] < -maxBound) {
          this.pz[i] = -maxBound;
          if (this.vz[i] < 0) this.vz[i] = -this.vz[i] * 0.35;
        } else if (this.pz[i] > maxBound) {
          this.pz[i] = maxBound;
          if (this.vz[i] > 0) this.vz[i] = -this.vz[i] * 0.35;
        }

        // Obstacle bounce on core & limb extremity particles
        if (
          i === RAGDOLL_NODE.PELVIS ||
          i === RAGDOLL_NODE.CHEST_BASE ||
          i === RAGDOLL_NODE.HEAD ||
          i === RAGDOLL_NODE.HAND_L ||
          i === RAGDOLL_NODE.HAND_R ||
          i === RAGDOLL_NODE.FOOT_L ||
          i === RAGDOLL_NODE.FOOT_R
        ) {
          this._scratchPos.x = this.px[i];
          this._scratchPos.y = this.py[i] - this.radius[i];
          this._scratchPos.z = this.pz[i];
          this._scratchVel.x = this.vx[i];
          this._scratchVel.y = this.vy[i];
          this._scratchVel.z = this.vz[i];

          const wallHit = resolveRagdollObstacleBounce(
            this._scratchPos,
            this._scratchVel,
            this.radius[i] + 0.08,
            0.3,
          );
          if (wallHit > 0) {
            this.px[i] = this._scratchPos.x;
            this.pz[i] = this._scratchPos.z;
            this.vx[i] = this._scratchVel.x;
            this.vz[i] = this._scratchVel.z;
            if (wallHit > maxImpactVelThisFrame) {
              maxImpactVelThisFrame = wallHit;
              impactNodeIdx = i;
            }
          }
        }

        // Ground & ramp velocity response + friction
        const r = this.radius[i];
        const floorY = getGroundSurfaceY(this.px[i], this.pz[i], this.py[i] - r - 0.43);
        const minNodeY = floorY + r;
        if (this.py[i] <= minNodeY + 0.004) {
          const vyIn = this.vy[i];
          const impactVy = Math.max(0, -vyIn);
          if (impactVy > maxImpactVelThisFrame) {
            maxImpactVelThisFrame = impactVy;
            impactNodeIdx = i;
          }

          this.py[i] = minNodeY;
          this.nodeGrounded[i] = 1;
          stepHadGroundContact = true;

          // Restitution vs stable resting contact
          if (vyIn < -3.8 && this.bounceCount < 2 && this.elapsedTime < 1.25) {
            this.vy[i] = -vyIn * this.restitution[i];
            if (i === RAGDOLL_NODE.PELVIS || i === RAGDOLL_NODE.CHEST_BASE) {
              this.bounceCount++;
            }
          } else if (this.vy[i] < 0) {
            this.vy[i] = 0;
          }

          // Coulomb + viscous surface friction (eliminates floor sliding)
          let vxi = this.vx[i];
          let vzi = this.vz[i];
          const hSpeed = Math.hypot(vxi, vzi);
          if (hSpeed > 1e-4) {
            const mu = 0.78;
            const normalImp = Math.max(impactVy, 28 * subDt);
            const viscous = Math.exp(-10.5 * subDt);
            const newHSpeed = Math.max(0, (hSpeed - mu * normalImp * 0.45) * viscous);
            const ratio = newHSpeed / hSpeed;
            vxi *= ratio;
            vzi *= ratio;
            if (newHSpeed < 0.05) {
              vxi = 0;
              vzi = 0;
            }
          } else {
            vxi = 0;
            vzi = 0;
          }
          this.vx[i] = vxi;
          this.vz[i] = vzi;
        }
      }
    }

    // Track impact events & settle detection
    if (maxImpactVelThisFrame > this.pendingImpactSpeed && maxImpactVelThisFrame > 3.0) {
      this.pendingImpactSpeed = maxImpactVelThisFrame;
      this.pendingImpactPos.set(
        this.px[impactNodeIdx],
        this.py[impactNodeIdx] - this.radius[impactNodeIdx],
        this.pz[impactNodeIdx],
      );
    }

    this.groundedContact = stepHadGroundContact;
    if (stepHadGroundContact) {
      this.settleTime += safeDt;
    } else {
      this.settleTime = 0;
    }

    this.pelvisWorldPos.set(
      this.px[RAGDOLL_NODE.PELVIS],
      this.py[RAGDOLL_NODE.PELVIS],
      this.pz[RAGDOLL_NODE.PELVIS],
    );
    this.syncPelvisVelFromNodes();

    // Check global kinetic energy across all particles before sleeping
    let maxNodeVelSq = 0;
    for (let i = 0; i < NODE_COUNT; i++) {
      const s2 =
        this.vx[i] * this.vx[i] +
        this.vy[i] * this.vy[i] +
        this.vz[i] * this.vz[i];
      if (s2 > maxNodeVelSq) maxNodeVelSq = s2;
    }

    if (this.settleTime > 0.55 && stepHadGroundContact && maxNodeVelSq < 0.045) {
      this.settled = true;
      this.pelvisVel.set(0, 0, 0);
      this.vx.fill(0);
      this.vy.fill(0);
      this.vz.fill(0);
    }

    const groundAtPelvis = getGroundSurfaceY(
      this.pelvisWorldPos.x,
      this.pelvisWorldPos.z,
      this.pelvisWorldPos.y - this.radius[RAGDOLL_NODE.PELVIS] - 0.25,
    );
    this.syncRigFromParticles(groundAtPelvis);
    return this.pelvisWorldPos;
  }

  private solveDistanceConstraints(): void {
    for (let i = 0; i < this.edges.length; i++) {
      const e = this.edges[i];
      const a = e.a;
      const b = e.b;
      const dx = this.px[b] - this.px[a];
      const dy = this.py[b] - this.py[a];
      const dz = this.pz[b] - this.pz[a];
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1e-6) continue;
      const wa = this.invMass[a];
      const wb = this.invMass[b];
      const wSum = wa + wb;
      if (wSum <= 0) continue;

      const diff = ((dist - e.rest) / dist) * e.stiffness;
      const corrX = dx * diff;
      const corrY = dy * diff;
      const corrZ = dz * diff;

      const fa = wa / wSum;
      const fb = wb / wSum;
      this.px[a] += corrX * fa;
      this.py[a] += corrY * fa;
      this.pz[a] += corrZ * fa;
      this.px[b] -= corrX * fb;
      this.py[b] -= corrY * fb;
      this.pz[b] -= corrZ * fb;
    }
  }

  private enforceTorsoChirality(): void {
    const N = RAGDOLL_NODE;

    // 1. Pelvis chirality: ensure PELVIS_FWD stays on the -Z (forward) side of (HIP_R-HIP_L) x (CHEST_BASE-midHip)
    // Using CHEST_BASE - midHip (~0.24m) instead of PELVIS - midHip avoids flipping when hips compress vertically.
    const hrLx = this.px[N.HIP_R] - this.px[N.HIP_L];
    const hrLy = this.py[N.HIP_R] - this.py[N.HIP_L];
    const hrLz = this.pz[N.HIP_R] - this.pz[N.HIP_L];

    const midHipX = 0.5 * (this.px[N.HIP_L] + this.px[N.HIP_R]);
    const midHipY = 0.5 * (this.py[N.HIP_L] + this.py[N.HIP_R]);
    const midHipZ = 0.5 * (this.pz[N.HIP_L] + this.pz[N.HIP_R]);

    const puX = this.px[N.CHEST_BASE] - midHipX;
    const puY = this.py[N.CHEST_BASE] - midHipY;
    const puZ = this.pz[N.CHEST_BASE] - midHipZ;

    // back = right x up (+Z)
    const pBackX = hrLy * puZ - hrLz * puY;
    const pBackY = hrLz * puX - hrLx * puZ;
    const pBackZ = hrLx * puY - hrLy * puX;
    const pBackLen = Math.hypot(pBackX, pBackY, pBackZ);
    if (pBackLen > 1e-6) {
      const nx = pBackX / pBackLen;
      const ny = pBackY / pBackLen;
      const nz = pBackZ / pBackLen;
      const fx = this.px[N.PELVIS_FWD] - this.px[N.PELVIS];
      const fy = this.py[N.PELVIS_FWD] - this.py[N.PELVIS];
      const fz = this.pz[N.PELVIS_FWD] - this.pz[N.PELVIS];
      const dotBack = fx * nx + fy * ny + fz * nz;
      if (dotBack > 0.04) {
        const push = Math.min(0.06, dotBack * 1.15);
        this.px[N.PELVIS_FWD] -= push * nx;
        this.py[N.PELVIS_FWD] -= push * ny;
        this.pz[N.PELVIS_FWD] -= push * nz;
      }
    }

    // 2. Chest chirality: ensure CHEST_FWD stays on -Z side of (SHOULDER_R-SHOULDER_L) x (midShoulder-CHEST_BASE)
    const srLx = this.px[N.SHOULDER_R] - this.px[N.SHOULDER_L];
    const srLy = this.py[N.SHOULDER_R] - this.py[N.SHOULDER_L];
    const srLz = this.pz[N.SHOULDER_R] - this.pz[N.SHOULDER_L];

    const midShX = 0.5 * (this.px[N.SHOULDER_L] + this.px[N.SHOULDER_R]);
    const midShY = 0.5 * (this.py[N.SHOULDER_L] + this.py[N.SHOULDER_R]);
    const midShZ = 0.5 * (this.pz[N.SHOULDER_L] + this.pz[N.SHOULDER_R]);

    const cuX = midShX - this.px[N.CHEST_BASE];
    const cuY = midShY - this.py[N.CHEST_BASE];
    const cuZ = midShZ - this.pz[N.CHEST_BASE];

    const cBackX = srLy * cuZ - srLz * cuY;
    const cBackY = srLz * cuX - srLx * cuZ;
    const cBackZ = srLx * cuY - srLy * cuX;
    const cBackLen = Math.hypot(cBackX, cBackY, cBackZ);
    if (cBackLen > 1e-6) {
      const nx = cBackX / cBackLen;
      const ny = cBackY / cBackLen;
      const nz = cBackZ / cBackLen;
      const fx = this.px[N.CHEST_FWD] - this.px[N.CHEST_BASE];
      const fy = this.py[N.CHEST_FWD] - this.py[N.CHEST_BASE];
      const fz = this.pz[N.CHEST_FWD] - this.pz[N.CHEST_BASE];
      const dotBack = fx * nx + fy * ny + fz * nz;
      if (dotBack > 0.04) {
        const push = Math.min(0.06, dotBack * 1.15);
        this.px[N.CHEST_FWD] -= push * nx;
        this.py[N.CHEST_FWD] -= push * ny;
        this.pz[N.CHEST_FWD] -= push * nz;
      }
    }
  }

  private computeChestBasis(): boolean {
    const N = RAGDOLL_NODE;
    this._cRight.set(
      this.px[N.SHOULDER_R] - this.px[N.SHOULDER_L],
      this.py[N.SHOULDER_R] - this.py[N.SHOULDER_L],
      this.pz[N.SHOULDER_R] - this.pz[N.SHOULDER_L],
    );
    if (this._cRight.lengthSq() < 1e-6) return false;
    this._cRight.normalize();

    const midShX = 0.5 * (this.px[N.SHOULDER_L] + this.px[N.SHOULDER_R]);
    const midShY = 0.5 * (this.py[N.SHOULDER_L] + this.py[N.SHOULDER_R]);
    const midShZ = 0.5 * (this.pz[N.SHOULDER_L] + this.pz[N.SHOULDER_R]);

    this._cUp.set(
      midShX - this.px[N.CHEST_BASE],
      midShY - this.py[N.CHEST_BASE],
      midShZ - this.pz[N.CHEST_BASE],
    );
    if (this._cUp.lengthSq() < 1e-6) return false;
    this._cUp.normalize();

    // back = right x up
    this._cBack.crossVectors(this._cRight, this._cUp);
    if (this._cBack.lengthSq() < 1e-6) return false;
    this._cBack.normalize();
    this._cRight.crossVectors(this._cUp, this._cBack).normalize();
    return true;
  }

  private computePelvisBasis(): boolean {
    const N = RAGDOLL_NODE;
    this._vRight.set(
      this.px[N.HIP_R] - this.px[N.HIP_L],
      this.py[N.HIP_R] - this.py[N.HIP_L],
      this.pz[N.HIP_R] - this.pz[N.HIP_L],
    );
    if (this._vRight.lengthSq() < 1e-6) return false;
    this._vRight.normalize();

    this._vFwd.set(
      this.px[N.PELVIS_FWD] - this.px[N.PELVIS],
      this.py[N.PELVIS_FWD] - this.py[N.PELVIS],
      this.pz[N.PELVIS_FWD] - this.pz[N.PELVIS],
    );
    if (this._vFwd.lengthSq() < 1e-6) return false;
    this._vFwd.normalize();

    // right x fwd = up (because (+X) x (-Z) = +Y)
    this._vUp.crossVectors(this._vRight, this._vFwd);
    if (this._vUp.lengthSq() < 1e-6) return false;
    this._vUp.normalize();
    this._vBack.crossVectors(this._vRight, this._vUp).normalize();
    this._vRight.crossVectors(this._vUp, this._vBack).normalize();
    return true;
  }

  private constrainDistance(a: number, b: number, minDist: number, maxDist: number, stiffness = 0.85): void {
    const dx = this.px[b] - this.px[a];
    const dy = this.py[b] - this.py[a];
    const dz = this.pz[b] - this.pz[a];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-6) return;

    let target = dist;
    if (dist < minDist) target = minDist;
    else if (dist > maxDist) target = maxDist;
    else return;

    const wa = this.invMass[a];
    const wb = this.invMass[b];
    const wSum = wa + wb;
    if (wSum <= 0) return;

    const diff = ((dist - target) / dist) * stiffness;
    const fa = wa / wSum;
    const fb = wb / wSum;
    this.px[a] += dx * diff * fa;
    this.py[a] += dy * diff * fa;
    this.pz[a] += dz * diff * fa;
    this.px[b] -= dx * diff * fb;
    this.py[b] -= dy * diff * fb;
    this.pz[b] -= dz * diff * fb;
  }

  private solveAnatomicalConstraints(): void {
    const N = RAGDOLL_NODE;

    // 1. Spine bend & twist limits via pure pairwise mass-weighted distance bounds
    // (100% momentum-conserving, zero upward CoM drift)
    this.constrainDistance(N.HIP_L, N.SHOULDER_L, 0.44, 0.68, 0.55);
    this.constrainDistance(N.HIP_R, N.SHOULDER_R, 0.44, 0.68, 0.55);
    this.constrainDistance(N.HIP_L, N.SHOULDER_R, 0.58, 0.84, 0.45);
    this.constrainDistance(N.HIP_R, N.SHOULDER_L, 0.58, 0.84, 0.45);
    this.constrainDistance(N.PELVIS_FWD, N.CHEST_FWD, 0.28, 0.46, 0.45);

    // 2. Neck & Head constraint: exact length from chest base + shoulder/chestFwd cone bounds
    this.constrainDistance(N.CHEST_BASE, N.HEAD, 0.67, 0.72, 0.85);
    this.constrainDistance(N.SHOULDER_L, N.HEAD, 0.42, 0.62, 0.55);
    this.constrainDistance(N.SHOULDER_R, N.HEAD, 0.42, 0.62, 0.55);
    this.constrainDistance(N.CHEST_FWD, N.HEAD, 0.40, 0.62, 0.45);

    // 3. Arms: torso separation & elbow flexion limits (pure pairwise mass-weighted)
    for (const side of [-1, 1] as const) {
      const shIdx = side < 0 ? N.SHOULDER_L : N.SHOULDER_R;
      const elIdx = side < 0 ? N.ELBOW_L : N.ELBOW_R;
      const haIdx = side < 0 ? N.HAND_L : N.HAND_R;

      // Elbow flexion bounds: prevent sharp folding or arm-through-shoulder collapse
      this.constrainDistance(shIdx, haIdx, 0.25, 0.58, 0.75);
      // Keep arm nodes from collapsing straight into chest center
      this.constrainDistance(N.CHEST_BASE, elIdx, 0.26, 0.72, 0.45);
      this.constrainDistance(N.CHEST_BASE, haIdx, 0.26, 1.05, 0.35);
    }

    // 4. Legs: hip-to-foot flexion bounds & left/right separation (pure pairwise mass-weighted)
    for (const side of [-1, 1] as const) {
      const hipIdx = side < 0 ? N.HIP_L : N.HIP_R;
      const kneeIdx = side < 0 ? N.KNEE_L : N.KNEE_R;
      const footIdx = side < 0 ? N.FOOT_L : N.FOOT_R;

      // Allow natural knee bend without legs collapsing flat into hips
      this.constrainDistance(hipIdx, footIdx, 0.38, 0.80, 0.72);

      // Gentle backward-knee-bend bias ONLY when airborne & clearly inverted, with equal-and-opposite reaction
      if (!this.nodeGrounded[kneeIdx] && !this.nodeGrounded[footIdx] && this.computePelvisBasis()) {
        const thX = this.px[kneeIdx] - this.px[hipIdx];
        const thY = this.py[kneeIdx] - this.py[hipIdx];
        const thZ = this.pz[kneeIdx] - this.pz[hipIdx];
        const shX = this.px[footIdx] - this.px[kneeIdx];
        const shY = this.py[footIdx] - this.py[kneeIdx];
        const shZ = this.pz[footIdx] - this.pz[kneeIdx];
        const thLen = Math.hypot(thX, thY, thZ) || 1;
        const shLen = Math.hypot(shX, shY, shZ) || 1;

        const shinDotFwd =
          (shX / shLen) * -this._vBack.x +
          (shY / shLen) * -this._vBack.y +
          (shZ / shLen) * -this._vBack.z;
        const thighDotFwd =
          (thX / thLen) * -this._vBack.x +
          (thY / thLen) * -this._vBack.y +
          (thZ / thLen) * -this._vBack.z;

        if (shinDotFwd > thighDotFwd + 0.25) {
          const excess = Math.min(0.4, shinDotFwd - (thighDotFwd + 0.25));
          const push = excess * 0.035;
          const wa = this.invMass[footIdx];
          const wb = this.invMass[kneeIdx];
          const wSum = wa + wb || 1;
          this.px[footIdx] += this._vBack.x * push * (wa / wSum);
          this.py[footIdx] += this._vBack.y * push * (wa / wSum);
          this.pz[footIdx] += this._vBack.z * push * (wa / wSum);
          this.px[kneeIdx] -= this._vBack.x * push * (wb / wSum);
          this.py[kneeIdx] -= this._vBack.y * push * (wb / wSum);
          this.pz[kneeIdx] -= this._vBack.z * push * (wb / wSum);
        }
      }
    }

    // Leg separation so left and right limbs don't cross/overlap
    this.constrainDistance(N.KNEE_L, N.KNEE_R, 0.21, 1.5, 0.65);
    this.constrainDistance(N.FOOT_L, N.FOOT_R, 0.20, 2.0, 0.55);
  }

  private buildMatrixFromAxes(
    xAxis: THREE.Vector3,
    yAxis: THREE.Vector3,
    zAxis: THREE.Vector3,
    outQuat: THREE.Quaternion,
  ): void {
    this._mat.makeBasis(xAxis, yAxis, zAxis);
    outQuat.setFromRotationMatrix(this._mat);
  }

  private aimDownBoneLocal(
    childX: number,
    childY: number,
    childZ: number,
    parentX: number,
    parentY: number,
    parentZ: number,
    parentWorldQuatInv: THREE.Quaternion,
    backHintWorld: THREE.Vector3,
    outLocalQuat: THREE.Quaternion,
  ): void {
    // Direction from parent pivot -> child in local parent coordinates
    this._vA.set(childX - parentX, childY - parentY, childZ - parentZ);
    if (this._vA.lengthSq() < 1e-8) {
      outLocalQuat.identity();
      return;
    }
    this._vA.normalize().applyQuaternion(parentWorldQuatInv);

    // Rest bone points along local -Y -> local +Y must align with -dirLocal
    this._vUp.set(-this._vA.x, -this._vA.y, -this._vA.z);

    // Twist reference: align local +Z (back) with parent-transformed backHintWorld
    this._vB.copy(backHintWorld).applyQuaternion(parentWorldQuatInv);
    this._vRight.crossVectors(this._vUp, this._vB);
    if (this._vRight.lengthSq() < 1e-5) {
      // Fallback perpendicular to local +Y when bone aligns parallel to backHint
      this._vB.set(1, 0, 0);
      this._vRight.crossVectors(this._vUp, this._vB);
      if (this._vRight.lengthSq() < 1e-5) {
        this._vB.set(0, 1, 0);
        this._vRight.crossVectors(this._vUp, this._vB);
      }
      this._vRight.normalize();
    } else {
      this._vRight.normalize();
    }
    this._vBack.crossVectors(this._vRight, this._vUp).normalize();
    this._vRight.crossVectors(this._vUp, this._vBack).normalize();

    this.buildMatrixFromAxes(this._vRight, this._vUp, this._vBack, outLocalQuat);
  }

  private syncRigFromParticles(groundY: number): void {
    const N = RAGDOLL_NODE;
    if (!this.computePelvisBasis() || !this.computeChestBasis()) return;

    this.buildMatrixFromAxes(this._vRight, this._vUp, this._vBack, this._qPelvisWorld);
    this.buildMatrixFromAxes(this._cRight, this._cUp, this._cBack, this._qChestWorld);

    // Position root at ground beneath pelvis, zero root/bodyPivot rotations so pelvis quaternion is world-aligned
    this.rig.root.position.set(this.px[N.PELVIS], groundY, this.pz[N.PELVIS]);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.bodyPivot.rotation.set(0, 0, 0);
    this.rig.bodyPivot.scale.set(1, 1, 1);

    this.rig.pelvis.position.set(0, this.py[N.PELVIS] - groundY, 0);
    this.rig.pelvis.quaternion.copy(this._qPelvisWorld);

    // Distribute spine bend/twist cleanly across waist (45%) & chest (55%)
    this._qPelvisInv.copy(this._qPelvisWorld).invert();
    this._qSpine.multiplyQuaternions(this._qPelvisInv, this._qChestWorld);
    this.rig.waist.quaternion.slerpQuaternions(IDENTITY_QUAT, this._qSpine, 0.45);
    this.rig.chest.quaternion.slerpQuaternions(IDENTITY_QUAT, this._qSpine, 0.55);

    // Head orientation from neck -> head center (+Y local)
    const neckX = this.px[N.CHEST_BASE] + this._cUp.x * 0.42;
    const neckY = this.py[N.CHEST_BASE] + this._cUp.y * 0.42;
    const neckZ = this.pz[N.CHEST_BASE] + this._cUp.z * 0.42;
    this._vA.set(this.px[N.HEAD] - neckX, this.py[N.HEAD] - neckY, this.pz[N.HEAD] - neckZ);
    if (this._vA.lengthSq() > 1e-6) {
      this._vA.normalize();
      this._vRight.crossVectors(this._vA, this._cBack);
      if (this._vRight.lengthSq() < 1e-5) {
        this._vRight.copy(this._cRight);
      } else {
        this._vRight.normalize();
      }
      this._vBack.crossVectors(this._vRight, this._vA).normalize();
      this._vRight.crossVectors(this._vA, this._vBack).normalize();
      this.buildMatrixFromAxes(this._vRight, this._vA, this._vBack, this._qHeadWorld);
      this._qChestInv.copy(this._qChestWorld).invert();
      this.rig.head.quaternion.multiplyQuaternions(this._qChestInv, this._qHeadWorld);
    } else {
      this.rig.head.quaternion.identity();
    }

    this._qChestInv.copy(this._qChestWorld).invert();

    // Left Arm
    this.aimDownBoneLocal(
      this.px[N.ELBOW_L],
      this.py[N.ELBOW_L],
      this.pz[N.ELBOW_L],
      this.px[N.SHOULDER_L],
      this.py[N.SHOULDER_L],
      this.pz[N.SHOULDER_L],
      this._qChestInv,
      this._cBack,
      this._qBoneLocal,
    );
    this.rig.leftUpperArm.quaternion.copy(this._qBoneLocal);
    this._qUpperWorld.multiplyQuaternions(this._qChestWorld, this._qBoneLocal);
    this._qParentInv.copy(this._qUpperWorld).invert();
    this.aimDownBoneLocal(
      this.px[N.HAND_L],
      this.py[N.HAND_L],
      this.pz[N.HAND_L],
      this.px[N.ELBOW_L],
      this.py[N.ELBOW_L],
      this.pz[N.ELBOW_L],
      this._qParentInv,
      this._cBack,
      this._qBoneLocal,
    );
    this.rig.leftLowerArm.quaternion.copy(this._qBoneLocal);
    this.rig.leftHand.quaternion.set(0, 0, 0, 1);

    // Right Arm
    this.aimDownBoneLocal(
      this.px[N.ELBOW_R],
      this.py[N.ELBOW_R],
      this.pz[N.ELBOW_R],
      this.px[N.SHOULDER_R],
      this.py[N.SHOULDER_R],
      this.pz[N.SHOULDER_R],
      this._qChestInv,
      this._cBack,
      this._qBoneLocal,
    );
    this.rig.rightUpperArm.quaternion.copy(this._qBoneLocal);
    this._qUpperWorld.multiplyQuaternions(this._qChestWorld, this._qBoneLocal);
    this._qParentInv.copy(this._qUpperWorld).invert();
    this.aimDownBoneLocal(
      this.px[N.HAND_R],
      this.py[N.HAND_R],
      this.pz[N.HAND_R],
      this.px[N.ELBOW_R],
      this.py[N.ELBOW_R],
      this.pz[N.ELBOW_R],
      this._qParentInv,
      this._cBack,
      this._qBoneLocal,
    );
    this.rig.rightLowerArm.quaternion.copy(this._qBoneLocal);
    this.rig.rightHand.quaternion.set(0, 0, 0, 1);

    // Recompute pelvis world inverse for leg local aiming
    if (this.computePelvisBasis()) {
      this._qPelvisInv.copy(this._qPelvisWorld).invert();

      // Left Leg
      this.aimDownBoneLocal(
        this.px[N.KNEE_L],
        this.py[N.KNEE_L],
        this.pz[N.KNEE_L],
        this.px[N.HIP_L],
        this.py[N.HIP_L],
        this.pz[N.HIP_L],
        this._qPelvisInv,
        this._vBack,
        this._qBoneLocal,
      );
      this.rig.leftUpperLeg.quaternion.copy(this._qBoneLocal);
      this._qParentWorld.multiplyQuaternions(this._qPelvisWorld, this._qBoneLocal);
      this._qParentInv.copy(this._qParentWorld).invert();
      this.aimDownBoneLocal(
        this.px[N.FOOT_L],
        this.py[N.FOOT_L],
        this.pz[N.FOOT_L],
        this.px[N.KNEE_L],
        this.py[N.KNEE_L],
        this.pz[N.KNEE_L],
        this._qParentInv,
        this._vBack,
        this._qBoneLocal,
      );
      this.rig.leftLowerLeg.quaternion.copy(this._qBoneLocal);
      this.rig.leftFoot.rotation.set(this.groundedContact ? 0.14 : 0.34, 0, 0);

      // Right Leg
      this.aimDownBoneLocal(
        this.px[N.KNEE_R],
        this.py[N.KNEE_R],
        this.pz[N.KNEE_R],
        this.px[N.HIP_R],
        this.py[N.HIP_R],
        this.pz[N.HIP_R],
        this._qPelvisInv,
        this._vBack,
        this._qBoneLocal,
      );
      this.rig.rightUpperLeg.quaternion.copy(this._qBoneLocal);
      this._qParentWorld.multiplyQuaternions(this._qPelvisWorld, this._qBoneLocal);
      this._qParentInv.copy(this._qParentWorld).invert();
      this.aimDownBoneLocal(
        this.px[N.FOOT_R],
        this.py[N.FOOT_R],
        this.pz[N.FOOT_R],
        this.px[N.KNEE_R],
        this.py[N.KNEE_R],
        this.pz[N.KNEE_R],
        this._qParentInv,
        this._vBack,
        this._qBoneLocal,
      );
      this.rig.rightLowerLeg.quaternion.copy(this._qBoneLocal);
      this.rig.rightFoot.rotation.set(this.groundedContact ? 0.14 : 0.34, 0, 0);
    }

    this.rig.root.updateMatrixWorld(true);
  }

  /** Captures current ragdoll pose right before reset() so recovery blends smoothly into animator. */
  public captureRecoveryPose(): void {
    this.hasRecoverySnapshot = true;
    this.recRootPos.copy(this.rig.root.position);
    this.recPelvisPos.copy(this.rig.pelvis.position);
    const bones = this.getBoneArray();
    for (let i = 0; i < BONE_COUNT; i++) {
      this.recQuats[i].copy(bones[i].quaternion);
    }
  }

  /**
   * Call right after CharacterAnimator.update() during recovery blend (weight 1 -> 0).
   * Smoothly slerps rig bones & pelvis height from captured ragdoll pose to live animated pose.
   */
  public applyRecoveryBlend(ragdollWeight: number): void {
    if (!this.hasRecoverySnapshot) return;
    const w = THREE.MathUtils.clamp(ragdollWeight, 0, 1);
    if (w <= 0.001) {
      this.hasRecoverySnapshot = false;
      return;
    }
    const ease = w * w * (3 - 2 * w);
    const bones = this.getBoneArray();
    for (let i = 0; i < BONE_COUNT; i++) {
      this._qBlendTmp.copy(bones[i].quaternion);
      bones[i].quaternion.slerpQuaternions(this._qBlendTmp, this.recQuats[i], ease);
    }
    // Blend pelvis vertical height cleanly from ground lying position up to standing hip height (0.88)
    this.rig.pelvis.position.y = THREE.MathUtils.lerp(
      this.rig.pelvis.position.y,
      this.recPelvisPos.y,
      ease,
    );
  }

  private _bonesCache: THREE.Group[] | null = null;
  private getBoneArray(): THREE.Group[] {
    if (!this._bonesCache) {
      this._bonesCache = [
        this.rig.bodyPivot,
        this.rig.pelvis,
        this.rig.waist,
        this.rig.chest,
        this.rig.head,
        this.rig.leftUpperArm,
        this.rig.leftLowerArm,
        this.rig.leftHand,
        this.rig.rightUpperArm,
        this.rig.rightLowerArm,
        this.rig.rightHand,
        this.rig.leftUpperLeg,
        this.rig.leftLowerLeg,
        this.rig.rightUpperLeg,
        this.rig.rightLowerLeg,
      ];
    }
    return this._bonesCache;
  }

  public isPushComplete(): boolean {
    if (!this.active) return true;
    const horizSpeed = Math.hypot(this.pelvisVel.x, this.pelvisVel.z);
    return this.groundedContact && this.settleTime >= 0.16 && horizSpeed < 0.42;
  }

  public reset(): void {
    this.active = false;
    this.elapsedTime = 0;
    this.settleTime = 0;
    this.groundedContact = false;
    this.settled = false;
    this.bounceCount = 0;
    this.pendingImpactSpeed = 0;
    this.nodeGrounded.fill(0);
    this.pelvisVel.set(0, 0, 0);
    this.rig.bodyPivot.scale.set(1, 1, 1);
    this.rig.bodyPivot.rotation.set(0, 0, 0);
    this.rig.pelvis.position.set(0, 0.88, 0);
    this.rig.pelvis.rotation.set(0, 0, 0, 'XYZ');
    this.rig.waist.rotation.set(0, 0, 0);
    this.rig.chest.rotation.set(0, 0, 0);
    this.rig.head.rotation.set(0, 0, 0);
    this.rig.leftUpperArm.rotation.set(0, 0, 0);
    this.rig.leftLowerArm.rotation.set(0, 0, 0);
    this.rig.leftHand.rotation.set(0, 0, 0);
    this.rig.rightUpperArm.rotation.set(0, 0, 0);
    this.rig.rightLowerArm.rotation.set(0, 0, 0);
    this.rig.rightHand.rotation.set(0, 0, 0);
    this.rig.leftUpperLeg.rotation.set(0, 0, 0);
    this.rig.leftLowerLeg.rotation.set(0, 0, 0);
    this.rig.leftFoot.rotation.set(0, 0, 0);
    this.rig.rightUpperLeg.rotation.set(0, 0, 0);
    this.rig.rightLowerLeg.rotation.set(0, 0, 0);
    this.rig.rightFoot.rotation.set(0, 0, 0);
  }
}
