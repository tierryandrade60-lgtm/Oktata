import * as THREE from 'three';
import { getGroundSurfaceY, hasLineOfSight } from './physics';
import type { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

interface EnergyBolt {
  kind: 'energy' | 'bullet';
  mesh: THREE.Group;
  trail: RobloxTrail;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  dmgBonus: number;
  trailAccum: number;
}

const MAX_WIND_STREAKS = 26;

interface WindStreak {
  x: number;
  y: number;
  z: number;
  length: number;
  speedMul: number;
}

/**
 * Vampire (Rogue) Visual Effects System:
 * 1. Crisp speed slipstream lines + velocity-stretched wind motes during Super Flight & Stomp Dive
 * 2. Golden-yellow Energy Projectile & Bandit Bullet with HDR RobloxTrail & spark bursts
 * 3. Ground Stomp golden-white shockwave cones + starburst burst
 * 4. Power Absorption curved RobloxBeam + flowing siphon orbs & emerald-gold self-heal particles
 */
export class VampireVfxSystem {
  public readonly group = new THREE.Group();

  private readonly particlePool = new RobloxParticlePool(240, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(10, 14);
  private readonly bolts: EnergyBolt[] = [];

  private readonly orbGeo = new THREE.SphereGeometry(0.085, 8, 8);
  private readonly tailGeo = new THREE.ConeGeometry(0.085, 0.56, 8);
  private readonly ringGeo = new THREE.RingGeometry(0.45, 0.72, 24);

  // White Wind-Line Speed Trails (Super Flight & Ground Stomp Dive)
  private readonly windStreaks: WindStreak[] = [];
  private readonly windPositions: Float32Array;
  private readonly windPosAttr: THREE.BufferAttribute;
  private readonly windMat: THREE.LineBasicMaterial;
  private readonly windLines: THREE.LineSegments;
  private windIntensity = 0;
  private windMoteAccum = 0;

  // Power Absorption Siphon Beam + Flowing Orbs + Heal Ring
  private readonly siphonGroup = new THREE.Group();
  private readonly siphonBeam: RobloxBeam;
  private readonly siphonArcBeam: RobloxBeam;
  private readonly healRing: THREE.Mesh;
  private readonly healRingMat: THREE.MeshBasicMaterial;
  private siphonOrbAccum = 0;
  private healSparkAccum = 0;
  private siphonTime = 0;

  private readonly _dir = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();
  private readonly _ctrl0 = new THREE.Vector3();
  private readonly _ctrl1 = new THREE.Vector3();
  private readonly _seg = new THREE.Vector3();
  private readonly _perpA = new THREE.Vector3();
  private readonly _perpB = new THREE.Vector3();
  private readonly _upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpAccel = new THREE.Vector3();
  private readonly _tmpEuler = new THREE.Euler();

  constructor() {
    this.ringGeo.rotateX(-Math.PI / 2);
    this.group.add(this.particlePool.mesh, this.impactPool.group);

    // 1. White Wind-Line Trails
    this.windPositions = new Float32Array(MAX_WIND_STREAKS * 2 * 3);
    this.windPosAttr = new THREE.BufferAttribute(this.windPositions, 3);
    this.windPosAttr.setUsage(THREE.DynamicDrawUsage);
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', this.windPosAttr);
    this.windMat = new THREE.LineBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    this.windLines = new THREE.LineSegments(windGeo, this.windMat);
    this.windLines.frustumCulled = false;
    this.windLines.visible = false;
    this.group.add(this.windLines);

    for (let i = 0; i < MAX_WIND_STREAKS; i++) {
      this.windStreaks.push({
        x: (Math.random() - 0.5) * 2.2,
        y: (Math.random() - 0.15) * 1.9,
        z: (Math.random() - 0.5) * 2.4,
        length: 0.9 + Math.random() * 1.45,
        speedMul: 0.75 + Math.random() * 0.55,
      });
    }

    // 2. Power Absorption Beam & Heal Aura
    this.siphonBeam = new RobloxBeam({
      texture: 'chaos',
      color0: '#FFE866',
      color1: '#5BFF95',
      width0: 0.28,
      width1: 0.22,
      glow: 2.1,
      opacity: 0.95,
      segments: 16,
      textureSpeed: 6.5,
      textureRepeat: 2.4,
      crossed: true,
    });
    this.siphonArcBeam = new RobloxBeam({
      texture: 'lightning',
      color0: '#FFF8C4',
      color1: '#42EB7D',
      width0: 0.14,
      width1: 0.14,
      glow: 1.9,
      opacity: 0.75,
      segments: 16,
      textureSpeed: 8.5,
      textureRepeat: 2.0,
      crossed: false,
    });
    this.siphonGroup.add(this.siphonBeam.mesh, this.siphonArcBeam.mesh);

    this.healRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#5BFF95').multiplyScalar(1.45),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.healRing = new THREE.Mesh(this.ringGeo, this.healRingMat);
    this.siphonGroup.add(this.healRing);

    this.siphonGroup.visible = false;
    this.group.add(this.siphonGroup);
  }

  public spawnEnergyProjectile(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    dmgBonus = 0,
  ): void {
    const dir = this._dir.subVectors(target, origin);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    else dir.normalize();

    const mesh = new THREE.Group();
    mesh.position.copy(origin);

    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFFDE0').multiplyScalar(1.7),
      transparent: true,
      opacity: 0.98,
      toneMapped: false,
    });
    const core = new THREE.Mesh(this.orbGeo, coreMat);
    mesh.add(core);

    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFD419').multiplyScalar(1.5),
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const halo = new THREE.Mesh(this.orbGeo, haloMat);
    halo.scale.setScalar(1.6);
    mesh.add(halo);

    const tailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFE033').multiplyScalar(1.4),
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const tail = new THREE.Mesh(this.tailGeo, tailMat);
    this._mid.copy(dir).negate();
    tail.quaternion.setFromUnitVectors(this._upAxis, this._mid);
    tail.position.copy(dir).multiplyScalar(-0.26);
    mesh.add(tail);

    const trail = new RobloxTrail({
      maxPoints: 14,
      width: 0.34,
      colorStart: '#FFF9C8',
      colorEnd: '#FFAE19',
      glow: 2.05,
      opacity: 0.9,
      lifetime: 0.22,
      texture: 'energy',
    });
    trail.reset(origin);
    this.group.add(mesh, trail.mesh);

    this.bolts.push({
      kind: 'energy',
      mesh,
      trail,
      coreMat,
      haloMat,
      tailMat,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.clone().multiplyScalar(50),
      age: 0,
      maxAge: 1.05,
      dmgBonus,
      trailAccum: 0,
    });

    this.spawnBurstSparks(origin, '#FFE033', 5, 2.8, 0.22);
  }

  public spawnBanditBullet(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    dmgBonus = 0,
  ): void {
    const dir = this._dir.subVectors(target, origin);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    else dir.normalize();

    const mesh = new THREE.Group();
    mesh.position.copy(origin);
    mesh.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);

    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFF4B8').multiplyScalar(1.7),
      transparent: true,
      opacity: 0.98,
      toneMapped: false,
    });
    const core = new THREE.Mesh(this.orbGeo, coreMat);
    core.scale.set(0.55, 0.55, 2.2);
    mesh.add(core);

    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFA826').multiplyScalar(1.5),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const halo = new THREE.Mesh(this.orbGeo, haloMat);
    halo.scale.set(0.95, 0.95, 2.8);
    mesh.add(halo);

    const tailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFCC33').multiplyScalar(1.4),
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const tail = new THREE.Mesh(this.tailGeo, tailMat);
    tail.rotation.x = Math.PI * 0.5;
    tail.position.z = -0.32;
    mesh.add(tail);

    const trail = new RobloxTrail({
      maxPoints: 12,
      width: 0.24,
      colorStart: '#FFF4B8',
      colorEnd: '#FF7B00',
      glow: 1.95,
      opacity: 0.88,
      lifetime: 0.18,
      texture: 'lightning',
    });
    trail.reset(origin);
    this.group.add(mesh, trail.mesh);

    this.bolts.push({
      kind: 'bullet',
      mesh,
      trail,
      coreMat,
      haloMat,
      tailMat,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.clone().multiplyScalar(42),
      age: 0,
      maxAge: 0.95,
      dmgBonus,
      trailAccum: 0,
    });

    this.spawnBurstSparks(origin, '#FFB833', 4, 2.4, 0.16);
  }

  public spawnGroundStompImpact(center: THREE.Vector3): void {
    this._tmpPos.set(center.x, center.y + 0.1, center.z);
    this.impactPool.spawnShockRing(this._tmpPos, '#FFE26A', 0.55, 5.2, 1.45, 0.4, 2.2);
    this.impactPool.spawnShockRing(this._tmpPos, '#FFFFFF', 0.35, 3.1, 2.1, 0.26, 2.3);
    this._tmpEuler.set(0, Math.random() * Math.PI * 2, 0.12);
    this.impactPool.spawnSlash(this._tmpPos, this._tmpEuler, '#FFD426', 1.2, 4.8, 0.32, 9, 2.0);
    this.particlePool.emit({
      sprite: 'starburst',
      pos: this._tmpPos,
      colorStart: '#FFFFFF',
      colorEnd: '#FFE26A',
      glow: 2.4,
      sizeStart: 2.5,
      sizeEnd: 0.2,
      life: 0.26,
    });
    this.spawnBurstSparks(center, '#FFF5B8', 16, 7.2, 0.44, true);
    this.spawnBurstSparks(center, '#FFBF1A', 12, 5.4, 0.48, true);
  }

  public spawnProjectileImpact(center: THREE.Vector3): void {
    this._tmpPos.set(center.x, center.y + 0.08, center.z);
    this.impactPool.spawnShockRing(this._tmpPos, '#FFD638', 0.28, 2.1, 1.0, 0.26, 2.1);
    this.particlePool.emit({
      sprite: 'starburst',
      pos: center,
      colorStart: '#FFF9D6',
      colorEnd: '#FFD638',
      glow: 2.2,
      sizeStart: 1.15,
      sizeEnd: 0.12,
      life: 0.18,
    });
    this.spawnBurstSparks(center, '#FFE97A', 12, 5.0, 0.36);
  }

  private spawnBurstSparks(
    origin: THREE.Vector3,
    color: string,
    count: number,
    speed: number,
    maxAge: number,
    upwardBias = false,
  ): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const elev = upwardBias
        ? 0.28 + Math.random() * 0.75
        : (Math.random() - 0.35) * 0.9;
      const spd = speed * (0.45 + Math.random() * 0.65);
      this._tmpVel.set(
        Math.cos(theta) * spd * Math.cos(elev * 0.8),
        Math.sin(elev) * spd + (upwardBias ? 1.8 : 0.4),
        Math.sin(theta) * spd * Math.cos(elev * 0.8),
      );
      this.particlePool.emit({
        sprite: i % 2 === 0 ? 'spark' : 'diamond',
        pos: origin,
        vel: this._tmpVel,
        accel: this._tmpAccel.set(0, upwardBias ? -6 : -3, 0),
        colorStart: '#FFFFFF',
        colorEnd: color,
        glow: 2.0,
        sizeStart: 0.26 + Math.random() * 0.14,
        sizeEnd: 0.04,
        life: maxAge,
        drag: 2.8,
        velocityStretch: 0.08,
      });
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    windActive: boolean,
    windDiving: boolean,
    absorbState: {
      active: boolean;
      handWorld: THREE.Vector3;
      targetWorld: THREE.Vector3;
      healerPos: THREE.Vector3;
    },
    targetProbes: ReadonlyArray<CombatTargetProbe>,
    onBoltHit: (
      targetId: string | null,
      hitDir: THREE.Vector3,
      hitPos: THREE.Vector3,
      dmgBonus: number,
      kind: 'energy' | 'bullet',
    ) => void,
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // 1. White Wind-Line Trails during Super Flight or Ground Stomp Dive
    const targetWind = windActive ? (windDiving ? 1.0 : 0.78) : 0;
    this.windIntensity = THREE.MathUtils.damp(this.windIntensity, targetWind, 10, safeDt);

    if (this.windIntensity > 0.03) {
      this.windLines.visible = true;
      this.windMat.opacity = Math.min(0.88, this.windIntensity * 0.85);

      this._dir.copy(playerVel);
      const spd = this._dir.length();
      if (spd > 0.4) {
        this._dir.divideScalar(spd);
      } else {
        this._dir.set(0, 0, -1);
      }

      if (Math.abs(this._dir.y) < 0.92) {
        this._perpA.crossVectors(this._dir, this._upAxis).normalize();
      } else {
        this._perpA.set(1, 0, 0);
      }
      this._perpB.crossVectors(this._perpA, this._dir).normalize();

      const streamRate = (windDiving ? 28 : 16 + spd * 0.85) * safeDt;
      const lenScale = windDiving ? 1.45 : Math.max(0.6, Math.min(1.45, spd / 11.5));

      for (let i = 0; i < MAX_WIND_STREAKS; i++) {
        const s = this.windStreaks[i];
        s.z -= streamRate * s.speedMul;
        if (s.z < -2.4) {
          s.z = 1.8 + Math.random() * 0.9;
          const angle = Math.random() * Math.PI * 2;
          const radius = 0.42 + Math.random() * 0.95;
          s.x = Math.cos(angle) * radius;
          s.y = Math.sin(angle) * radius;
          s.length = 0.75 + Math.random() * 1.25;
        }

        const baseX =
          playerPos.x +
          this._perpA.x * s.x +
          this._perpB.x * s.y +
          this._dir.x * s.z;
        const baseY =
          playerPos.y +
          1.05 +
          this._perpA.y * s.x +
          this._perpB.y * s.y +
          this._dir.y * s.z;
        const baseZ =
          playerPos.z +
          this._perpA.z * s.x +
          this._perpB.z * s.y +
          this._dir.z * s.z;

        const segLen = s.length * lenScale;
        const idx = i * 6;
        this.windPositions[idx] = baseX;
        this.windPositions[idx + 1] = baseY;
        this.windPositions[idx + 2] = baseZ;
        this.windPositions[idx + 3] = baseX - this._dir.x * segLen;
        this.windPositions[idx + 4] = baseY - this._dir.y * segLen;
        this.windPositions[idx + 5] = baseZ - this._dir.z * segLen;
      }
      this.windPosAttr.needsUpdate = true;

      this.windMoteAccum += safeDt * (windDiving ? 32 : 16);
      while (this.windMoteAccum >= 1) {
        this.windMoteAccum -= 1;
        this._tmpPos.set(
          playerPos.x + (Math.random() - 0.5) * 1.4,
          playerPos.y + 0.4 + Math.random() * 1.4,
          playerPos.z + (Math.random() - 0.5) * 1.4,
        );
        this._tmpVel.copy(this._dir).multiplyScalar(-8);
        this.particlePool.emit({
          sprite: 'leaf',
          pos: this._tmpPos,
          vel: this._tmpVel,
          colorStart: '#FFFFFF',
          colorEnd: windDiving ? '#FFE87A' : '#D8F2FF',
          glow: 1.5,
          sizeStart: 0.28,
          sizeEnd: 0.04,
          life: 0.24,
          drag: 2.0,
          velocityStretch: 0.16,
        });
      }
    } else {
      this.windLines.visible = false;
      this.windMoteAccum = 0;
    }

    // 2. Energy Projectiles
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += safeDt;
      b.prevPos.copy(b.pos);
      b.pos.addScaledVector(b.vel, safeDt);
      b.mesh.position.copy(b.pos);
      b.trail.update(safeDt, true, b.pos);
      const pulse = 1 + Math.sin(b.age * 34) * 0.14;
      b.mesh.scale.setScalar(pulse);

      b.trailAccum += safeDt;
      if (b.trailAccum >= 0.018) {
        b.trailAccum = 0;
        this.particlePool.emit({
          sprite: 'spark',
          pos: b.pos,
          vel: this._tmpVel.set(
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 2.2,
          ),
          colorStart: '#FFFBE0',
          colorEnd: b.kind === 'bullet' ? '#FF981A' : '#FFE033',
          glow: 1.95,
          sizeStart: 0.24,
          sizeEnd: 0.04,
          life: 0.16,
          drag: 3.0,
        });
      }

      let hitTargetId: string | null = null;
      let hitPos: THREE.Vector3 | null = null;

      this._seg.subVectors(b.pos, b.prevPos);
      const segLenSq = Math.max(1e-6, this._seg.lengthSq());
      let bestDistSq = Infinity;
      for (let j = 0; j < targetProbes.length; j++) {
        const probe = targetProbes[j];
        const centerY = probe.position.y + 0.95;
        const t = THREE.MathUtils.clamp(
          ((probe.position.x - b.prevPos.x) * this._seg.x +
            (centerY - b.prevPos.y) * this._seg.y +
            (probe.position.z - b.prevPos.z) * this._seg.z) /
            segLenSq,
          0,
          1,
        );
        const cx = b.prevPos.x + this._seg.x * t;
        const cy = b.prevPos.y + this._seg.y * t;
        const cz = b.prevPos.z + this._seg.z * t;
        const dx = cx - probe.position.x;
        const dy = cy - centerY;
        const dz = cz - probe.position.z;
        const hitR = probe.radius + 0.28;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq <= hitR * hitR && dSq < bestDistSq) {
          bestDistSq = dSq;
          hitTargetId = probe.id;
          hitPos = new THREE.Vector3(cx, cy, cz);
        }
      }

      const groundY = getGroundSurfaceY(b.pos.x, b.pos.z, b.pos.y + 0.4);
      const hitObstacle = !hasLineOfSight(
        b.prevPos.x,
        b.prevPos.y,
        b.prevPos.z,
        b.pos.x,
        b.pos.y,
        b.pos.z,
      );
      const hitGround = b.pos.y <= groundY + 0.08;

      if (hitPos || hitObstacle || hitGround || b.age >= b.maxAge) {
        const impactPos = hitPos ?? b.pos.clone();
        if (hitGround && !hitPos) impactPos.y = groundY + 0.08;
        const hitDir = this._dir.copy(b.vel).setY(0);
        if (hitDir.lengthSq() > 0.001) hitDir.normalize();
        else hitDir.set(0, 0, -1);

        if (hitTargetId || hitObstacle || hitGround) {
          this.spawnProjectileImpact(impactPos);
          onBoltHit(hitTargetId, hitDir.clone(), impactPos, b.dmgBonus, b.kind);
        }

        this.group.remove(b.mesh, b.trail.mesh);
        b.coreMat.dispose();
        b.haloMat.dispose();
        b.tailMat.dispose();
        b.trail.dispose();
        this.bolts.splice(i, 1);
      }
    }

    // 3. Power Absorption Beam & Healing Aura
    if (absorbState.active) {
      this.siphonGroup.visible = true;
      this.siphonTime += safeDt;

      const start = absorbState.targetWorld;
      const end = absorbState.handWorld;
      const sway = Math.sin(this.siphonTime * 7.5) * 0.45;
      const lift = Math.cos(this.siphonTime * 6.0) * 0.35 + 0.35;
      this._ctrl0.lerpVectors(start, end, 0.33);
      this._ctrl0.x += sway;
      this._ctrl0.y += lift;
      this._ctrl1.lerpVectors(start, end, 0.67);
      this._ctrl1.x -= sway;
      this._ctrl1.y += lift * 0.7;

      this.siphonBeam.updatePoints(start, end, safeDt, this._ctrl0, this._ctrl1, 0.04);
      this.siphonArcBeam.updatePoints(start, end, safeDt, this._ctrl1, this._ctrl0, 0.11);

      this.siphonOrbAccum += safeDt;
      if (this.siphonOrbAccum >= 0.045) {
        this.siphonOrbAccum = 0;
        this._tmpVel.subVectors(end, start).multiplyScalar(2.6);
        this.particlePool.emit({
          sprite: Math.random() > 0.45 ? 'orb' : 'chaos',
          pos: start,
          vel: this._tmpVel,
          colorStart: '#FFE666',
          colorEnd: '#5BFF95',
          glow: 2.1,
          sizeStart: 0.34,
          sizeEnd: 0.14,
          life: 0.38,
          drag: 0.4,
        });
      }

      const healPos = absorbState.healerPos;
      this.healRing.position.set(healPos.x, healPos.y + 0.08, healPos.z);
      const ringScale = 0.95 + Math.sin(this.siphonTime * 6.5) * 0.15;
      this.healRing.scale.setScalar(ringScale);
      this.healRingMat.opacity = 0.54 + Math.sin(this.siphonTime * 8) * 0.18;

      this.healSparkAccum += safeDt;
      if (this.healSparkAccum >= 0.065) {
        this.healSparkAccum = 0;
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.28 + Math.random() * 0.38;
        this._tmpPos.set(
          healPos.x + Math.cos(angle) * rad,
          healPos.y + 0.18 + Math.random() * 0.8,
          healPos.z + Math.sin(angle) * rad,
        );
        this.particlePool.emit({
          sprite: Math.random() > 0.4 ? 'spark' : 'diamond',
          pos: this._tmpPos,
          vel: this._tmpVel.set(0, 1.8 + Math.random() * 1.4, 0),
          colorStart: Math.random() > 0.38 ? '#5BFF95' : '#FFE466',
          colorEnd: '#FFFFFF',
          glow: 2.0,
          sizeStart: 0.26,
          sizeEnd: 0.04,
          life: 0.52,
          drag: 1.4,
        });
      }
    } else {
      this.siphonGroup.visible = false;
      this.siphonTime = 0;
    }

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);
  }

  public clearAll(): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      this.group.remove(b.mesh, b.trail.mesh);
      b.coreMat.dispose();
      b.haloMat.dispose();
      b.tailMat.dispose();
      b.trail.dispose();
    }
    this.bolts.length = 0;
    this.siphonGroup.visible = false;
    this.windLines.visible = false;
    this.windIntensity = 0;
    this.particlePool.clear();
    this.impactPool.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.orbGeo.dispose();
    this.tailGeo.dispose();
    this.ringGeo.dispose();
    this.windLines.geometry.dispose();
    this.windMat.dispose();
    this.siphonBeam.dispose();
    this.siphonArcBeam.dispose();
    this.healRingMat.dispose();
  }
}
