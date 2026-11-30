export type ImpactIntensity = 'light' | 'medium' | 'heavy' | 'extreme' | 'custom';

export type ImpactPhase =
  | 'normal'
  | 'knockback'
  | 'ragdoll'
  | 'airborne'
  | 'landing'
  | 'recovering';

export interface ImpactPresetConfig {
  minUpward: number;
  maxUpward: number;
  maxHoriz: number;
  horizToUpRatio: number;
  defaultRagdollSec: number;
  controlLockSec: number;
}

export const IMPACT_PRESETS: Record<
  Exclude<ImpactIntensity, 'custom'>,
  ImpactPresetConfig
> = {
  light: {
    minUpward: 2.1,
    maxUpward: 4.5,
    maxHoriz: 8.0,
    horizToUpRatio: 0.36,
    defaultRagdollSec: 0,
    controlLockSec: 0.24,
  },
  medium: {
    minUpward: 3.6,
    maxUpward: 7.5,
    maxHoriz: 14.0,
    horizToUpRatio: 0.38,
    defaultRagdollSec: 1.25,
    controlLockSec: 0.42,
  },
  heavy: {
    minUpward: 5.2,
    maxUpward: 11.5,
    maxHoriz: 21.0,
    horizToUpRatio: 0.42,
    defaultRagdollSec: 1.8,
    controlLockSec: 0.58,
  },
  extreme: {
    minUpward: 7.0,
    maxUpward: 16.5,
    maxHoriz: 29.0,
    horizToUpRatio: 0.46,
    defaultRagdollSec: 2.4,
    controlLockSec: 0.75,
  },
};

export interface BallisticImpulseResult {
  vx: number;
  vy: number;
  vz: number;
  horizSpeed: number;
  intensity: ImpactIntensity;
  shouldLaunchAirborne: boolean;
}

export interface ResolveBallisticOptions {
  intensity?: ImpactIntensity;
  wasGrounded?: boolean;
  allowDownwardSpike?: boolean;
  minHorizForLift?: number;
}

/** Deterministic 32-bit FNV-1a hash returning unsigned non-zero seed. */
export function hashSeed(input: string | number): number {
  let h = 0x811c9dc5;
  if (typeof input === 'number') {
    const n = Math.imul(Math.floor(input) | 0, 0x9e3779b1) >>> 0;
    h ^= n & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  } else {
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  const res = h >>> 0;
  return res === 0 ? 0x6d2b79f5 : res;
}

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  if (s === 0) s = 0x6d2b79f5;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function inferImpactIntensity(
  horizSpeed: number,
  vertSpeed: number,
  ragdollSec = 0,
): Exclude<ImpactIntensity, 'custom'> {
  const score = horizSpeed + Math.max(0, vertSpeed) * 1.15 + ragdollSec * 2.5;
  if (score >= 22 || horizSpeed >= 18) return 'extreme';
  if (score >= 13.5 || horizSpeed >= 10.5 || ragdollSec >= 1.45) return 'heavy';
  if (score >= 7.0 || horizSpeed >= 5.2 || ragdollSec > 0.15) return 'medium';
  return 'light';
}

/**
 * Resolves any knockback vector into a physically valid ballistic launch impulse
 * guaranteeing upward arc lift above ground-sliding thresholds while preserving
 * horizontal momentum and clamping extremes safely.
 */
export function resolveBallisticImpulse(
  rawKx: number,
  rawKy: number,
  rawKz: number,
  options?: ResolveBallisticOptions,
): BallisticImpulseResult {
  let vx = Number.isFinite(rawKx) ? rawKx : 0;
  let vy = Number.isFinite(rawKy) ? rawKy : 0;
  let vz = Number.isFinite(rawKz) ? rawKz : 0;

  let horizSpeed = Math.hypot(vx, vz);
  const resolvedIntensity =
    options?.intensity && options.intensity !== 'custom'
      ? options.intensity
      : inferImpactIntensity(horizSpeed, vy, 0);

  const preset = IMPACT_PRESETS[resolvedIntensity];

  // Clamp horizontal component smoothly within arena bounds
  const maxHoriz = 30.0;
  if (horizSpeed > maxHoriz) {
    const scale = maxHoriz / horizSpeed;
    vx *= scale;
    vz *= scale;
    horizSpeed = maxHoriz;
  }

  const minLiftHoriz = options?.minHorizForLift ?? 0.65;
  const wasGrounded = options?.wasGrounded ?? true;
  const allowDownSpike = Boolean(options?.allowDownwardSpike) && !wasGrounded;

  if (!(allowDownSpike && vy < -0.5)) {
    if (wasGrounded) {
      if (horizSpeed >= minLiftHoriz) {
        // Grounded knockback gives a crisp unstick hop without moon-gravity launching
        const calibratedUp = Math.min(
          preset.maxUpward,
          Math.max(1.35, 0.95 + horizSpeed * preset.horizToUpRatio * 0.78),
        );
        const minPop = horizSpeed >= 2.2 ? calibratedUp : Math.max(1.05, horizSpeed * 0.45);
        vy = Math.max(vy, minPop);
      } else if (vy > 0.25) {
        vy = Math.max(vy, 1.35);
      }
    } else if (horizSpeed >= 2.2 && vy > -1.0 && vy < 0.8) {
      // Airborne follow-up hits should only give a subtle juggle bump, not re-launch skyward
      const airBump = Math.min(2.6, 0.65 + horizSpeed * 0.12);
      vy = Math.max(vy, airBump);
    }
  }

  vy = Math.max(-24, Math.min(24, vy));

  return {
    vx,
    vy,
    vz,
    horizSpeed,
    intensity: options?.intensity ?? resolvedIntensity,
    shouldLaunchAirborne: vy > 0.45 || horizSpeed >= minLiftHoriz,
  };
}
