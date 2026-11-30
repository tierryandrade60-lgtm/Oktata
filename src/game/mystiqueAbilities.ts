import * as THREE from 'three';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
} from './robloxVfxCore';

interface ActiveBeamFx {
  beam: RobloxBeam;
  start: THREE.Vector3;
  end: THREE.Vector3;
  baseOpacity: number;
  age: number;
  duration: number;
}

const _tmpVel = new THREE.Vector3();
const _tmpAccel = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

export class MystiqueVfxSystem {
  private readonly parent: THREE.Object3D;
  private readonly addPool = new RobloxParticlePool(180, THREE.AdditiveBlending, 5);
  private readonly scalePool = new RobloxParticlePool(140, THREE.NormalBlending, 4);
  private readonly impactPool = new RobloxImpactMeshPool(10, 12);
  private readonly beams: ActiveBeamFx[] = [];

  constructor(parent: THREE.Object3D) {
    this.parent = parent;
    this.parent.add(this.scalePool.mesh, this.addPool.mesh, this.impactPool.group);
  }

  public spawnBulletShot(origin: THREE.Vector3, target: THREE.Vector3, accentBlue = false): void {
    const c0 = accentBlue ? '#E0F7FF' : '#FFF4C4';
    const c1 = accentBlue ? '#45B7FF' : '#FFB347';
    const beam = new RobloxBeam({
      texture: 'energy',
      color0: c0,
      color1: c1,
      width0: 0.08,
      width1: 0.05,
      glow: 2.2,
      opacity: 0.96,
      segments: 8,
      textureSpeed: 12,
      textureRepeat: 2.0,
      crossed: true,
    });
    beam.updatePoints(origin, target, 0.016);
    this.parent.add(beam.mesh);
    this.beams.push({
      beam,
      start: origin.clone(),
      end: target.clone(),
      baseOpacity: 0.96,
      age: 0,
      duration: 0.13,
    });

    this.addPool.emit({
      sprite: 'starburst',
      pos: origin,
      colorStart: '#FFFFFF',
      colorEnd: c1,
      glow: 2.2,
      sizeStart: 0.48,
      sizeEnd: 0.06,
      life: 0.11,
    });

    this.spawnSmallSparkBurst(target, accentBlue ? 0x62d4ff : 0xffb347, 0.95, 6);
  }

  public spawnBarrageShot(origin: THREE.Vector3, hitPos: THREE.Vector3): void {
    const beam = new RobloxBeam({
      texture: 'energy',
      color0: '#FFF8D4',
      color1: '#FFAA33',
      width0: 0.11,
      width1: 0.07,
      glow: 2.25,
      opacity: 0.96,
      segments: 8,
      textureSpeed: 14,
      textureRepeat: 2.2,
      crossed: true,
    });
    beam.updatePoints(origin, hitPos, 0.016);
    this.parent.add(beam.mesh);
    this.beams.push({
      beam,
      start: origin.clone(),
      end: hitPos.clone(),
      baseOpacity: 0.96,
      age: 0,
      duration: 0.16,
    });

    this.addPool.emit({
      sprite: 'starburst',
      pos: origin,
      colorStart: '#FFF9D6',
      colorEnd: '#FFAA33',
      glow: 2.2,
      sizeStart: 0.56,
      sizeEnd: 0.08,
      life: 0.12,
    });

    this.spawnSmallSparkBurst(hitPos, 0xffaa33, 1.35, 7);
  }

  public spawnChainLeapStreak(fromPos: THREE.Vector3, toPos: THREE.Vector3): void {
    const beam = new RobloxBeam({
      texture: 'chaos',
      color0: '#C4ECFF',
      color1: '#2E7BFF',
      width0: 0.42,
      width1: 0.22,
      glow: 2.0,
      opacity: 0.85,
      segments: 12,
      textureSpeed: 8.5,
      textureRepeat: 2.2,
      crossed: true,
    });
    beam.updatePoints(fromPos, toPos, 0.016);
    this.parent.add(beam.mesh);
    this.beams.push({
      beam,
      start: fromPos.clone(),
      end: toPos.clone(),
      baseOpacity: 0.85,
      age: 0,
      duration: 0.24,
    });

    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      _tmpPos.lerpVectors(fromPos, toPos, f);
      _tmpVel.set((Math.random() - 0.5) * 2.5, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 2.5);
      this.addPool.emit({
        sprite: i % 2 === 0 ? 'diamond' : 'crescent',
        pos: _tmpPos,
        vel: _tmpVel,
        colorStart: '#9BE7FF',
        colorEnd: '#1E6BFF',
        glow: 1.9,
        sizeStart: 0.34,
        sizeEnd: 0.05,
        life: 0.22,
        drag: 2.8,
        velocityStretch: 0.1,
      });
    }
  }

  public spawnChainKickImpact(pos: THREE.Vector3, dir: THREE.Vector3): void {
    this.impactPool.spawnShockRing(pos, '#70D6FF', 0.4, 3.1, 1.15, 0.34, 2.1, dir);
    this.impactPool.spawnShockRing(pos, '#FFFFFF', 0.25, 1.9, 1.5, 0.24, 2.2, dir);
    _tmpEuler.set(0.28, Math.atan2(dir.x, dir.z), 0.32);
    this.impactPool.spawnSlash(pos, _tmpEuler, '#7CE0FF', 0.85, 2.8, 0.26, 12, 2.0);

    this.addPool.emit({
      sprite: 'starburst',
      pos,
      colorStart: '#FFFFFF',
      colorEnd: '#45B7FF',
      glow: 2.35,
      sizeStart: 1.65,
      sizeEnd: 0.16,
      life: 0.22,
    });

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 3.2 + Math.random() * 4.8;
      _tmpVel.set(
        Math.cos(a) * spd + dir.x * 2.4,
        1.2 + Math.random() * 3.2,
        Math.sin(a) * spd + dir.z * 2.4,
      );
      this.addPool.emit({
        sprite: i % 3 === 0 ? 'diamond' : 'spark',
        pos,
        vel: _tmpVel,
        accel: _tmpAccel.set(0, -9.5, 0),
        colorStart: '#E0F7FF',
        colorEnd: '#38BDF8',
        glow: 2.05,
        sizeStart: 0.32,
        sizeEnd: 0.04,
        life: 0.34,
        drag: 2.4,
        velocityStretch: 0.09,
      });
    }
  }

  public spawnMorphScaleShards(
    basePos: THREE.Vector3,
    cutLocalY: number,
    direction: 'up' | 'down',
    count = 4,
  ): void {
    const darkPalette = ['#092466', '#0F3B96', '#164FC2', '#07194A'];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.12 + Math.random() * 0.28;
      _tmpPos.set(
        basePos.x + Math.cos(angle) * rad,
        basePos.y + cutLocalY + (Math.random() - 0.5) * 0.14,
        basePos.z + Math.sin(angle) * rad,
      );
      _tmpVel.set(
        Math.cos(angle) * 0.45,
        direction === 'up' ? 0.85 + Math.random() * 0.8 : -(0.85 + Math.random() * 0.8),
        Math.sin(angle) * 0.45,
      );
      this.scalePool.emit({
        sprite: i % 2 === 0 ? 'hex' : 'diamond',
        pos: _tmpPos,
        vel: _tmpVel,
        colorStart: darkPalette[i % darkPalette.length],
        colorEnd: '#1E6BFF',
        glow: 1.0,
        sizeStart: 0.24 + Math.random() * 0.14,
        sizeEnd: 0.08,
        opacityStart: 0.95,
        opacityEnd: 0,
        life: 0.28 + Math.random() * 0.1,
        drag: 1.5,
        rotSpeed: (Math.random() - 0.5) * 10,
      });
    }

    // Subtle shimmering blue morph edge spark
    _tmpPos.set(basePos.x, basePos.y + cutLocalY, basePos.z);
    this.addPool.emit({
      sprite: 'ring',
      pos: _tmpPos,
      colorStart: '#9BE7FF',
      colorEnd: '#2563EB',
      glow: 1.85,
      sizeStart: 0.55,
      sizeEnd: 0.85,
      opacityStart: 0.52,
      opacityEnd: 0,
      life: 0.22,
    });
  }

  private spawnSmallSparkBurst(
    pos: THREE.Vector3,
    colorHex: number,
    maxRadius: number,
    sparkCount: number,
  ): void {
    this.impactPool.spawnShockRing(pos, colorHex, 0.2, maxRadius, 0.8, 0.2, 2.0);
    this.addPool.emit({
      sprite: 'starburst',
      pos,
      colorStart: '#FFFFFF',
      colorEnd: colorHex,
      glow: 2.1,
      sizeStart: 0.65 * Math.min(1.5, maxRadius),
      sizeEnd: 0.08,
      life: 0.16,
    });
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 2.0 + Math.random() * 2.8;
      _tmpVel.set(Math.cos(a) * spd, 1.1 + Math.random() * 2.4, Math.sin(a) * spd);
      this.addPool.emit({
        sprite: 'spark',
        pos,
        vel: _tmpVel,
        accel: _tmpAccel.set(0, -9.5, 0),
        colorStart: '#FFFFFF',
        colorEnd: colorHex,
        glow: 1.95,
        sizeStart: 0.22,
        sizeEnd: 0.04,
        life: 0.24,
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
        fx.beam.updatePoints(fx.start, fx.end, safeDt);
        fx.beam.setOpacity(fx.baseOpacity * (1 - t));
      }
    }

    this.scalePool.update(safeDt);
    this.addPool.update(safeDt);
    this.impactPool.update(safeDt);
  }

  public clear(): void {
    for (let i = 0; i < this.beams.length; i++) {
      this.parent.remove(this.beams[i].beam.mesh);
      this.beams[i].beam.dispose();
    }
    this.beams.length = 0;
    this.scalePool.clear();
    this.addPool.clear();
    this.impactPool.clear();
  }

  public dispose(): void {
    this.clear();
    this.parent.remove(this.scalePool.mesh, this.addPool.mesh, this.impactPool.group);
    this.scalePool.dispose();
    this.addPool.dispose();
    this.impactPool.dispose();
  }
}
