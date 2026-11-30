import * as THREE from 'three';
import { getGroundSurfaceY, hasLineOfSight } from './physics';
import { buildVibraniumShieldGroup, VibraniumShieldRig } from './vibraniumShield';
import type { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

export type CapShieldThrowPhase = 'idle' | 'to-first' | 'to-second' | 'returning';

/**
 * Captain America Visual Effects & Vibranium Shield Projectile System:
 * 1. Spinning Vibranium shield projectile (throw -> ricochet curve to 2nd target -> return -> catch)
 *    with crisp kinetic RobloxTrail wake
 * 2. Concentric kinetic impact shockwaves, stylized melee slash arcs & patriotic ricochet sparks
 * 3. Forward Shield Charge aerodynamic wake barrier & slipstream sparks
 */
export class CaptainAmericaVfxSystem {
  public readonly group = new THREE.Group();

  private readonly particlePool = new RobloxParticlePool(220, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(12, 14);

  private readonly shieldRig: VibraniumShieldRig;
  private readonly shieldWrapper = new THREE.Group();
  private readonly shieldHalo: THREE.Mesh;
  private readonly shieldHaloMat: THREE.MeshBasicMaterial;
  private readonly shieldTrail: RobloxTrail;

  // Shield Charge forward kinetic shock-arc
  private readonly chargeArcGroup = new THREE.Group();
  private readonly chargeArcMat: THREE.MeshBasicMaterial;
  private readonly chargeRimMat: THREE.MeshBasicMaterial;

  // Throw state
  private throwPhase: CapShieldThrowPhase = 'idle';
  private throwElapsed = 0;
  private shieldPos = new THREE.Vector3();
  private shieldPrevPos = new THREE.Vector3();
  private shieldDir = new THREE.Vector3(0, 0, -1);
  private firstTargetId: string | null = null;
  private secondTargetId: string | null = null;
  private hitIds = new Set<string>();
  private aimDest = new THREE.Vector3();
  private curveStart = new THREE.Vector3();
  private curveCtrl = new THREE.Vector3();
  private curveT = 0;
  private curveDur = 0.28;

  private chargeSparkAccum = 0;
  private throwSparkAccum = 0;
  private time = 0;

  private readonly _tmpA = new THREE.Vector3();
  private readonly _tmpB = new THREE.Vector3();
  private readonly _tmpC = new THREE.Vector3();
  private readonly _tmpD = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpAccel = new THREE.Vector3();
  private readonly _tmpRot = new THREE.Euler();

  constructor() {
    this.group.add(this.particlePool.mesh, this.impactPool.group);

    this.shieldRig = buildVibraniumShieldGroup(1.06);
    // Orient shield horizontally like a flying discus spinning around Y
    this.shieldRig.group.rotation.x = -Math.PI * 0.5;
    this.shieldWrapper.add(this.shieldRig.group);

    this.shieldHaloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#93D5FF').multiplyScalar(1.85),
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.shieldHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.48, 28),
      this.shieldHaloMat,
    );
    this.shieldHalo.rotation.x = -Math.PI * 0.5;
    this.shieldWrapper.add(this.shieldHalo);
    this.shieldWrapper.visible = false;
    this.group.add(this.shieldWrapper);

    this.shieldTrail = new RobloxTrail({
      maxPoints: 20,
      width: 0.36,
      colorStart: '#FFFFFF',
      colorEnd: '#3B82F6',
      glow: 2.0,
      opacity: 0.9,
      lifetime: 0.3,
      texture: 'energy',
    });
    this.group.add(this.shieldTrail.mesh);

    // Shield Charge forward kinetic shock-cone
    this.chargeArcMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#60A5FA').multiplyScalar(1.65),
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.chargeRimMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E0F2FE').multiplyScalar(1.95),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const coneMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 1.08, 1.35, 20, 1, true),
      this.chargeArcMat,
    );
    coneMesh.rotation.x = -Math.PI * 0.5;
    coneMesh.position.set(0, 0, -0.32);
    const frontRing = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.66, 24),
      this.chargeRimMat,
    );
    frontRing.position.set(0, 0, -0.78);
    this.chargeArcGroup.add(coneMesh, frontRing);
    this.chargeArcGroup.visible = false;
    this.group.add(this.chargeArcGroup);
  }

  public getThrowPhase(): CapShieldThrowPhase {
    return this.throwPhase;
  }

  public isShieldAway(): boolean {
    return this.throwPhase !== 'idle';
  }

  public launchShieldThrow(
    startPos: THREE.Vector3,
    aimPoint: THREE.Vector3,
    targetId: string | null,
  ): void {
    this.throwPhase = 'to-first';
    this.throwElapsed = 0;
    this.throwSparkAccum = 0;
    this.shieldPos.copy(startPos);
    this.shieldPrevPos.copy(startPos);
    this.firstTargetId = targetId;
    this.secondTargetId = null;
    this.hitIds.clear();
    this.aimDest.copy(aimPoint);

    this.shieldDir.subVectors(aimPoint, startPos);
    if (this.shieldDir.lengthSq() < 1e-4) {
      this.shieldDir.set(0, 0, -1);
    } else {
      this.shieldDir.normalize();
    }

    this.shieldTrail.reset(startPos);
    this.shieldWrapper.position.copy(startPos);
    this.shieldWrapper.visible = true;
    this.impactPool.spawnShockRing(startPos, '#93C5FD', 0.2, 1.25, 0.65, 0.2, 1.85, this.shieldDir);
  }

  public spawnShockwave(pos: THREE.Vector3, colorHex = '#93C5FD', maxScale = 2.4): void {
    this.impactPool.spawnShockRing(pos, colorHex, 0.35, maxScale, 1.05, 0.34, 2.0);
    this.impactPool.spawnShockRing(pos, '#FFFFFF', 0.25, maxScale * 0.62, 0.7, 0.24, 2.15);
    this._tmpVel.set(0, 0, 0);
    this.particlePool.emit({
      sprite: 'starburst',
      pos,
      vel: this._tmpVel,
      life: 0.2,
      sizeStart: 0.75,
      sizeEnd: maxScale * 0.85,
      colorStart: '#FFFFFF',
      colorEnd: colorHex,
      glow: 2.2,
    });
  }

  public spawnSparks(pos: THREE.Vector3, count: number, colorHex = '#E0F2FE', speed = 8.5): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.3) * Math.PI * 0.65;
      const spd = speed * (0.55 + Math.random() * 0.7);
      this._tmpVel.set(
        Math.cos(theta) * Math.cos(phi) * spd,
        Math.sin(phi) * spd + 1.8,
        Math.sin(theta) * Math.cos(phi) * spd,
      );
      const col = i % 4 === 0 ? '#EF4444' : i % 4 === 1 ? '#3B82F6' : colorHex;
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'spark' : 'diamond',
        pos,
        vel: this._tmpVel,
        accel: this._tmpAccel.set(0, -14, 0),
        drag: 1.5,
        life: 0.24 + Math.random() * 0.16,
        sizeStart: 0.24,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: col,
        glow: 2.05,
        velocityStretch: 0.07,
      });
    }
  }

  public spawnComboStrike(pos: THREE.Vector3, forward: THREE.Vector3, isFinisher: boolean): void {
    this._tmpB.copy(pos).addScaledVector(forward, 0.85);
    this._tmpB.y += 1.05;

    const yaw = Math.atan2(forward.x, forward.z);
    this._tmpRot.set(0.18, yaw + Math.PI, isFinisher ? 0.42 : -0.32);
    this.impactPool.spawnSlash(
      this._tmpB,
      this._tmpRot,
      isFinisher ? '#FFFFFF' : '#93C5FD',
      0.55,
      isFinisher ? 2.6 : 1.75,
      0.22,
      isFinisher ? 11.5 : -10,
      2.05,
    );

    this.spawnShockwave(
      this._tmpB,
      isFinisher ? '#60A5FA' : '#BAE6FD',
      isFinisher ? 3.2 : 1.75,
    );
    this.spawnSparks(this._tmpB, isFinisher ? 16 : 8, isFinisher ? '#93C5FD' : '#FFFFFF', isFinisher ? 11.5 : 7.5);
  }

  public update(
    dt: number,
    playerCatchWorldPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    playerYaw: number,
    chargeActive: boolean,
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onShieldHit: (targetId: string, hitDir: THREE.Vector3, hitPos: THREE.Vector3) => void,
    onShieldCatch: () => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);

    // 1. Update Shield Charge Kinetic Barrier & Wake Sparks
    if (chargeActive) {
      this.chargeArcGroup.visible = true;
      const fwdX = -Math.sin(playerYaw);
      const fwdZ = -Math.cos(playerYaw);
      this.chargeArcGroup.position.set(
        playerPos.x + fwdX * 0.55,
        playerPos.y + 1.1,
        playerPos.z + fwdZ * 0.55,
      );
      this.chargeArcGroup.rotation.set(0, playerYaw, 0);
      const pulse = 0.94 + Math.sin(this.time * 24) * 0.07;
      this.chargeArcGroup.scale.setScalar(pulse);
      this.chargeArcMat.opacity = 0.34 + Math.sin(this.time * 20) * 0.08;

      this.chargeSparkAccum += safeDt;
      if (this.chargeSparkAccum >= 0.045) {
        this.chargeSparkAccum = 0;
        this._tmpC.set(
          playerPos.x + (Math.random() - 0.5) * 0.9,
          playerPos.y + 0.35 + Math.random() * 0.9,
          playerPos.z + (Math.random() - 0.5) * 0.9,
        );
        this.spawnSparks(this._tmpC, 2, '#93C5FD', 4.8);
      }
    } else {
      this.chargeArcGroup.visible = false;
    }

    // 2. Update Active Thrown Vibranium Shield
    if (this.throwPhase !== 'idle') {
      this.throwElapsed += safeDt;
      this.shieldPrevPos.copy(this.shieldPos);

      if (this.throwPhase === 'to-first') {
        const dest = this._tmpA.copy(this.aimDest);
        if (this.firstTargetId) {
          for (let i = 0; i < targetProbes.length; i++) {
            if (targetProbes[i].id === this.firstTargetId) {
              dest.set(
                targetProbes[i].position.x,
                targetProbes[i].position.y + 1.08,
                targetProbes[i].position.z,
              );
              break;
            }
          }
        }
        const toDest = this._tmpB.subVectors(dest, this.shieldPos);
        const dist = toDest.length();
        const speed = 32;
        if (dist > 0.01) {
          this.shieldDir.copy(toDest).divideScalar(dist);
        }
        const stepDist = Math.min(dist, speed * safeDt);
        this.shieldPos.addScaledVector(this.shieldDir, stepDist);

        let hitProbe: CombatTargetProbe | null = null;
        for (let i = 0; i < targetProbes.length; i++) {
          const p = targetProbes[i];
          if (this.hitIds.has(p.id)) continue;
          this._tmpC.set(p.position.x, p.position.y + 1.05, p.position.z);
          if (this._tmpC.distanceToSquared(this.shieldPos) <= 1.25 * 1.25) {
            hitProbe = p;
            break;
          }
        }

        const hitWall = !hasLineOfSight(
          this.shieldPrevPos.x,
          this.shieldPrevPos.y,
          this.shieldPrevPos.z,
          this.shieldPos.x,
          this.shieldPos.y,
          this.shieldPos.z,
        );
        if (hitProbe) {
          this.hitIds.add(hitProbe.id);
          this.spawnShockwave(this.shieldPos, '#93C5FD', 2.6);
          this.spawnSparks(this.shieldPos, 14, '#FFFFFF', 10.5);
          onShieldHit(hitProbe.id, this.shieldDir, this.shieldPos);

          let second: CombatTargetProbe | null = null;
          let bestDistSq = 12.5 * 12.5;
          for (let i = 0; i < targetProbes.length; i++) {
            const p = targetProbes[i];
            if (this.hitIds.has(p.id)) continue;
            this._tmpC.set(p.position.x, p.position.y + 1.05, p.position.z);
            const dSq = this._tmpC.distanceToSquared(this.shieldPos);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              second = p;
            }
          }

          if (second) {
            this.secondTargetId = second.id;
            this.throwPhase = 'to-second';
            this.curveStart.copy(this.shieldPos);
            const endPos = this._tmpC.set(
              second.position.x,
              second.position.y + 1.08,
              second.position.z,
            );
            const mid = this._tmpD.addVectors(this.curveStart, endPos).multiplyScalar(0.5);
            const seg = this._tmpB.subVectors(endPos, this.curveStart);
            const perp = new THREE.Vector3(-seg.z, 0, seg.x);
            if (perp.lengthSq() > 1e-4) perp.normalize();
            else perp.set(1, 0, 0);
            const segLen = Math.max(2, seg.length());
            this.curveCtrl.copy(mid).addScaledVector(perp, Math.min(3.4, segLen * 0.36));
            this.curveCtrl.y += 0.35;
            this.curveT = 0;
            this.curveDur = THREE.MathUtils.clamp(segLen / 28, 0.16, 0.46);
          } else {
            this.beginReturn(playerCatchWorldPos);
          }
        } else if (dist <= 0.45 || hitWall || this.throwElapsed >= 0.85) {
          if (hitWall) {
            this.spawnShockwave(this.shieldPos, '#60A5FA', 1.8);
            this.spawnSparks(this.shieldPos, 8, '#BAE6FD', 7.5);
          }
          this.beginReturn(playerCatchWorldPos);
        }
      } else if (this.throwPhase === 'to-second') {
        let targetAlive = false;
        const endPos = this._tmpC.copy(this.shieldPos);
        if (this.secondTargetId) {
          for (let i = 0; i < targetProbes.length; i++) {
            const p = targetProbes[i];
            if (p.id === this.secondTargetId) {
              targetAlive = true;
              endPos.set(p.position.x, p.position.y + 1.08, p.position.z);
              break;
            }
          }
        }
        if (!targetAlive) {
          this.beginReturn(playerCatchWorldPos);
        } else {
          this.curveT = Math.min(1, this.curveT + safeDt / Math.max(0.08, this.curveDur));
          const omt = 1 - this.curveT;
          this.shieldPos.set(
            omt * omt * this.curveStart.x + 2 * omt * this.curveT * this.curveCtrl.x + this.curveT * this.curveT * endPos.x,
            omt * omt * this.curveStart.y + 2 * omt * this.curveT * this.curveCtrl.y + this.curveT * this.curveT * endPos.y,
            omt * omt * this.curveStart.z + 2 * omt * this.curveT * this.curveCtrl.z + this.curveT * this.curveT * endPos.z,
          );
          this.shieldDir.subVectors(this.shieldPos, this.shieldPrevPos);
          if (this.shieldDir.lengthSq() > 1e-6) this.shieldDir.normalize();

          if (this.curveT >= 0.96 || this.shieldPos.distanceToSquared(endPos) <= 1.2 * 1.2) {
            this.hitIds.add(this.secondTargetId!);
            this.spawnShockwave(endPos, '#93C5FD', 2.8);
            this.spawnSparks(endPos, 14, '#FFFFFF', 10.5);
            onShieldHit(this.secondTargetId!, this.shieldDir, endPos);
            this.beginReturn(playerCatchWorldPos);
          }
        }
      } else if (this.throwPhase === 'returning') {
        const toHand = this._tmpA.subVectors(playerCatchWorldPos, this.shieldPos);
        const dist = toHand.length();
        const retSpeed = 35;
        if (dist > 0.01) {
          this.shieldDir.copy(toHand).divideScalar(dist);
        }
        const curveFade = THREE.MathUtils.clamp((dist - 2.2) / 10, 0, 1);
        const step = Math.min(dist, retSpeed * safeDt);
        this.shieldPos.addScaledVector(this.shieldDir, step);
        if (curveFade > 0.02) {
          this.shieldPos.x += -this.shieldDir.z * curveFade * 6.5 * safeDt;
          this.shieldPos.z += this.shieldDir.x * curveFade * 6.5 * safeDt;
        }
        const gY = getGroundSurfaceY(this.shieldPos.x, this.shieldPos.z, this.shieldPos.y + 0.5);
        if (this.shieldPos.y < gY + 0.35) {
          this.shieldPos.y = gY + 0.35;
        }

        if (dist <= 1.05 || this.throwElapsed >= 2.8) {
          this.throwPhase = 'idle';
          this.shieldWrapper.visible = false;
          this.shieldTrail.update(safeDt, false, this.shieldPos);
          this.spawnSparks(playerCatchWorldPos, 8, '#BAE6FD', 5.8);
          onShieldCatch();
        }
      }

      if (this.throwPhase !== 'idle') {
        this.shieldWrapper.position.copy(this.shieldPos);
        this.shieldWrapper.rotation.y += safeDt * 28;
        this.shieldWrapper.rotation.z = Math.sin(this.time * 14) * 0.14;
        this.shieldTrail.update(safeDt, true, this.shieldPos);

        this.throwSparkAccum += safeDt * 24;
        while (this.throwSparkAccum >= 1) {
          this.throwSparkAccum -= 1;
          this._tmpVel.set(
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 2.2,
          );
          this.particlePool.emit({
            sprite: 'diamond',
            pos: this.shieldPos,
            vel: this._tmpVel,
            life: 0.2,
            sizeStart: 0.18,
            sizeEnd: 0.03,
            colorStart: '#FFFFFF',
            colorEnd: '#60A5FA',
            glow: 1.9,
          });
        }
      }
    }
  }

  private beginReturn(playerCatchPos: THREE.Vector3): void {
    this.throwPhase = 'returning';
    this.shieldDir.subVectors(playerCatchPos, this.shieldPos);
    if (this.shieldDir.lengthSq() > 1e-4) this.shieldDir.normalize();
  }

  public clearAll(): void {
    this.throwPhase = 'idle';
    this.firstTargetId = null;
    this.secondTargetId = null;
    this.hitIds.clear();
    this.shieldWrapper.visible = false;
    this.shieldTrail.reset();
    this.chargeArcGroup.visible = false;
    this.particlePool.clear();
    this.impactPool.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.shieldRig.dispose();
    this.shieldHaloMat.dispose();
    this.shieldHalo.geometry.dispose();
    this.shieldTrail.dispose();
    this.chargeArcMat.dispose();
    this.chargeRimMat.dispose();
  }
}
