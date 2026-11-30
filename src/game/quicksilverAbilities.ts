import * as THREE from 'three';
import { CombatTargetProbe } from './scarletWitchAbilities';
import {
  RobloxBeam,
  RobloxImpactMeshPool,
  RobloxParticlePool,
  RobloxTrail,
} from './robloxVfxCore';

let cachedWhiteWindTex: THREE.CanvasTexture | null = null;

function createWhiteWindTexture(): THREE.CanvasTexture {
  if (cachedWhiteWindTex) return cachedWhiteWindTex;
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.45, 'rgba(235, 250, 245, 0.48)');
  grad.addColorStop(1.0, 'rgba(220, 255, 240, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedWhiteWindTex = tex;
  return tex;
}

interface AfterimageGhost {
  mesh: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface WindTornadoOrbit {
  angle: number;
  angVel: number;
  radius: number;
  height: number;
  bobPhase: number;
}

interface TimeStopSphereState {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  center: THREE.Vector3;
  age: number;
  expandDuration: number;
  holdDuration: number;
  fadeDuration: number;
  maxRadius: number;
  currentRadius: number;
  frozenIds: Set<string>;
}

export type QuicksilverVfxPalette = 'blue' | 'green';

interface QuicksilverPaletteColors {
  lightningHex: number;
  windRingHex: number;
  punchRingHex: number;
  finisherRingHex: number;
  streakHex: number;
  timeStopHex: number;
  afterimageHex: number;
}

const QS_PALETTES: Record<QuicksilverVfxPalette, QuicksilverPaletteColors> = {
  blue: {
    lightningHex: 0x56d8ff,
    windRingHex: 0xebf8ff,
    punchRingHex: 0x38b6ff,
    finisherRingHex: 0xb8eeff,
    streakHex: 0x8ce4ff,
    timeStopHex: 0x38b6ff,
    afterimageHex: 0x3ebeff,
  },
  green: {
    lightningHex: 0x62ffb0,
    windRingHex: 0xf4fff9,
    punchRingHex: 0x52ffa8,
    finisherRingHex: 0xc2ffe0,
    streakHex: 0xa4ffd0,
    timeStopHex: 0x3cff96,
    afterimageHex: 0x4cff9e,
  },
};

export class QuicksilverVfxSystem {
  public readonly group = new THREE.Group();

  private palette: QuicksilverVfxPalette = 'blue';
  private palColors: QuicksilverPaletteColors = QS_PALETTES.blue;
  private readonly windTex: THREE.CanvasTexture;
  private readonly lightningMat: THREE.LineBasicMaterial;

  private readonly particlePool = new RobloxParticlePool(240, THREE.AdditiveBlending, 5);
  private readonly impactPool = new RobloxImpactMeshPool(14, 14);

  // Super speed lightning arcs, dual speedster RobloxTrails & afterimage ghosts
  private readonly speedTrailLeft: RobloxTrail;
  private readonly speedTrailRight: RobloxTrail;
  private readonly speedBolts: THREE.Line[] = [];
  private readonly dashBeams: Array<{
    beam: RobloxBeam;
    start: THREE.Vector3;
    end: THREE.Vector3;
    age: number;
    duration: number;
  }> = [];
  private readonly afterimages: AfterimageGhost[] = [];
  private readonly ghostTorsoGeo = new THREE.BoxGeometry(0.56, 0.68, 0.32);
  private readonly ghostHeadGeo = new THREE.BoxGeometry(0.38, 0.38, 0.38);
  private readonly ghostLegsGeo = new THREE.BoxGeometry(0.48, 0.7, 0.3);
  private ghostSpawnAccum = 0;
  private speedSparkAccum = 0;

  // Wind tornado (toggleable)
  private tornadoActive = false;
  private readonly tornadoCenter = new THREE.Vector3();
  private readonly tornadoGroup = new THREE.Group();
  private readonly tornadoRings: THREE.Mesh[] = [];
  private readonly tornadoWindSprites: Array<{
    sprite: THREE.Sprite;
    angle: number;
    speed: number;
    radius: number;
    height: number;
  }> = [];
  private readonly tornadoBolts: THREE.Line[] = [];
  private tornadoDmgTimer = 0;
  private tornadoParticleAccum = 0;
  private readonly tornadoOrbits = new Map<string, WindTornadoOrbit>();

  // Time Stop translucent sphere
  private timeStopState: TimeStopSphereState | null = null;
  private readonly timeStopSphereGeo = new THREE.SphereGeometry(1, 36, 24);
  private readonly _tmpA = new THREE.Vector3();
  private readonly _tmpB = new THREE.Vector3();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpVel = new THREE.Vector3();
  private readonly _tmpRot = new THREE.Euler();
  private readonly _activeIds = new Set<string>();
  private readonly _aliveIds = new Set<string>();
  private animTime = 0;

  constructor(palette: QuicksilverVfxPalette = 'blue') {
    this.palette = palette;
    this.palColors = QS_PALETTES[palette];
    this.windTex = createWhiteWindTexture();
    this.lightningMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(this.palColors.lightningHex).multiplyScalar(1.95),
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.group.add(this.particlePool.mesh, this.impactPool.group);

    this.speedTrailLeft = new RobloxTrail({
      maxPoints: 20,
      width: 0.28,
      colorStart: '#FFFFFF',
      colorEnd: this.palColors.lightningHex,
      glow: 2.15,
      opacity: 0.9,
      lifetime: 0.26,
      texture: 'lightning',
    });
    this.speedTrailRight = new RobloxTrail({
      maxPoints: 20,
      width: 0.28,
      colorStart: '#FFFFFF',
      colorEnd: this.palColors.lightningHex,
      glow: 2.15,
      opacity: 0.9,
      lifetime: 0.26,
      texture: 'lightning',
    });
    this.group.add(this.speedTrailLeft.mesh, this.speedTrailRight.mesh);

    // 4 speed lightning bolts around Quicksilver
    for (let i = 0; i < 4; i++) {
      const pts = Array.from({ length: 7 }, () => new THREE.Vector3());
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        this.lightningMat,
      );
      line.visible = false;
      this.speedBolts.push(line);
      this.group.add(line);
    }

    this.initWindTornadoVisual();
  }

  public setPalette(palette: QuicksilverVfxPalette): void {
    if (this.palette === palette) return;
    this.palette = palette;
    this.palColors = QS_PALETTES[palette];
    this.lightningMat.color.setHex(this.palColors.lightningHex).multiplyScalar(1.95);
    this.speedTrailLeft.setColors('#FFFFFF', this.palColors.lightningHex, 2.15);
    this.speedTrailRight.setColors('#FFFFFF', this.palColors.lightningHex, 2.15);
    for (let i = 0; i < this.tornadoRings.length; i++) {
      (this.tornadoRings[i].material as THREE.MeshBasicMaterial).color
        .setHex(this.palColors.windRingHex)
        .multiplyScalar(1.35);
    }
    if (this.timeStopState) {
      this.timeStopState.mat.color.setHex(this.palColors.timeStopHex);
    }
  }

  private initWindTornadoVisual(): void {
    this.tornadoGroup.visible = false;

    const tiers = 10;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const radius = 1.45 + t * 3.85;
      const geo = new THREE.TorusGeometry(radius, 0.16 + t * 0.12, 8, 36);
      geo.rotateX(Math.PI * 0.5);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.palColors.windRingHex).multiplyScalar(1.35),
        transparent: true,
        opacity: 0.38 - t * 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.position.y = 0.28 + t * 4.4;
      this.tornadoRings.push(ring);
      this.tornadoGroup.add(ring);
    }

    for (let i = 0; i < 24; i++) {
      const t = i / 24;
      const mat = new THREE.SpriteMaterial({
        map: this.windTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      const sc = 1.6 + t * 2.2;
      s.scale.set(sc, sc * 0.65, 1);
      this.tornadoGroup.add(s);
      this.tornadoWindSprites.push({
        sprite: s,
        angle: (i * Math.PI * 2) / 5,
        speed: 6.5 + (1 - t) * 5.0,
        radius: 1.4 + t * 3.6,
        height: 0.35 + t * 4.5,
      });
    }

    for (let b = 0; b < 5; b++) {
      const pts = Array.from({ length: 7 }, () => new THREE.Vector3());
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        this.lightningMat,
      );
      this.tornadoBolts.push(line);
      this.tornadoGroup.add(line);
    }

    this.group.add(this.tornadoGroup);
  }

  public isWindTornadoActive(): boolean {
    return this.tornadoActive;
  }

  public getWindTornadoCenter(): THREE.Vector3 {
    return this.tornadoCenter;
  }

  public setWindTornado(active: boolean, center?: THREE.Vector3): void {
    this.tornadoActive = active;
    this.tornadoGroup.visible = active;
    if (active && center) {
      this.tornadoCenter.set(center.x, 0, center.z);
      this.tornadoGroup.position.copy(this.tornadoCenter);
      this.tornadoDmgTimer = 0;
      this.impactPool.spawnShockRing(center, this.palColors.windRingHex, 0.5, 4.2, 1.4, 0.36, 1.9);
    }
  }

  public spawnBlitzDash(fromPos: THREE.Vector3, toPos: THREE.Vector3, yaw: number): void {
    this.spawnAfterimage(fromPos, yaw);
    this.impactPool.spawnShockRing(fromPos, this.palColors.lightningHex, 0.35, 2.2, 0.9, 0.24, 2.1);

    for (let k = 0; k < 2; k++) {
      const beam = new RobloxBeam({
        texture: 'lightning',
        color0: '#FFFFFF',
        color1: k === 0 ? this.palColors.lightningHex : this.palColors.streakHex,
        width0: 0.32,
        width1: 0.14,
        glow: 2.3,
        opacity: 0.96,
        segments: 10,
        textureSpeed: 12,
        textureRepeat: 2.0,
      });
      const start = new THREE.Vector3(fromPos.x, fromPos.y + 0.95 + (k - 0.5) * 0.25, fromPos.z);
      const end = new THREE.Vector3(toPos.x, toPos.y + 0.95 + (k - 0.5) * 0.25, toPos.z);
      beam.updatePoints(start, end, 0.016, undefined, undefined, 0.28);
      this.group.add(beam.mesh);
      this.dashBeams.push({
        beam,
        start,
        end,
        age: 0,
        duration: 0.24,
      });
    }
  }

  public spawnPunchImpact(worldPos: THREE.Vector3, isFinisher: boolean): void {
    this._tmpPos.set(
      worldPos.x + (Math.random() - 0.5) * 0.35,
      worldPos.y + 0.95 + (Math.random() - 0.5) * 0.4,
      worldPos.z + (Math.random() - 0.5) * 0.35,
    );

    this._tmpRot.set((Math.random() - 0.5) * 0.9, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.9);
    this.impactPool.spawnSlash(
      this._tmpPos,
      this._tmpRot,
      isFinisher ? this.palColors.finisherRingHex : this.palColors.punchRingHex,
      0.45,
      isFinisher ? 2.8 : 1.55,
      isFinisher ? 0.3 : 0.18,
      14,
      2.15,
    );
    this.impactPool.spawnShockRing(
      this._tmpPos,
      isFinisher ? '#FFFFFF' : this.palColors.streakHex,
      0.25,
      isFinisher ? 3.2 : 1.6,
      0.85,
      isFinisher ? 0.34 : 0.2,
      2.1,
    );

    const burstCount = isFinisher ? 12 : 5;
    for (let i = 0; i < burstCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (isFinisher ? 8.5 : 5.2) * (0.6 + Math.random() * 0.6);
      this._tmpVel.set(Math.cos(a) * spd, (Math.random() - 0.2) * spd * 0.6, Math.sin(a) * spd);
      this.particlePool.emit({
        sprite: i === 0 && isFinisher ? 'starburst' : 'bolt',
        pos: this._tmpPos,
        vel: this._tmpVel,
        drag: 2.8,
        life: isFinisher ? 0.3 : 0.18,
        sizeStart: isFinisher ? 0.42 : 0.22,
        sizeEnd: 0.04,
        colorStart: '#FFFFFF',
        colorEnd: this.palColors.lightningHex,
        glow: 2.2,
        velocityStretch: 0.08,
      });
    }
  }

  public spawnTimeStop(center: THREE.Vector3): boolean {
    if (this.timeStopState) return false;

    const mat = new THREE.MeshBasicMaterial({
      color: this.palColors.timeStopHex,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.timeStopSphereGeo, mat);
    mesh.position.set(center.x, 0.9, center.z);
    mesh.scale.setScalar(0.35);
    this.group.add(mesh);

    this.impactPool.spawnShockRing(center, this.palColors.lightningHex, 0.4, 5.2, 1.1, 0.4, 2.0);

    this.timeStopState = {
      mesh,
      mat,
      center: new THREE.Vector3(center.x, 0.9, center.z),
      age: 0,
      expandDuration: 0.65,
      holdDuration: 4.5,
      fadeDuration: 0.48,
      maxRadius: 11.5,
      currentRadius: 0.35,
      frozenIds: new Set<string>(),
    };
    return true;
  }

  private spawnAfterimage(pos: THREE.Vector3, yaw: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.palColors.afterimageHex).multiplyScalar(1.45),
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const g = new THREE.Group();
    const torso = new THREE.Mesh(this.ghostTorsoGeo, mat);
    torso.position.y = 1.1;
    const head = new THREE.Mesh(this.ghostHeadGeo, mat);
    head.position.y = 1.66;
    const legs = new THREE.Mesh(this.ghostLegsGeo, mat);
    legs.position.y = 0.4;
    g.add(torso, head, legs);
    g.position.copy(pos);
    g.rotation.y = yaw;
    this.group.add(g);

    this.afterimages.push({
      mesh: g,
      mat,
      age: 0,
      maxAge: 0.24,
    });
  }

  private randomizeLightning(line: THREE.Line, a: THREE.Vector3, b: THREE.Vector3, jitter: number): void {
    const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const env = Math.sin(t * Math.PI);
      posAttr.setXYZ(
        i,
        THREE.MathUtils.lerp(a.x, b.x, t) + (Math.random() - 0.5) * jitter * env,
        THREE.MathUtils.lerp(a.y, b.y, t) + (Math.random() - 0.5) * jitter * env,
        THREE.MathUtils.lerp(a.z, b.z, t) + (Math.random() - 0.5) * jitter * env,
      );
    }
    posAttr.needsUpdate = true;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    horizontalSpeed: number,
    speedEffectsActive: boolean,
    targets: ReadonlyArray<CombatTargetProbe>,
    callbacks: {
      onWindTornadoControl?: (
        id: string,
        pos: THREE.Vector3,
        yaw: number,
        tickDamage: number,
      ) => void;
      onWindTornadoRelease?: (id: string) => void;
      onTimeFreezeChange?: (id: string, frozen: boolean) => void;
    },
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.animTime += safeDt;

    this.particlePool.update(safeDt);
    this.impactPool.update(safeDt);

    // 1. Super Speed lightning, dual trails & afterimages
    const showSpeedVfx = speedEffectsActive && (horizontalSpeed > 2.2 || this.tornadoActive);
    const cosY = Math.cos(playerYaw);
    const sinY = Math.sin(playerYaw);
    this._tmpA.set(playerPos.x + cosY * 0.34, playerPos.y + 1.15, playerPos.z - sinY * 0.34);
    this._tmpB.set(playerPos.x - cosY * 0.34, playerPos.y + 1.15, playerPos.z + sinY * 0.34);
    const emitTrails = speedEffectsActive && horizontalSpeed > 3.2;
    this.speedTrailLeft.update(safeDt, emitTrails, this._tmpA);
    this.speedTrailRight.update(safeDt, emitTrails, this._tmpB);

    if (emitTrails) {
      this.speedSparkAccum += safeDt * 28;
      while (this.speedSparkAccum >= 1) {
        this.speedSparkAccum -= 1;
        this._tmpPos.set(
          playerPos.x + (Math.random() - 0.5) * 0.65,
          playerPos.y + 0.3 + Math.random() * 1.2,
          playerPos.z + (Math.random() - 0.5) * 0.65,
        );
        this._tmpVel.set(
          (Math.random() - 0.5) * 1.5,
          0.5 + Math.random() * 1.2,
          (Math.random() - 0.5) * 1.5,
        );
        this.particlePool.emit({
          sprite: Math.random() > 0.45 ? 'bolt' : 'spark',
          pos: this._tmpPos,
          vel: this._tmpVel,
          life: 0.22,
          sizeStart: 0.22,
          sizeEnd: 0.04,
          colorStart: '#FFFFFF',
          colorEnd: this.palColors.lightningHex,
          glow: 2.1,
        });
      }
    } else {
      this.speedSparkAccum = 0;
    }

    for (let i = 0; i < this.speedBolts.length; i++) {
      const line = this.speedBolts[i];
      line.visible = showSpeedVfx;
      if (showSpeedVfx) {
        const ang = (i * Math.PI * 0.5) + this.animTime * 9;
        this._tmpA.set(
          playerPos.x + Math.cos(ang) * 0.42,
          playerPos.y + 0.35 + Math.random() * 0.4,
          playerPos.z + Math.sin(ang) * 0.42,
        );
        this._tmpB.set(
          playerPos.x + Math.cos(ang + 1.2) * 0.42,
          playerPos.y + 1.4 + Math.random() * 0.3,
          playerPos.z + Math.sin(ang + 1.2) * 0.42,
        );
        this.randomizeLightning(line, this._tmpA, this._tmpB, 0.35);
      }
    }

    if (speedEffectsActive && horizontalSpeed > 4.5) {
      this.ghostSpawnAccum += safeDt;
      if (this.ghostSpawnAccum >= 0.045) {
        this.ghostSpawnAccum = 0;
        this.spawnAfterimage(playerPos, playerYaw);
      }
    } else {
      this.ghostSpawnAccum = 0;
    }

    for (let i = this.dashBeams.length - 1; i >= 0; i--) {
      const db = this.dashBeams[i];
      db.age += safeDt;
      const u = Math.min(1, db.age / db.duration);
      db.beam.setOpacity(0.96 * (1 - u));
      db.beam.updatePoints(db.start, db.end, safeDt, undefined, undefined, 0.22);
      if (u >= 1) {
        this.group.remove(db.beam.mesh);
        db.beam.dispose();
        this.dashBeams.splice(i, 1);
      }
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const g = this.afterimages[i];
      g.age += safeDt;
      const u = Math.min(1, g.age / g.maxAge);
      g.mat.opacity = 0.36 * (1 - u);
      if (u >= 1) {
        this.group.remove(g.mesh);
        g.mat.dispose();
        this.afterimages.splice(i, 1);
      }
    }

    // 2. Wind Tornado
    if (this.tornadoActive) {
      for (let i = 0; i < this.tornadoRings.length; i++) {
        const ring = this.tornadoRings[i];
        ring.rotation.y += (8.5 - i * 0.45) * safeDt;
        const wob = Math.sin(this.animTime * 9 + i) * 0.14;
        ring.position.x = wob;
        ring.position.z = Math.cos(this.animTime * 8 + i) * 0.14;
      }

      for (const s of this.tornadoWindSprites) {
        s.angle += s.speed * safeDt;
        s.sprite.position.set(
          Math.cos(s.angle) * s.radius,
          s.height + Math.sin(this.animTime * 6 + s.angle) * 0.18,
          Math.sin(s.angle) * s.radius,
        );
      }

      for (let b = 0; b < this.tornadoBolts.length; b++) {
        const a0 = this.animTime * 11 + (b * Math.PI * 2) / this.tornadoBolts.length;
        this._tmpA.set(Math.cos(a0) * 1.5, 0.35, Math.sin(a0) * 1.5);
        this._tmpB.set(Math.cos(a0 + 1.1) * 4.8, 4.4, Math.sin(a0 + 1.1) * 4.8);
        this.randomizeLightning(this.tornadoBolts[b], this._tmpA, this._tmpB, 0.65);
      }

      this.tornadoParticleAccum += safeDt * 34;
      while (this.tornadoParticleAccum >= 1) {
        this.tornadoParticleAccum -= 1;
        const hFrac = Math.random();
        const rad = 1.45 + hFrac * 3.5;
        const a = Math.random() * Math.PI * 2;
        this._tmpPos.set(
          this.tornadoCenter.x + Math.cos(a) * rad,
          0.35 + hFrac * 4.2,
          this.tornadoCenter.z + Math.sin(a) * rad,
        );
        this._tmpVel.set(-Math.sin(a) * 6.5, 2.2, Math.cos(a) * 6.5);
        this.particlePool.emit({
          sprite: Math.random() > 0.4 ? 'leaf' : 'bolt',
          pos: this._tmpPos,
          vel: this._tmpVel,
          life: 0.28,
          sizeStart: 0.28,
          sizeEnd: 0.06,
          colorStart: '#FFFFFF',
          colorEnd: this.palColors.lightningHex,
          glow: 1.9,
          velocityStretch: 0.06,
        });
      }

      this.tornadoDmgTimer += safeDt;
      const tickDmg = this.tornadoDmgTimer >= 0.5;
      if (tickDmg) this.tornadoDmgTimer -= 0.5;

      this._activeIds.clear();
      for (const t of targets) {
        const d = Math.hypot(
          t.position.x - this.tornadoCenter.x,
          t.position.z - this.tornadoCenter.z,
        );
        if (d <= 6.8 || (this.tornadoOrbits.has(t.id) && d <= 8.2)) {
          this._activeIds.add(t.id);
          let orb = this.tornadoOrbits.get(t.id);
          if (!orb) {
            orb = {
              angle: Math.atan2(
                t.position.z - this.tornadoCenter.z,
                t.position.x - this.tornadoCenter.x,
              ),
              angVel: 5.2 + Math.random() * 2.2,
              radius: 2.1 + Math.random() * 1.9,
              height: 0.7 + Math.random() * 1.8,
              bobPhase: Math.random() * Math.PI * 2,
            };
            this.tornadoOrbits.set(t.id, orb);
          }
          orb.angle += orb.angVel * safeDt;
          this._tmpPos.set(
            this.tornadoCenter.x + Math.cos(orb.angle) * orb.radius,
            orb.height + Math.sin(this.animTime * 6 + orb.bobPhase) * 0.35,
            this.tornadoCenter.z + Math.sin(orb.angle) * orb.radius,
          );
          callbacks.onWindTornadoControl?.(
            t.id,
            this._tmpPos,
            orb.angle + Math.PI * 0.5,
            tickDmg ? 7 : 0,
          );
        }
      }

      for (const id of this.tornadoOrbits.keys()) {
        if (!this._activeIds.has(id)) {
          this.tornadoOrbits.delete(id);
          callbacks.onWindTornadoRelease?.(id);
        }
      }
    } else if (this.tornadoOrbits.size > 0) {
      for (const id of this.tornadoOrbits.keys()) {
        callbacks.onWindTornadoRelease?.(id);
      }
      this.tornadoOrbits.clear();
    }

    // 3. Time Stop translucent sphere
    if (this.timeStopState) {
      const ts = this.timeStopState;
      ts.age += safeDt;
      const total = ts.expandDuration + ts.holdDuration + ts.fadeDuration;
      if (ts.age < ts.expandDuration) {
        const k = 1 - Math.pow(1 - ts.age / ts.expandDuration, 3);
        ts.currentRadius = 0.35 + (ts.maxRadius - 0.35) * k;
        ts.mat.opacity = 0.25;
      } else if (ts.age < ts.expandDuration + ts.holdDuration) {
        ts.currentRadius = ts.maxRadius;
        ts.mat.opacity = 0.22;
      } else {
        const f = Math.min(
          1,
          (ts.age - ts.expandDuration - ts.holdDuration) / ts.fadeDuration,
        );
        ts.mat.opacity = 0.22 * (1 - f);
      }

      ts.mesh.scale.setScalar(ts.currentRadius);

      if (ts.age >= total) {
        for (const id of ts.frozenIds) {
          callbacks.onTimeFreezeChange?.(id, false);
        }
        ts.frozenIds.clear();
        this.group.remove(ts.mesh);
        ts.mat.dispose();
        this.timeStopState = null;
      } else {
        this._aliveIds.clear();
        for (const t of targets) {
          this._aliveIds.add(t.id);
          const dist = Math.hypot(
            t.position.x - ts.center.x,
            t.position.y + 0.9 - ts.center.y,
            t.position.z - ts.center.z,
          );
          if (dist <= ts.currentRadius + 0.45 && !ts.frozenIds.has(t.id)) {
            ts.frozenIds.add(t.id);
            callbacks.onTimeFreezeChange?.(t.id, true);
          }
        }
        for (const id of ts.frozenIds) {
          if (!this._aliveIds.has(id)) {
            ts.frozenIds.delete(id);
          }
        }
      }
    }
  }

  public clearAll(
    onWindRelease?: (id: string) => void,
    onTimeUnfreeze?: (id: string) => void,
  ): void {
    this.tornadoActive = false;
    this.tornadoGroup.visible = false;
    this.speedTrailLeft.reset();
    this.speedTrailRight.reset();
    this.particlePool.clear();
    this.impactPool.clear();

    for (const id of this.tornadoOrbits.keys()) {
      onWindRelease?.(id);
    }
    this.tornadoOrbits.clear();

    if (this.timeStopState) {
      for (const id of this.timeStopState.frozenIds) {
        onTimeUnfreeze?.(id);
      }
      this.group.remove(this.timeStopState.mesh);
      this.timeStopState.mat.dispose();
      this.timeStopState = null;
    }

    for (const l of this.speedBolts) l.visible = false;
    for (const db of this.dashBeams) {
      this.group.remove(db.beam.mesh);
      db.beam.dispose();
    }
    this.dashBeams.length = 0;
    for (const g of this.afterimages) {
      this.group.remove(g.mesh);
      g.mat.dispose();
    }
    this.afterimages.length = 0;
  }

  public dispose(): void {
    this.clearAll();
    this.particlePool.dispose();
    this.impactPool.dispose();
    this.speedTrailLeft.dispose();
    this.speedTrailRight.dispose();
    this.ghostTorsoGeo.dispose();
    this.ghostHeadGeo.dispose();
    this.ghostLegsGeo.dispose();
    this.timeStopSphereGeo.dispose();
    for (const r of this.tornadoRings) {
      r.geometry.dispose();
      (r.material as THREE.Material).dispose();
    }
    for (const ws of this.tornadoWindSprites) {
      (ws.sprite.material as THREE.Material).dispose();
    }
    for (const tb of this.tornadoBolts) tb.geometry.dispose();
    for (const sb of this.speedBolts) sb.geometry.dispose();
    this.lightningMat.dispose();
  }
}
