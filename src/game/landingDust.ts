import * as THREE from 'three';
import {
  RobloxImpactMeshPool,
  RobloxParticlePool,
} from './robloxVfxCore';

/**
 * Stylized Pixel/Roblox landing dust cloud + flared ground shockwave skirt
 * + sprint foot-kick smoke puffs and debris flecks in batched GPU draw calls.
 */
export class LandingDustSystem {
  public readonly group = new THREE.Group();

  private readonly smokePool: RobloxParticlePool;
  private readonly impactMeshes: RobloxImpactMeshPool;
  private readonly _pos = new THREE.Vector3();
  private readonly _vel = new THREE.Vector3();
  private readonly _acc = new THREE.Vector3();

  constructor() {
    this.smokePool = new RobloxParticlePool(96, THREE.NormalBlending, 4);
    this.impactMeshes = new RobloxImpactMeshPool(0, 6);
    this.group.add(this.smokePool.mesh, this.impactMeshes.group);
  }

  public spawn(feetPos: THREE.Vector3, groundY: number, intensity = 1.0): void {
    const strength = THREE.MathUtils.clamp(intensity, 0.55, 1.55);
    const puffCount = Math.round(8 + strength * 4);
    const baseAngle = Math.random() * Math.PI * 2;

    for (let i = 0; i < puffCount; i++) {
      const angle =
        baseAngle + (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const rad = 0.16 + Math.random() * 0.18;
      const speed = (1.6 + Math.random() * 1.1) * strength;
      this._pos.set(
        feetPos.x + Math.cos(angle) * rad,
        groundY + 0.08 + Math.random() * 0.06,
        feetPos.z + Math.sin(angle) * rad,
      );
      this._vel.set(
        Math.cos(angle) * speed,
        0.48 + Math.random() * 0.42,
        Math.sin(angle) * speed,
      );
      this._acc.set(0, -0.45, 0);
      this.smokePool.emit({
        sprite: 'smoke',
        pos: this._pos,
        vel: this._vel,
        accel: this._acc,
        colorStart: '#EEF6FF',
        colorEnd: '#BDD2EE',
        glow: 1.0,
        sizeStart: 0.24 * strength,
        sizeEnd: (0.58 + Math.random() * 0.2) * strength,
        opacityStart: 0.55,
        opacityEnd: 0,
        life: 0.36 + Math.random() * 0.16,
        drag: 5.2,
        rotSpeed: (Math.random() - 0.5) * 2.4,
      });
    }

    // Crisp debris specks flying slightly upward on heavy landings
    if (strength > 0.85) {
      for (let d = 0; d < 5; d++) {
        const ang = Math.random() * Math.PI * 2;
        this._pos.set(feetPos.x, groundY + 0.12, feetPos.z);
        this._vel.set(
          Math.cos(ang) * (2.2 + Math.random() * 1.8) * strength,
          1.4 + Math.random() * 1.4,
          Math.sin(ang) * (2.2 + Math.random() * 1.8) * strength,
        );
        this._acc.set(0, -9.8, 0);
        this.smokePool.emit({
          sprite: 'shard',
          pos: this._pos,
          vel: this._vel,
          accel: this._acc,
          colorStart: '#DCE8F8',
          colorEnd: '#8DA4C4',
          glow: 1.0,
          sizeStart: 0.11 * strength,
          sizeEnd: 0.05,
          opacityStart: 0.72,
          opacityEnd: 0,
          life: 0.32 + Math.random() * 0.12,
          drag: 1.8,
          rotSpeed: (Math.random() - 0.5) * 8,
        });
      }
    }

    this._pos.set(feetPos.x, groundY + 0.02, feetPos.z);
    this.impactMeshes.spawnShockRing(
      this._pos,
      '#CFE8FF',
      0.28 * strength,
      1.15 * strength,
      0.65 * strength,
      0.3,
      1.25,
    );
  }

  public spawnSprintTrailPuff(
    feetPos: THREE.Vector3,
    groundY: number,
    forwardX: number,
    forwardZ: number,
    sideSign: number,
  ): void {
    const rightX = -forwardZ;
    const rightZ = forwardX;

    for (let w = 0; w < 2; w++) {
      const lateral =
        sideSign * (0.11 + Math.random() * 0.08) + (Math.random() - 0.5) * 0.08;
      const back = 0.2 + w * 0.12 + Math.random() * 0.09;
      const backSpeed = 0.75 + Math.random() * 0.45;
      const sideSpeed =
        sideSign * (0.14 + Math.random() * 0.16) + (Math.random() - 0.5) * 0.14;

      this._pos.set(
        feetPos.x - forwardX * back + rightX * lateral,
        groundY + 0.06 + Math.random() * 0.04,
        feetPos.z - forwardZ * back + rightZ * lateral,
      );
      this._vel.set(
        -forwardX * backSpeed + rightX * sideSpeed,
        0.22 + Math.random() * 0.2,
        -forwardZ * backSpeed + rightZ * sideSpeed,
      );
      this._acc.set(0, 0.38, 0);

      this.smokePool.emit({
        sprite: 'smoke',
        pos: this._pos,
        vel: this._vel,
        accel: this._acc,
        colorStart: '#E8F2FF',
        colorEnd: '#C4D7F0',
        glow: 1.0,
        sizeStart: 0.16 + w * 0.03,
        sizeEnd: 0.46 + w * 0.12,
        opacityStart: w === 0 ? 0.34 : 0.24,
        opacityEnd: 0,
        life: 0.38 + w * 0.08 + Math.random() * 0.1,
        drag: 3.1,
        rotSpeed: (Math.random() - 0.5) * 2.2,
      });
    }
  }

  public update(dt: number): void {
    this.smokePool.update(dt);
    this.impactMeshes.update(dt);
  }

  public clear(): void {
    this.smokePool.clear();
    this.impactMeshes.clear();
  }

  public dispose(): void {
    this.clear();
    this.smokePool.dispose();
    this.impactMeshes.dispose();
  }
}
