import * as THREE from 'three';
import { CharacterArchetype, CharacterSkinId } from './characterConfig';
import { R16Rig } from './r16Character';

export interface CharacterMotionState {
  /** Forward(+)/Backward(-) speed normalized to [-1, 1] relative to character facing */
  localForward: number;
  /** Right(+)/Left(-) strafe speed normalized to [-1, 1] relative to character facing */
  localRight: number;
  /** Vertical velocity (m/s) */
  verticalVelocity: number;
  /** True when resting on baseplate/collider */
  grounded: boolean;
  /** True on the exact frame a jump begins */
  justJumped: boolean;
  /** Impact speed (> 0) on the exact frame the character touches down */
  landImpactSpeed: number;
  /** Optional smooth flight mode */
  flying?: boolean;
  /** Dedicated forward sprint mode */
  sprinting?: boolean;
  /** Quicksilver extreme speed stride boost */
  superSpeed?: boolean;
  /** Camera/turn angular rate (rad/s) for Cloak of Levitation billowing */
  turnVelocity?: number;
  /** Preview mode enables showcase pose */
  previewMode?: boolean;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrapAngle(a: number): number {
  let x = (a + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = wrapAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export type CastKind =
  | 'bolt-left'
  | 'bolt-right'
  | 'teleport'
  | 'implosion'
  | 'revive'
  | 'mental-focus'
  | 'diamond-cast'
  | 'crown-transform'
  | 'sword-summon-open'
  | 'sword-throw-right'
  | 'sword-throw-left'
  | 'sword-slash-right'
  | 'sword-slash-left'
  | 'sword-slash-dual'
  | 'sword-throw'
  | 'green-charge-slam'
  | 'hero-landing'
  | 'npc-pistol-shoot'
  | 'npc-punch-left'
  | 'npc-punch-right'
  | 'magneto-throw-right'
  | 'magneto-throw-left'
  | 'meteor-raise'
  | 'qs-time-slam'
  | 'qs-finisher-punch'
  | 'strange-disc-cast'
  | 'strange-shield-cast'
  | 'strange-clones-cast'
  | 'ancient-one-extract'
  | 'vision-bolt'
  | 'vision-bolt-small'
  | 'agatha-bolt-right'
  | 'agatha-bolt-left'
  | 'strange-clones-precast'
  | 'purgatory-grasp-cast'
  | 'supreme-beam-bolt'
  | 'zombie-stone-explosion'
  | 'invisible-disc-throw'
  | 'vampire-stomp-dive'
  | 'cap-shield-throw'
  | 'cap-shield-catch'
  | 'cap-combo-1'
  | 'cap-combo-2'
  | 'cap-combo-3'
  | 'mjolnir-combo-1'
  | 'mjolnir-combo-2'
  | 'mjolnir-combo-3'
  | 'thor-mjolnir-throw'
  | 'thor-mjolnir-catch'
  | 'silver-sonic-blast'
  | 'silver-cosmic-blast'
  | 'storm-lightning-cast'
  | 'storm-ice-create'
  | 'storm-ice-launch'
  | 'mystique-gun-shoot'
  | 'mystique-morph'
  | 'mystique-chain-leap'
  | 'mystique-chain-kick'
  | 'widow-grapple-cast'
  | 'widow-taser-fire'
  | 'widow-punch-1'
  | 'widow-punch-2'
  | 'widow-punch-3'
  | 'agatha-telekinesis-slam';

interface JointPose {
  pPosX: number;
  pPosY: number;
  pRotX: number;
  pRotY: number;
  pRotZ: number;
  waistY: number;
  chestX: number;
  chestY: number;
  chestZ: number;
  headX: number;
  headY: number;
  headZ: number;
  uLegLX: number;
  uLegLY: number;
  uLegLZ: number;
  lLegLX: number;
  lLegLZ: number;
  footLX: number;
  uLegRX: number;
  uLegRY: number;
  uLegRZ: number;
  lLegRX: number;
  lLegRZ: number;
  footRX: number;
  uArmLX: number;
  uArmLY: number;
  uArmLZ: number;
  lArmLX: number;
  leftHandRotX: number;
  leftHandRotZ: number;
  uArmRX: number;
  uArmRY: number;
  uArmRZ: number;
  lArmRX: number;
  rightHandRotX: number;
  rightHandRotZ: number;
}

function createJointPose(): JointPose {
  return {
    pPosX: 0,
    pPosY: 0.88,
    pRotX: 0,
    pRotY: 0,
    pRotZ: 0,
    waistY: 0,
    chestX: 0,
    chestY: 0,
    chestZ: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    uLegLX: 0,
    uLegLY: 0,
    uLegLZ: 0,
    lLegLX: 0,
    lLegLZ: 0,
    footLX: 0,
    uLegRX: 0,
    uLegRY: 0,
    uLegRZ: 0,
    lLegRX: 0,
    lLegRZ: 0,
    footRX: 0,
    uArmLX: 0,
    uArmLY: 0,
    uArmLZ: 0,
    lArmLX: 0,
    leftHandRotX: 0,
    leftHandRotZ: 0,
    uArmRX: 0,
    uArmRY: 0,
    uArmRZ: 0,
    lArmRX: 0,
    rightHandRotX: 0,
    rightHandRotZ: 0,
  };
}

function copyJointPose(dst: JointPose, src: JointPose): void {
  dst.pPosX = src.pPosX;
  dst.pPosY = src.pPosY;
  dst.pRotX = src.pRotX;
  dst.pRotY = src.pRotY;
  dst.pRotZ = src.pRotZ;
  dst.waistY = src.waistY;
  dst.chestX = src.chestX;
  dst.chestY = src.chestY;
  dst.chestZ = src.chestZ;
  dst.headX = src.headX;
  dst.headY = src.headY;
  dst.headZ = src.headZ;
  dst.uLegLX = src.uLegLX;
  dst.uLegLY = src.uLegLY;
  dst.uLegLZ = src.uLegLZ;
  dst.lLegLX = src.lLegLX;
  dst.lLegLZ = src.lLegLZ;
  dst.footLX = src.footLX;
  dst.uLegRX = src.uLegRX;
  dst.uLegRY = src.uLegRY;
  dst.uLegRZ = src.uLegRZ;
  dst.lLegRX = src.lLegRX;
  dst.lLegRZ = src.lLegRZ;
  dst.footRX = src.footRX;
  dst.uArmLX = src.uArmLX;
  dst.uArmLY = src.uArmLY;
  dst.uArmLZ = src.uArmLZ;
  dst.lArmLX = src.lArmLX;
  dst.leftHandRotX = src.leftHandRotX;
  dst.leftHandRotZ = src.leftHandRotZ;
  dst.uArmRX = src.uArmRX;
  dst.uArmRY = src.uArmRY;
  dst.uArmRZ = src.uArmRZ;
  dst.lArmRX = src.lArmRX;
  dst.rightHandRotX = src.rightHandRotX;
  dst.rightHandRotZ = src.rightHandRotZ;
}

function lerpJointPose(dst: JointPose, a: JointPose, b: JointPose, t: number): void {
  dst.pPosX = THREE.MathUtils.lerp(a.pPosX, b.pPosX, t);
  dst.pPosY = THREE.MathUtils.lerp(a.pPosY, b.pPosY, t);
  dst.pRotX = THREE.MathUtils.lerp(a.pRotX, b.pRotX, t);
  dst.pRotY = THREE.MathUtils.lerp(a.pRotY, b.pRotY, t);
  dst.pRotZ = THREE.MathUtils.lerp(a.pRotZ, b.pRotZ, t);
  dst.waistY = THREE.MathUtils.lerp(a.waistY, b.waistY, t);
  dst.chestX = THREE.MathUtils.lerp(a.chestX, b.chestX, t);
  dst.chestY = THREE.MathUtils.lerp(a.chestY, b.chestY, t);
  dst.chestZ = THREE.MathUtils.lerp(a.chestZ, b.chestZ, t);
  dst.headX = THREE.MathUtils.lerp(a.headX, b.headX, t);
  dst.headY = THREE.MathUtils.lerp(a.headY, b.headY, t);
  dst.headZ = THREE.MathUtils.lerp(a.headZ, b.headZ, t);
  dst.uLegLX = THREE.MathUtils.lerp(a.uLegLX, b.uLegLX, t);
  dst.uLegLY = THREE.MathUtils.lerp(a.uLegLY, b.uLegLY, t);
  dst.uLegLZ = THREE.MathUtils.lerp(a.uLegLZ, b.uLegLZ, t);
  dst.lLegLX = THREE.MathUtils.lerp(a.lLegLX, b.lLegLX, t);
  dst.lLegLZ = THREE.MathUtils.lerp(a.lLegLZ, b.lLegLZ, t);
  dst.footLX = THREE.MathUtils.lerp(a.footLX, b.footLX, t);
  dst.uLegRX = THREE.MathUtils.lerp(a.uLegRX, b.uLegRX, t);
  dst.uLegRY = THREE.MathUtils.lerp(a.uLegRY, b.uLegRY, t);
  dst.uLegRZ = THREE.MathUtils.lerp(a.uLegRZ, b.uLegRZ, t);
  dst.lLegRX = THREE.MathUtils.lerp(a.lLegRX, b.lLegRX, t);
  dst.lLegRZ = THREE.MathUtils.lerp(a.lLegRZ, b.lLegRZ, t);
  dst.footRX = THREE.MathUtils.lerp(a.footRX, b.footRX, t);
  dst.uArmLX = THREE.MathUtils.lerp(a.uArmLX, b.uArmLX, t);
  dst.uArmLY = THREE.MathUtils.lerp(a.uArmLY, b.uArmLY, t);
  dst.uArmLZ = THREE.MathUtils.lerp(a.uArmLZ, b.uArmLZ, t);
  dst.lArmLX = THREE.MathUtils.lerp(a.lArmLX, b.lArmLX, t);
  dst.leftHandRotX = THREE.MathUtils.lerp(a.leftHandRotX, b.leftHandRotX, t);
  dst.leftHandRotZ = THREE.MathUtils.lerp(a.leftHandRotZ, b.leftHandRotZ, t);
  dst.uArmRX = THREE.MathUtils.lerp(a.uArmRX, b.uArmRX, t);
  dst.uArmRY = THREE.MathUtils.lerp(a.uArmRY, b.uArmRY, t);
  dst.uArmRZ = THREE.MathUtils.lerp(a.uArmRZ, b.uArmRZ, t);
  dst.lArmRX = THREE.MathUtils.lerp(a.lArmRX, b.lArmRX, t);
  dst.rightHandRotX = THREE.MathUtils.lerp(a.rightHandRotX, b.rightHandRotX, t);
  dst.rightHandRotZ = THREE.MathUtils.lerp(a.rightHandRotZ, b.rightHandRotZ, t);
}

export class CharacterAnimator {
  private rig: R16Rig;
  private archetype: CharacterArchetype;
  private skinId?: CharacterSkinId;

  private idleTime = 0;
  private stridePhase = 0;

  private smoothFwd = 0;
  private smoothRight = 0;
  private smoothSpeed = 0;
  private sprintBlend = 0;
  private airBlend = 0;
  private flyBlend = 0;
  private riseFallBlend = 0;

  private squashValue = 0;
  private squashVel = 0;
  private landKneeFlex = 0;
  private landKneeVel = 0;

  // Ability casting pose overlay with smooth cast-to-cast crossfade
  private castKind: CastKind | null = null;
  private castElapsed = 0;
  private castDuration = 0;
  private outgoingCastKind: CastKind | null = null;
  private outgoingCastElapsed = 0;
  private outgoingCastDuration = 0;
  private castBlendElapsed = 0;
  private castBlendDuration = 0.12;

  // Sustained combat / ability poses
  private spinElapsed = 0;
  private spinDuration = 0;
  private painChannelBlend = 0;
  private painChannelActive = false;
  private telepathicWaveBlend = 0;
  private telepathicWaveActive = false;
  private swordHeldBlend = 0;
  private swordHeldActive = false;
  private phoenixManifestBlend = 0;
  private phoenixManifestActive = false;
  private spinningLeapActive = false;
  private spinningLeapTime = 0;
  private headacheActive = false;
  private headacheBlend = 0;
  private metalTornadoActive = false;
  private metalTornadoBlend = 0;
  private rapidPunchActive = false;
  private rapidPunchBlend = 0;
  private rapidPunchTime = 0;
  private headGripActive = false;
  private headGripBlend = 0;
  private mindLaserActive = false;
  private mindLaserBlend = 0;
  private visionBoltChargeActive = false;
  private visionBoltChargeBlend = 0;
  private astralLimpActive = false;
  private astralLimpBlend = 0;
  private agathaAbsorbActive = false;
  private agathaAbsorbBlend = 0;
  private agathaShieldActive = false;
  private agathaShieldBlend = 0;
  private agathaTelekinesisActive = false;
  private agathaTelekinesisBlend = 0;
  private agathaDrainVictimActive = false;
  private agathaDrainVictimBlend = 0;
  private npcPistolAimActive = false;
  private npcPistolAimBlend = 0;
  private supremeDrainActive = false;
  private supremeDrainBlend = 0;
  private zombieBeamActive = false;
  private zombieBeamBlend = 0;
  private forcefieldShieldActive = false;
  private forcefieldShieldBlend = 0;
  private vampireAbsorbActive = false;
  private vampireAbsorbBlend = 0;
  private vampireVictimActive = false;
  private vampireVictimBlend = 0;
  private capShieldDefenseActive = false;
  private capShieldDefenseBlend = 0;
  private capShieldChargeActive = false;
  private capShieldChargeBlend = 0;
  private thorMjolnirSummonActive = false;
  private thorMjolnirSummonBlend = 0;
  private thorSlamPhase: 'idle' | 'ascend' | 'dive' = 'idle';
  private thorSlamAscendBlend = 0;
  private thorSlamDiveBlend = 0;
  private thorStormBeamPhase: 'idle' | 'channel' | 'beam' = 'idle';
  private thorStormChannelBlend = 0;
  private thorStormBeamBlend = 0;
  private silverAbsorbActive = false;
  private silverAbsorbBlend = 0;
  private silverAbsorbPulseTimer = 0;
  private silverCosmicChargeActive = false;
  private silverCosmicChargeBlend = 0;
  private silverDualBeamActive = false;
  private silverDualBeamBlend = 0;
  private surferBoardProgress = 0;
  private stormLightningRiseActive = false;
  private stormLightningRiseBlend = 0;
  private stormTornadoActive = false;
  private stormTornadoBlend = 0;
  private stormWindBlastActive = false;
  private stormWindBlastBlend = 0;
  private ritualPhase: 'none' | 'kneel-summon' | 'ignite-gesture' | 'meditate' = 'none';
  private ritualBlend = 0;
  private ritualElapsed = 0;
  private mystiqueSpinActive = false;
  private mystiqueSpinBlend = 0;
  private mystiqueSpinTime = 0;
  private mystiqueChainLatchActive = false;
  private mystiqueChainLatchBlend = 0;
  private widowGrappleZipActive = false;
  private widowGrappleZipBlend = 0;
  private widowGasFlipActive = false;
  private widowGasFlipBlend = 0;
  private widowGasFlipTime = 0;
  private widowTaserAimActive = false;
  private widowTaserAimBlend = 0;
  private widowDualPistolsActive = false;
  private widowDualPistolsBlend = 0;
  private widowDualRecoilSide: 'left' | 'right' = 'right';
  private widowDualRecoilTimer = 0;
  private cloakSurge = 0;

  // NPC directional hit reaction overlay
  private hitTimer = 0;
  private hitDuration = 0.34;
  private hitLocalFwd = 0;
  private hitLocalRight = 0;

  // Facial blink & closed-eye state
  private blinkTimer = 1.2 + Math.random() * 3.0;
  private blinkClosingTimer = 0;
  private externalEyesClosed = false;
  private lastAppliedEyesClosed = false;

  // Final articulated joint smoothing & reusable scratch poses (zero per-frame GC)
  private smoothPoseInitialized = false;
  private smoothPose: JointPose = createJointPose();
  private basePoseScratch: JointPose = createJointPose();
  private outPoseScratch: JointPose = createJointPose();
  private inPoseScratch: JointPose = createJointPose();
  private smoothSpinX = 0;
  private smoothSpinY = 0;
  private capeSmoothed = false;
  private smoothCapeX = -0.15;
  private smoothCapeY = 0;
  private smoothCapeZ = 0;
  private smoothCapeLowerX = -0.07;
  private smoothCapeLowerZ = 0;
  private smoothHairX = -0.08;
  private smoothHairZ = 0;
  private smoothSashX = 0.08;
  private smoothSashZ = -0.12;

  constructor(
    rig: R16Rig,
    archetype: CharacterArchetype = 'standard',
    skinId?: CharacterSkinId,
  ) {
    this.rig = rig;
    this.archetype = archetype;
    this.skinId = skinId;
  }

  public reset(
    rig?: R16Rig,
    archetype?: CharacterArchetype,
    skinId?: CharacterSkinId,
  ): void {
    if (rig) {
      this.rig = rig;
      this.skinId = skinId;
    } else if (skinId !== undefined) {
      this.skinId = skinId;
    }
    if (archetype !== undefined) this.archetype = archetype;

    this.idleTime = 0;
    this.stridePhase = 0;
    this.smoothFwd = 0;
    this.smoothRight = 0;
    this.smoothSpeed = 0;
    this.sprintBlend = 0;
    this.airBlend = 0;
    this.flyBlend = 0;
    this.riseFallBlend = 0;
    this.squashValue = 0;
    this.squashVel = 0;
    this.landKneeFlex = 0;
    this.landKneeVel = 0;

    this.castKind = null;
    this.castElapsed = 0;
    this.castDuration = 0;
    this.outgoingCastKind = null;
    this.outgoingCastElapsed = 0;
    this.outgoingCastDuration = 0;
    this.castBlendElapsed = 0;
    this.castBlendDuration = 0.12;
    this.spinElapsed = 0;
    this.spinDuration = 0;
    this.painChannelBlend = 0;
    this.painChannelActive = false;
    this.telepathicWaveBlend = 0;
    this.telepathicWaveActive = false;
    this.swordHeldBlend = 0;
    this.swordHeldActive = false;
    this.phoenixManifestBlend = 0;
    this.phoenixManifestActive = false;
    this.spinningLeapActive = false;
    this.spinningLeapTime = 0;
    this.headacheActive = false;
    this.headacheBlend = 0;
    this.metalTornadoActive = false;
    this.metalTornadoBlend = 0;
    this.rapidPunchActive = false;
    this.rapidPunchBlend = 0;
    this.rapidPunchTime = 0;
    this.headGripActive = false;
    this.headGripBlend = 0;
    this.mindLaserActive = false;
    this.mindLaserBlend = 0;
    this.visionBoltChargeActive = false;
    this.visionBoltChargeBlend = 0;
    this.astralLimpActive = false;
    this.astralLimpBlend = 0;
    this.agathaAbsorbActive = false;
    this.agathaAbsorbBlend = 0;
    this.agathaShieldActive = false;
    this.agathaShieldBlend = 0;
    this.agathaTelekinesisActive = false;
    this.agathaTelekinesisBlend = 0;
    this.agathaDrainVictimActive = false;
    this.agathaDrainVictimBlend = 0;
    this.npcPistolAimActive = false;
    this.npcPistolAimBlend = 0;
    this.supremeDrainActive = false;
    this.supremeDrainBlend = 0;
    this.zombieBeamActive = false;
    this.zombieBeamBlend = 0;
    this.forcefieldShieldActive = false;
    this.forcefieldShieldBlend = 0;
    this.vampireAbsorbActive = false;
    this.vampireAbsorbBlend = 0;
    this.vampireVictimActive = false;
    this.vampireVictimBlend = 0;
    this.capShieldDefenseActive = false;
    this.capShieldDefenseBlend = 0;
    this.capShieldChargeActive = false;
    this.capShieldChargeBlend = 0;
    this.thorMjolnirSummonActive = false;
    this.thorMjolnirSummonBlend = 0;
    this.thorSlamPhase = 'idle';
    this.thorSlamAscendBlend = 0;
    this.thorSlamDiveBlend = 0;
    this.thorStormBeamPhase = 'idle';
    this.thorStormChannelBlend = 0;
    this.thorStormBeamBlend = 0;
    this.silverAbsorbActive = false;
    this.silverAbsorbBlend = 0;
    this.silverAbsorbPulseTimer = 0;
    this.silverCosmicChargeActive = false;
    this.silverCosmicChargeBlend = 0;
    this.silverDualBeamActive = false;
    this.silverDualBeamBlend = 0;
    this.surferBoardProgress = 0;
    this.stormLightningRiseActive = false;
    this.stormLightningRiseBlend = 0;
    this.stormTornadoActive = false;
    this.stormTornadoBlend = 0;
    this.stormWindBlastActive = false;
    this.stormWindBlastBlend = 0;
    this.ritualPhase = 'none';
    this.ritualBlend = 0;
    this.ritualElapsed = 0;
    this.mystiqueSpinActive = false;
    this.mystiqueSpinBlend = 0;
    this.mystiqueSpinTime = 0;
    this.mystiqueChainLatchActive = false;
    this.mystiqueChainLatchBlend = 0;
    this.widowGrappleZipActive = false;
    this.widowGrappleZipBlend = 0;
    this.widowGasFlipActive = false;
    this.widowGasFlipBlend = 0;
    this.widowGasFlipTime = 0;
    this.widowTaserAimActive = false;
    this.widowTaserAimBlend = 0;
    this.widowDualPistolsActive = false;
    this.widowDualPistolsBlend = 0;
    this.widowDualRecoilTimer = 0;
    this.cloakSurge = 0;
    this.hitTimer = 0;
    this.hitLocalFwd = 0;
    this.hitLocalRight = 0;
    this.blinkTimer = 1.2 + Math.random() * 3.0;
    this.blinkClosingTimer = 0;
    this.externalEyesClosed = false;
    this.lastAppliedEyesClosed = false;
    this.smoothPoseInitialized = false;
    this.smoothSpinX = 0;
    this.smoothSpinY = 0;
    this.capeSmoothed = false;
    this.rig.setEyesClosed(false);
    this.rig.setSurferBoardProgress(0, 0, 0);
  }

  public triggerCast(kind: CastKind, durationSec = 0.34): void {
    if (this.castKind && this.castElapsed < this.castDuration) {
      this.outgoingCastKind = this.castKind;
      this.outgoingCastElapsed = this.castElapsed;
      this.outgoingCastDuration = this.castDuration;
      this.castBlendElapsed = 0;
      this.castBlendDuration = Math.min(0.14, Math.max(0.06, durationSec * 0.42));
    } else {
      this.outgoingCastKind = null;
      this.castBlendElapsed = 0;
    }
    this.castKind = kind;
    this.castElapsed = 0;
    this.castDuration = durationSec;
  }

  public triggerAerialSpin(durationSec = 0.44): void {
    this.spinElapsed = 0;
    this.spinDuration = durationSec;
  }

  public setPainChanneling(active: boolean): void {
    this.painChannelActive = active;
  }

  public setTelepathicWave(active: boolean): void {
    this.telepathicWaveActive = active;
  }

  public setSwordHeld(active: boolean): void {
    this.swordHeldActive = active;
  }

  public setPhoenixManifest(active: boolean): void {
    this.phoenixManifestActive = active;
  }

  public setSpinningLeap(active: boolean): void {
    if (active && !this.spinningLeapActive) {
      this.spinningLeapTime = 0;
    }
    this.spinningLeapActive = active;
  }

  public setHeadache(active: boolean): void {
    this.headacheActive = active;
  }

  public setMetalTornado(active: boolean): void {
    this.metalTornadoActive = active;
  }

  public setRapidPunch(active: boolean): void {
    if (active && !this.rapidPunchActive) {
      this.rapidPunchTime = 0;
    }
    this.rapidPunchActive = active;
  }

  public setHeadGrip(active: boolean): void {
    this.headGripActive = active;
  }

  public setMindLaser(active: boolean): void {
    this.mindLaserActive = active;
  }

  public setVisionBoltCharge(active: boolean): void {
    this.visionBoltChargeActive = active;
  }

  public setAstralLimp(active: boolean): void {
    this.astralLimpActive = active;
  }

  public setAgathaAbsorb(active: boolean): void {
    this.agathaAbsorbActive = active;
  }

  public setAgathaShield(active: boolean): void {
    this.agathaShieldActive = active;
  }

  public setAgathaTelekinesis(active: boolean): void {
    this.agathaTelekinesisActive = active;
  }

  public isCastingAbility(): boolean {
    return Boolean(
      this.castKind ||
      this.spinDuration > 0 ||
      this.painChannelActive ||
      this.telepathicWaveActive ||
      this.phoenixManifestActive ||
      this.spinningLeapActive ||
      this.metalTornadoActive ||
      this.rapidPunchActive ||
      this.headGripActive ||
      this.mindLaserActive ||
      this.visionBoltChargeActive ||
      this.agathaAbsorbActive ||
      this.agathaShieldActive ||
      this.agathaTelekinesisActive ||
      this.supremeDrainActive ||
      this.zombieBeamActive ||
      this.vampireAbsorbActive ||
      this.capShieldChargeActive ||
      this.thorSlamPhase !== 'idle' ||
      this.thorStormBeamPhase !== 'idle' ||
      this.thorMjolnirSummonActive ||
      this.mystiqueSpinActive ||
      this.mystiqueChainLatchActive ||
      this.widowGrappleZipActive ||
      this.widowGasFlipActive ||
      this.widowTaserAimActive,
    );
  }

  public setAgathaDrainVictim(active: boolean): void {
    this.agathaDrainVictimActive = active;
  }

  public setSupremeDrain(active: boolean): void {
    this.supremeDrainActive = active;
  }

  public setZombieBeam(active: boolean): void {
    this.zombieBeamActive = active;
  }

  public setForcefieldShield(active: boolean): void {
    this.forcefieldShieldActive = active;
  }

  public setVampireAbsorb(active: boolean): void {
    this.vampireAbsorbActive = active;
  }

  public setVampireVictim(active: boolean): void {
    this.vampireVictimActive = active;
  }

  public setCapShieldDefense(active: boolean): void {
    this.capShieldDefenseActive = active;
  }

  public setCapShieldCharge(active: boolean): void {
    this.capShieldChargeActive = active;
  }

  public setThorMjolnirSummon(active: boolean): void {
    this.thorMjolnirSummonActive = active;
  }

  public setThorSlamPhase(phase: 'idle' | 'ascend' | 'dive'): void {
    this.thorSlamPhase = phase;
  }

  public setThorStormBeamPhase(phase: 'idle' | 'channel' | 'beam'): void {
    this.thorStormBeamPhase = phase;
  }

  public setNpcPistolAim(active: boolean): void {
    this.npcPistolAimActive = active;
  }

  public setSilverAbsorb(active: boolean): void {
    this.silverAbsorbActive = active;
  }

  public triggerSilverAbsorbPulse(durationSec = 0.42): void {
    this.silverAbsorbPulseTimer = Math.max(this.silverAbsorbPulseTimer, durationSec);
  }

  public setSilverCosmicCharge(active: boolean): void {
    this.silverCosmicChargeActive = active;
  }

  public setSilverDualBeam(active: boolean): void {
    this.silverDualBeamActive = active;
  }

  public setStormLightningRise(active: boolean): void {
    this.stormLightningRiseActive = active;
  }

  public setStormTornado(active: boolean): void {
    this.stormTornadoActive = active;
  }

  public setStormWindBlast(active: boolean): void {
    this.stormWindBlastActive = active;
  }

  public setRitualPhase(
    phase: 'none' | 'kneel-summon' | 'ignite-gesture' | 'meditate',
  ): void {
    if (this.ritualPhase !== phase) {
      this.ritualPhase = phase;
      this.ritualElapsed = 0;
    }
  }

  public setMystiqueSpinBarrage(active: boolean): void {
    if (active && !this.mystiqueSpinActive) {
      this.mystiqueSpinTime = 0;
    }
    this.mystiqueSpinActive = active;
  }

  public setMystiqueChainLatch(active: boolean): void {
    this.mystiqueChainLatchActive = active;
  }

  public setWidowGrappleZip(active: boolean): void {
    this.widowGrappleZipActive = active;
  }

  public setWidowGasFlip(active: boolean): void {
    if (active && !this.widowGasFlipActive) {
      this.widowGasFlipTime = 0;
    }
    this.widowGasFlipActive = active;
  }

  public setWidowTaserAim(active: boolean): void {
    this.widowTaserAimActive = active;
  }

  public setWidowDualPistols(active: boolean): void {
    this.widowDualPistolsActive = active;
  }

  public triggerWidowDualRecoil(side: 'left' | 'right'): void {
    this.widowDualRecoilSide = side;
    this.widowDualRecoilTimer = 0.16;
  }

  public setEyesClosedExternal(closed: boolean): void {
    this.externalEyesClosed = closed;
  }

  public triggerCloakSurge(amount = 0.45): void {
    this.cloakSurge = Math.min(1, this.cloakSurge + amount);
  }

  public triggerHitReaction(localFwdImpulse: number, localRightImpulse: number): void {
    this.hitTimer = this.hitDuration;
    this.hitLocalFwd = THREE.MathUtils.clamp(localFwdImpulse, -1, 1);
    this.hitLocalRight = THREE.MathUtils.clamp(localRightImpulse, -1, 1);
  }

  public update(dt: number, state: CharacterMotionState): void {
    const safeDt = Math.min(dt, 0.05);
    this.idleTime += safeDt;

    // Natural randomized eye blinking + Scarlet Witch Ritual meditation closed eyes
    if (this.blinkClosingTimer > 0) {
      this.blinkClosingTimer = Math.max(0, this.blinkClosingTimer - safeDt);
    } else {
      this.blinkTimer -= safeDt;
      if (this.blinkTimer <= 0) {
        this.blinkClosingTimer = 0.125;
        this.blinkTimer =
          Math.random() < 0.14
            ? 0.22
            : 2.1 + Math.random() * 3.2;
      }
    }
    const shouldCloseEyes =
      this.externalEyesClosed ||
      (this.archetype === 'scarlet-witch' && this.ritualPhase !== 'none') ||
      this.blinkClosingTimer > 0;
    if (shouldCloseEyes !== this.lastAppliedEyesClosed) {
      this.lastAppliedEyesClosed = shouldCloseEyes;
      this.rig.setEyesClosed(shouldCloseEyes);
    }

    if (this.outgoingCastKind) {
      this.outgoingCastElapsed += safeDt;
      this.castBlendElapsed += safeDt;
      if (
        this.castBlendElapsed >= this.castBlendDuration ||
        this.outgoingCastElapsed >= this.outgoingCastDuration
      ) {
        this.outgoingCastKind = null;
      }
    }

    if (this.castKind) {
      this.castElapsed += safeDt;
      if (this.castElapsed >= this.castDuration) {
        this.castKind = null;
        this.outgoingCastKind = null;
      }
    }

    if (this.spinDuration > 0) {
      this.spinElapsed += safeDt;
      if (this.spinElapsed >= this.spinDuration) {
        this.spinDuration = 0;
        this.spinElapsed = 0;
      }
    }

    if (this.spinningLeapActive) {
      this.spinningLeapTime += safeDt;
    }

    this.painChannelBlend = THREE.MathUtils.damp(
      this.painChannelBlend,
      this.painChannelActive ? 1 : 0,
      11,
      safeDt,
    );
    this.telepathicWaveBlend = THREE.MathUtils.damp(
      this.telepathicWaveBlend,
      this.telepathicWaveActive ? 1 : 0,
      12,
      safeDt,
    );
    this.swordHeldBlend = THREE.MathUtils.damp(
      this.swordHeldBlend,
      this.swordHeldActive ? 1 : 0,
      10,
      safeDt,
    );
    this.phoenixManifestBlend = THREE.MathUtils.damp(
      this.phoenixManifestBlend,
      this.phoenixManifestActive ? 1 : 0,
      9,
      safeDt,
    );
    this.headacheBlend = THREE.MathUtils.damp(
      this.headacheBlend,
      this.headacheActive ? 1 : 0,
      10,
      safeDt,
    );
    this.metalTornadoBlend = THREE.MathUtils.damp(
      this.metalTornadoBlend,
      this.metalTornadoActive ? 1 : 0,
      10,
      safeDt,
    );
    if (this.rapidPunchActive) {
      this.rapidPunchTime += safeDt;
    }
    this.rapidPunchBlend = THREE.MathUtils.damp(
      this.rapidPunchBlend,
      this.rapidPunchActive ? 1 : 0,
      18,
      safeDt,
    );
    this.headGripBlend = THREE.MathUtils.damp(
      this.headGripBlend,
      this.headGripActive ? 1 : 0,
      14,
      safeDt,
    );
    this.mindLaserBlend = THREE.MathUtils.damp(
      this.mindLaserBlend,
      this.mindLaserActive ? 1 : 0,
      14,
      safeDt,
    );
    this.visionBoltChargeBlend = THREE.MathUtils.damp(
      this.visionBoltChargeBlend,
      this.visionBoltChargeActive ? 1 : 0,
      14,
      safeDt,
    );
    this.astralLimpBlend = THREE.MathUtils.damp(
      this.astralLimpBlend,
      this.astralLimpActive ? 1 : 0,
      12,
      safeDt,
    );
    this.agathaAbsorbBlend = THREE.MathUtils.damp(
      this.agathaAbsorbBlend,
      this.agathaAbsorbActive ? 1 : 0,
      12,
      safeDt,
    );
    this.agathaShieldBlend = THREE.MathUtils.damp(
      this.agathaShieldBlend,
      this.agathaShieldActive ? 1 : 0,
      14,
      safeDt,
    );
    this.agathaTelekinesisBlend = THREE.MathUtils.damp(
      this.agathaTelekinesisBlend,
      this.agathaTelekinesisActive ? 1 : 0,
      15,
      safeDt,
    );
    this.agathaDrainVictimBlend = THREE.MathUtils.damp(
      this.agathaDrainVictimBlend,
      this.agathaDrainVictimActive ? 1 : 0,
      12,
      safeDt,
    );
    this.supremeDrainBlend = THREE.MathUtils.damp(
      this.supremeDrainBlend,
      this.supremeDrainActive ? 1 : 0,
      16,
      safeDt,
    );
    this.zombieBeamBlend = THREE.MathUtils.damp(
      this.zombieBeamBlend,
      this.zombieBeamActive ? 1 : 0,
      14,
      safeDt,
    );
    this.forcefieldShieldBlend = THREE.MathUtils.damp(
      this.forcefieldShieldBlend,
      this.forcefieldShieldActive ? 1 : 0,
      13,
      safeDt,
    );
    this.vampireAbsorbBlend = THREE.MathUtils.damp(
      this.vampireAbsorbBlend,
      this.vampireAbsorbActive ? 1 : 0,
      12,
      safeDt,
    );
    this.vampireVictimBlend = THREE.MathUtils.damp(
      this.vampireVictimBlend,
      this.vampireVictimActive ? 1 : 0,
      12,
      safeDt,
    );
    this.npcPistolAimBlend = THREE.MathUtils.damp(
      this.npcPistolAimBlend,
      this.npcPistolAimActive ? 1 : 0,
      14,
      safeDt,
    );
    if (this.ritualPhase !== 'none') {
      this.ritualElapsed += safeDt;
    }
    this.ritualBlend = THREE.MathUtils.damp(
      this.ritualBlend,
      this.ritualPhase !== 'none' ? 1 : 0,
      this.ritualPhase === 'none' ? 11 : 8.5,
      safeDt,
    );
    this.capShieldDefenseBlend = THREE.MathUtils.damp(
      this.capShieldDefenseBlend,
      this.capShieldDefenseActive ? 1 : 0,
      14,
      safeDt,
    );
    this.capShieldChargeBlend = THREE.MathUtils.damp(
      this.capShieldChargeBlend,
      this.capShieldChargeActive ? 1 : 0,
      16,
      safeDt,
    );
    this.thorMjolnirSummonBlend = THREE.MathUtils.damp(
      this.thorMjolnirSummonBlend,
      this.thorMjolnirSummonActive ? 1 : 0,
      15,
      safeDt,
    );
    this.thorSlamAscendBlend = THREE.MathUtils.damp(
      this.thorSlamAscendBlend,
      this.thorSlamPhase === 'ascend' ? 1 : 0,
      16,
      safeDt,
    );
    this.thorSlamDiveBlend = THREE.MathUtils.damp(
      this.thorSlamDiveBlend,
      this.thorSlamPhase === 'dive' ? 1 : 0,
      18,
      safeDt,
    );
    this.thorStormChannelBlend = THREE.MathUtils.damp(
      this.thorStormChannelBlend,
      this.thorStormBeamPhase === 'channel' ? 1 : 0,
      14,
      safeDt,
    );
    this.thorStormBeamBlend = THREE.MathUtils.damp(
      this.thorStormBeamBlend,
      this.thorStormBeamPhase === 'beam' ? 1 : 0,
      18,
      safeDt,
    );
    if (this.silverAbsorbPulseTimer > 0) {
      this.silverAbsorbPulseTimer = Math.max(0, this.silverAbsorbPulseTimer - safeDt);
    }
    this.silverAbsorbBlend = THREE.MathUtils.damp(
      this.silverAbsorbBlend,
      this.silverAbsorbActive || this.silverAbsorbPulseTimer > 0 ? 1 : 0,
      14,
      safeDt,
    );
    this.silverCosmicChargeBlend = THREE.MathUtils.damp(
      this.silverCosmicChargeBlend,
      this.silverCosmicChargeActive ? 1 : 0,
      16,
      safeDt,
    );
    this.silverDualBeamBlend = THREE.MathUtils.damp(
      this.silverDualBeamBlend,
      this.silverDualBeamActive ? 1 : 0,
      15,
      safeDt,
    );
    this.stormLightningRiseBlend = THREE.MathUtils.damp(
      this.stormLightningRiseBlend,
      this.stormLightningRiseActive ? 1 : 0,
      14,
      safeDt,
    );
    this.stormTornadoBlend = THREE.MathUtils.damp(
      this.stormTornadoBlend,
      this.stormTornadoActive ? 1 : 0,
      12,
      safeDt,
    );
    this.stormWindBlastBlend = THREE.MathUtils.damp(
      this.stormWindBlastBlend,
      this.stormWindBlastActive ? 1 : 0,
      14,
      safeDt,
    );
    if (this.mystiqueSpinActive) {
      this.mystiqueSpinTime += safeDt;
    }
    this.mystiqueSpinBlend = THREE.MathUtils.damp(
      this.mystiqueSpinBlend,
      this.mystiqueSpinActive ? 1 : 0,
      16,
      safeDt,
    );
    this.mystiqueChainLatchBlend = THREE.MathUtils.damp(
      this.mystiqueChainLatchBlend,
      this.mystiqueChainLatchActive ? 1 : 0,
      18,
      safeDt,
    );
    this.widowGrappleZipBlend = THREE.MathUtils.damp(
      this.widowGrappleZipBlend,
      this.widowGrappleZipActive ? 1 : 0,
      18,
      safeDt,
    );
    if (this.widowGasFlipActive) {
      this.widowGasFlipTime += safeDt;
    }
    this.widowGasFlipBlend = THREE.MathUtils.damp(
      this.widowGasFlipBlend,
      this.widowGasFlipActive ? 1 : 0,
      16,
      safeDt,
    );
    this.widowTaserAimBlend = THREE.MathUtils.damp(
      this.widowTaserAimBlend,
      this.widowTaserAimActive ? 1 : 0,
      18,
      safeDt,
    );
    this.widowDualPistolsBlend = THREE.MathUtils.damp(
      this.widowDualPistolsBlend,
      this.widowDualPistolsActive ? 1 : 0,
      20,
      safeDt,
    );
    if (this.widowDualRecoilTimer > 0) {
      this.widowDualRecoilTimer = Math.max(0, this.widowDualRecoilTimer - safeDt);
    }
    this.cloakSurge = THREE.MathUtils.damp(this.cloakSurge, 0, 5.5, safeDt);

    if (this.hitTimer > 0) {
      this.hitTimer = Math.max(0, this.hitTimer - safeDt);
    }

    const isFlying = Boolean(state.flying);
    const isSuperSpeed = Boolean(state.superSpeed);

    // 1. Squash & stretch impulses (suppressed smoothly during flight)
    if (state.justJumped && !isFlying) {
      this.squashValue = 0.12;
      this.squashVel = 0.35;
      this.landKneeFlex = 0;
      this.landKneeVel = 0;
    }

    if (state.landImpactSpeed > 0.5 && !isFlying) {
      const amp = THREE.MathUtils.clamp(state.landImpactSpeed / 12, 0.28, 1.0);
      this.squashValue = -0.11 * amp;
      this.squashVel = -0.45 * amp;
      this.landKneeFlex = 0.72 * amp;
      this.landKneeVel = 1.6 * amp;
    }

    {
      const stiffness = 170;
      const damping = 16;
      const force = -stiffness * this.squashValue - damping * this.squashVel;
      this.squashVel += force * safeDt;
      this.squashValue += this.squashVel * safeDt;

      const kneeForce = -130 * this.landKneeFlex - 17 * this.landKneeVel;
      this.landKneeVel += kneeForce * safeDt;
      this.landKneeFlex = Math.max(0, this.landKneeFlex + this.landKneeVel * safeDt);
    }

    // 2. Smooth blends
    const speedCap = isSuperSpeed ? 3.25 : 1.42;
    const targetSpeed = Math.min(
      Math.hypot(state.localForward, state.localRight),
      speedCap,
    );

    this.smoothFwd = THREE.MathUtils.damp(this.smoothFwd, state.localForward, 14, safeDt);
    this.smoothRight = THREE.MathUtils.damp(this.smoothRight, state.localRight, 14, safeDt);
    this.smoothSpeed = THREE.MathUtils.damp(this.smoothSpeed, targetSpeed, 13, safeDt);
    const isSprinting =
      Boolean(state.sprinting) && state.grounded && !isFlying && this.smoothFwd > 0.25;
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, isSprinting ? 1 : 0, 12, safeDt);

    this.flyBlend = THREE.MathUtils.damp(
      this.flyBlend,
      isFlying ? 1 : 0,
      7.5,
      safeDt,
    );

    this.airBlend = THREE.MathUtils.damp(
      this.airBlend,
      state.grounded || isFlying ? 0 : 1,
      state.grounded ? 20 : 14,
      safeDt,
    );

    const targetRiseFall = THREE.MathUtils.clamp(state.verticalVelocity / 6.5, -1, 1);
    this.riseFallBlend = THREE.MathUtils.damp(
      this.riseFallBlend,
      targetRiseFall,
      11,
      safeDt,
    );

    // 3. Stride phase
    const moveActive = smoothstep(0.04, 0.16, this.smoothSpeed);
    const runBlend = smoothstep(0.38, 0.82, this.smoothSpeed);
    const sprintB = this.sprintBlend;
    const groundFactor = 1 - this.airBlend;

    if (this.smoothSpeed > 0.04 && state.grounded && !isFlying) {
      const speedMul = isSuperSpeed ? 2.85 : 1.0;
      const freq =
        THREE.MathUtils.lerp(5.8, 10.6, runBlend) *
        (0.65 + 0.35 * Math.min(this.smoothSpeed, 1.5)) *
        (1 + 0.16 * sprintB) *
        speedMul;
      this.stridePhase += safeDt * freq;
    } else if (state.grounded && !isFlying) {
      const nearestRest = Math.round(this.stridePhase / Math.PI) * Math.PI;
      this.stridePhase = THREE.MathUtils.damp(this.stridePhase, nearestRest, 10, safeDt);
    }

    const dirNorm = Math.max(Math.hypot(this.smoothFwd, this.smoothRight), 0.0001);
    const fwdRatio = this.smoothFwd / dirNorm;
    const rightRatio = this.smoothRight / dirNorm;
    const strafeWeight = Math.abs(rightRatio) * moveActive;
    const fwdAbsWeight = Math.abs(fwdRatio) * moveActive;
    const fwdSign = this.smoothFwd >= -0.05 ? 1 : -1;

    // 4. Grounded locomotion
    const pL = this.stridePhase;
    const pR = this.stridePhase + Math.PI;

    const strideAmp = THREE.MathUtils.lerp(0.52, 0.96 + 0.18 * sprintB, runBlend) * moveActive;
    const kneeAmp = THREE.MathUtils.lerp(0.62, 1.18 + 0.22 * sprintB, runBlend) * moveActive;
    const armAmp = THREE.MathUtils.lerp(0.45, 0.95 + 0.22 * sprintB, runBlend) * moveActive;

    const swingL = Math.sin(pL) * fwdSign;
    const swingR = Math.sin(pR) * fwdSign;

    const liftL = Math.max(0, Math.cos(pL * fwdSign));
    const liftR = Math.max(0, Math.cos(pR * fwdSign));
    const stanceCushionL = Math.max(0, -Math.cos(pL * fwdSign)) * 0.16;
    const stanceCushionR = Math.max(0, -Math.cos(pR * fwdSign)) * 0.16;

    const strafeStepL = Math.sin(pL) * rightRatio;
    const strafeStepR = Math.sin(pR) * rightRatio;
    const strafeLiftL = Math.max(0, Math.cos(pL)) * strafeWeight;
    const strafeLiftR = Math.max(0, Math.cos(pR)) * strafeWeight;

    // Scarlet Witch graceful feminine idle pose (poised hip, floating magic hands, gentle sway)
    const idleWeight = 1 - moveActive;
    const wWaveA = Math.sin(this.idleTime * 1.85);
    const wWaveB = Math.cos(this.idleTime * 1.4);
    const wBreath = Math.sin(this.idleTime * 2.1);

    let gUpperLegXL =
      swingL * strideAmp * (0.45 + 0.55 * Math.abs(fwdRatio)) +
      strafeLiftL * 0.24 -
      this.landKneeFlex * 0.52;
    let gUpperLegXR =
      swingR * strideAmp * (0.45 + 0.55 * Math.abs(fwdRatio)) +
      strafeLiftR * 0.24 -
      this.landKneeFlex * 0.52;

    let gUpperLegZL =
      -0.025 +
      Math.min(
        0.14,
        Math.max(-0.42, strafeStepL * 0.42 * strafeWeight - strafeWeight * 0.08),
      );
    let gUpperLegZR =
      0.025 +
      Math.max(
        -0.14,
        Math.min(0.42, strafeStepR * 0.42 * strafeWeight + strafeWeight * 0.08),
      );

    let gLowerLegXL = -(
      liftL * kneeAmp * (0.55 + 0.45 * Math.abs(fwdRatio)) +
      stanceCushionL * moveActive +
      strafeLiftL * 0.55 +
      this.landKneeFlex * 1.05
    );
    let gLowerLegXR = -(
      liftR * kneeAmp * (0.55 + 0.45 * Math.abs(fwdRatio)) +
      stanceCushionR * moveActive +
      strafeLiftR * 0.55 +
      this.landKneeFlex * 1.05
    );

    const gFootXL =
      (Math.sin(pL) * 0.28 * fwdSign * fwdAbsWeight +
        Math.max(0, -Math.sin(pL * fwdSign)) * 0.1 * fwdAbsWeight +
        strafeLiftL * 0.14 +
        this.landKneeFlex * 0.45) *
      groundFactor;
    const gFootXR =
      (Math.sin(pR) * 0.28 * fwdSign * fwdAbsWeight +
        Math.max(0, -Math.sin(pR * fwdSign)) * 0.1 * fwdAbsWeight +
        strafeLiftR * 0.14 +
        this.landKneeFlex * 0.45) *
      groundFactor;

    const strideBounce =
      (Math.abs(Math.sin(this.stridePhase)) - 0.5) *
      THREE.MathUtils.lerp(0.058, 0.112, runBlend) *
      moveActive;
    const idleBreath = wBreath * 0.015 * idleWeight;
    const idleShift = Math.sin(this.idleTime * 1.05) * 0.028 * idleWeight;

    const gPelvisY = 0.88 + strideBounce + idleBreath - this.landKneeFlex * 0.19;
    const gPelvisX = idleShift - Math.sin(this.stridePhase) * 0.032 * strafeWeight;
    let gPelvisYaw =
      -Math.sin(this.stridePhase) * 0.15 * moveActive * fwdSign -
      this.smoothRight * 0.22;
    let gPelvisRoll =
      Math.cos(this.stridePhase) * 0.052 * moveActive + this.smoothRight * 0.05;

    const speedExtraLean =
      (isSuperSpeed ? -0.28 : 0) * moveActive * fwdSign - 0.14 * sprintB * moveActive * fwdSign;
    const forwardLean =
      -this.smoothFwd * THREE.MathUtils.lerp(0.085, isSuperSpeed ? 0.3 : 0.21, runBlend) +
      speedExtraLean -
      this.landKneeFlex * 0.22;
    const sideLean = -this.smoothRight * (isSuperSpeed ? 0.16 : 0.115);

    let gWaistYaw = -gPelvisYaw * 0.56;
    let gChestYaw =
      -gPelvisYaw * 0.44 +
      Math.sin(this.stridePhase) * 0.085 * fwdAbsWeight * fwdSign;
    let gChestX =
      forwardLean +
      wBreath * 0.018 * idleWeight -
      Math.abs(Math.sin(this.stridePhase)) * 0.028 * runBlend * moveActive;
    let gChestZ =
      sideLean - Math.cos(this.stridePhase) * 0.028 * moveActive;

    let gHeadYaw = -this.smoothRight * 0.04;
    let gHeadX = -forwardLean * 0.45 + wBreath * 0.022 * idleWeight;
    let gHeadZ = -sideLean * 0.5 + idleShift * 0.4;

    let gUpperArmXL =
      swingR * armAmp * (0.65 + 0.35 * Math.abs(fwdRatio)) +
      Math.cos(pL) * 0.16 * strafeWeight +
      wWaveA * 0.018 * idleWeight;
    let gUpperArmXR =
      swingL * armAmp * (0.65 + 0.35 * Math.abs(fwdRatio)) +
      Math.cos(pR) * 0.16 * strafeWeight -
      wWaveA * 0.018 * idleWeight;

    let gUpperArmZL = -(
      0.085 +
      runBlend * 0.08 +
      sprintB * 0.04 +
      strafeWeight * 0.14 +
      wBreath * 0.018 * idleWeight
    );
    let gUpperArmZR =
      0.085 +
      runBlend * 0.08 +
      sprintB * 0.04 +
      strafeWeight * 0.14 +
      wBreath * 0.018 * idleWeight;

    const baseElbow =
      THREE.MathUtils.lerp(0.2, 0.74, runBlend * moveActive) +
      0.34 * sprintB * moveActive +
      wWaveB * 0.03 * idleWeight;
    const armFollowL = Math.cos(pR) * 0.14 * moveActive * fwdSign;
    const armFollowR = Math.cos(pL) * 0.14 * moveActive * fwdSign;
    let gLowerArmXL =
      baseElbow +
      Math.max(0, swingR) * (0.44 + 0.14 * sprintB) * moveActive +
      Math.max(0, armFollowL) +
      this.landKneeFlex * 0.35;
    let gLowerArmXR =
      baseElbow +
      Math.max(0, swingL) * (0.44 + 0.14 * sprintB) * moveActive +
      Math.max(0, armFollowR) +
      this.landKneeFlex * 0.35;

    let leftHandRotX = Math.sin(this.idleTime * 1.9) * 0.03 * idleWeight;
    let leftHandRotZ = 0;
    let rightHandRotX = Math.cos(this.idleTime * 1.9) * 0.03 * idleWeight;
    let rightHandRotZ = 0;

    const previewBoost = state.previewMode ? 1.15 : 0.9;
    const swayS = Math.sin(this.idleTime * 1.15) * 0.018 * idleWeight;
    if (this.archetype === 'scarlet-witch' && this.skinId === 'wanda-zombie') {
      // Wanda Zombie: eerie forward-hunched undead stance with loose drooping clawed hands
      const twitchA = Math.sin(this.idleTime * 8.5) * 0.028 * previewBoost * idleWeight;
      const twitchB = Math.cos(this.idleTime * 11.2) * 0.024 * previewBoost * idleWeight;
      gPelvisYaw += -0.1 * idleWeight;
      gChestX += -0.24 * idleWeight + twitchA * 0.5;
      gChestZ += (0.08 + twitchB) * idleWeight;
      gHeadX += 0.2 * idleWeight;
      gHeadZ += (-0.15 + Math.sin(this.idleTime * 3.8) * 0.05) * idleWeight;

      gUpperLegXL += 0.14 * idleWeight;
      gLowerLegXL += -0.24 * idleWeight;
      gUpperLegXR += -0.08 * idleWeight;
      gLowerLegXR += -0.16 * idleWeight;

      // Loose forward-hanging undead arms (never stiffly held in front of chest)
      gUpperArmXL += (0.34 + wWaveA * 0.07 + twitchA) * idleWeight;
      gUpperArmXR += (0.42 + wWaveB * 0.07 - twitchB) * idleWeight;
      gUpperArmZL += -0.14 * idleWeight;
      gUpperArmZR += 0.16 * idleWeight;
      gLowerArmXL += (0.28 + twitchB * 1.6) * idleWeight;
      gLowerArmXR += (0.34 - twitchA * 1.6) * idleWeight;

      leftHandRotX = (-0.36 + Math.sin(this.idleTime * 5.0) * 0.1) * idleWeight;
      rightHandRotX = (-0.4 + Math.cos(this.idleTime * 5.4) * 0.1) * idleWeight;
    } else if (this.archetype === 'scarlet-witch') {
      // Scarlet Witch: MCU / Marvel Rivals sorceress poise — relaxed arms at sides with subtle chaos-magic wrist curl
      gPelvisYaw += -0.15 * idleWeight;
      gPelvisRoll += (0.04 + swayS) * idleWeight;
      gWaistYaw += 0.08 * idleWeight;
      gChestYaw += 0.1 * idleWeight;
      gChestX += -0.02 * idleWeight;
      gChestZ += -0.028 * idleWeight;
      gHeadYaw += -0.05 * idleWeight;
      gHeadZ += 0.03 * idleWeight;

      gUpperLegXL += 0.11 * idleWeight;
      gLowerLegXL += -0.16 * idleWeight;
      gUpperLegXR += -0.07 * idleWeight;
      gLowerLegXR += -0.06 * idleWeight;
      gUpperLegZL += -0.035 * idleWeight;
      gUpperLegZR += 0.055 * idleWeight;

      gUpperArmXL += (0.02 + wWaveA * 0.045 * previewBoost) * idleWeight;
      gUpperArmXR += (0.08 + wWaveB * 0.05 * previewBoost) * idleWeight;
      gUpperArmZL += (-0.12 - wBreath * 0.03) * idleWeight;
      gUpperArmZR += (0.14 + wWaveA * 0.03) * idleWeight;
      gLowerArmXL += (0.14 + wWaveB * 0.06) * idleWeight;
      gLowerArmXR += (0.22 + wWaveA * 0.07) * idleWeight;

      leftHandRotX = (0.16 + Math.sin(this.idleTime * 2.5) * 0.1) * idleWeight;
      leftHandRotZ = (0.1 + Math.cos(this.idleTime * 2.0) * 0.08) * idleWeight;
      rightHandRotX = (0.2 + Math.cos(this.idleTime * 2.4) * 0.11) * idleWeight;
      rightHandRotZ = (-0.12 + Math.sin(this.idleTime * 2.1) * 0.08) * idleWeight;
    } else if (this.archetype === 'agatha-harkness') {
      // Agatha Harkness: theatrical ancient witch poise — right hand lightly on hip, left arm relaxed & expressive
      gPelvisYaw += -0.14 * idleWeight;
      gPelvisRoll += (0.04 + swayS) * idleWeight;
      gWaistYaw += 0.08 * idleWeight;
      gChestYaw += 0.09 * idleWeight;
      gChestX += -0.025 * idleWeight;
      gHeadYaw += -0.05 * idleWeight;
      gHeadZ += 0.04 * idleWeight;

      gUpperLegXL += 0.08 * idleWeight;
      gLowerLegXL += -0.12 * idleWeight;
      gUpperLegZL += -0.035 * idleWeight;
      gUpperLegZR += 0.045 * idleWeight;

      gUpperArmXL += (0.05 + wWaveA * 0.04 * previewBoost) * idleWeight;
      gUpperArmZL += (-0.12 - wBreath * 0.025) * idleWeight;
      gLowerArmXL += (0.22 + wWaveB * 0.05) * idleWeight;

      gUpperArmXR += (-0.12 + wBreath * 0.02) * idleWeight;
      gUpperArmZR += (0.28 + wBreath * 0.02) * idleWeight;
      gLowerArmXR += (0.64 + wWaveA * 0.04) * idleWeight;

      leftHandRotX = (-0.14 + Math.sin(this.idleTime * 2.1) * 0.1) * idleWeight;
      leftHandRotZ = (0.12 + Math.cos(this.idleTime * 1.9) * 0.07) * idleWeight;
      rightHandRotX = -0.18 * idleWeight;
      rightHandRotZ = -0.22 * idleWeight;
    } else if (this.archetype === 'phoenix-force') {
      // Phoenix Force: majestic upright cosmic queen stance with open, relaxed arms
      gPelvisYaw += 0.06 * idleWeight;
      gChestX += -0.05 * idleWeight;
      gHeadX += 0.04 * idleWeight;
      gUpperLegZL += -0.05 * idleWeight;
      gUpperLegZR += 0.05 * idleWeight;
      gUpperLegXL += 0.05 * idleWeight;
      gUpperLegXR += -0.04 * idleWeight;

      gUpperArmXL += (-0.04 + wWaveA * 0.04 * previewBoost) * idleWeight;
      gUpperArmXR += (-0.04 + wWaveB * 0.04 * previewBoost) * idleWeight;
      gUpperArmZL += (-0.14 - wBreath * 0.03) * idleWeight;
      gUpperArmZR += (0.14 + wBreath * 0.03) * idleWeight;
      gLowerArmXL += (0.12 + wWaveB * 0.04) * idleWeight;
      gLowerArmXR += (0.12 + wWaveA * 0.04) * idleWeight;

      leftHandRotX = (0.1 + Math.sin(this.idleTime * 2.2) * 0.07) * idleWeight;
      rightHandRotX = (0.1 + Math.cos(this.idleTime * 2.2) * 0.07) * idleWeight;
    } else if (this.archetype === 'emma-frost') {
      // Emma Frost: aristocratic White Queen poise — right hand resting on hip, left arm relaxed by side, chin lifted
      gPelvisYaw += -0.15 * idleWeight;
      gPelvisRoll += (0.05 + swayS) * idleWeight;
      gWaistYaw += 0.1 * idleWeight;
      gChestYaw += 0.09 * idleWeight;
      gChestX += -0.035 * idleWeight;
      gHeadYaw += -0.06 * idleWeight;
      gHeadX += 0.04 * idleWeight;
      gHeadZ += 0.03 * idleWeight;

      gUpperLegXL += 0.11 * idleWeight;
      gLowerLegXL += -0.15 * idleWeight;
      gUpperLegXR += -0.08 * idleWeight;
      gLowerLegXR += -0.06 * idleWeight;
      gUpperLegZL += -0.025 * idleWeight;
      gUpperLegZR += 0.05 * idleWeight;

      // Left arm poised gracefully down beside her
      gUpperArmXL += (-0.03 + wWaveA * 0.025) * idleWeight;
      gUpperArmZL += (-0.11 - wBreath * 0.02) * idleWeight;
      gLowerArmXL += 0.14 * idleWeight;

      // Right hand planted cleanly on her hip
      gUpperArmXR += (-0.15 + wBreath * 0.02) * idleWeight;
      gUpperArmZR += (0.34 + wBreath * 0.015) * idleWeight;
      gLowerArmXR += 0.76 * idleWeight;
      rightHandRotX = -0.2 * idleWeight;
      rightHandRotZ = -0.26 * idleWeight;
    } else if (this.archetype === 'hela') {
      // Hela: Thor: Ragnarok imperious goddess stance — crossed stance, shoulders back, arms low & sharp at sides
      gPelvisYaw += -0.2 * idleWeight;
      gPelvisRoll += 0.035 * idleWeight;
      gWaistYaw += 0.12 * idleWeight;
      gChestYaw += 0.16 * idleWeight;
      gChestX += -0.02 * idleWeight;
      gHeadYaw += -0.08 * idleWeight;

      gUpperLegXL += 0.15 * idleWeight;
      gUpperLegZL += 0.082 * idleWeight;
      gLowerLegXL += -0.18 * idleWeight;
      gUpperLegXR += -0.12 * idleWeight;
      gUpperLegZR += -0.048 * idleWeight;
      gLowerLegXR += -0.12 * idleWeight;

      gUpperArmXL += (-0.05 + wWaveA * 0.03) * idleWeight;
      gUpperArmZL += (-0.16 - wBreath * 0.025) * idleWeight;
      gLowerArmXL += (0.14 + wWaveB * 0.03) * idleWeight;

      gUpperArmXR += (-0.03 + wWaveB * 0.03) * idleWeight;
      gUpperArmZR += (0.16 + wBreath * 0.025) * idleWeight;
      gLowerArmXR += (0.16 + wWaveA * 0.03) * idleWeight;
    } else if (this.archetype === 'magneto') {
      if (this.skinId === 'polaris') {
        // Polaris: confident magnetic poise — right hand on hip, left arm lowered with subtle magnetic palm sway
        const hoverPulse = Math.sin(this.idleTime * 2.0) * 0.02 * previewBoost;
        gPelvisYaw += -0.14 * idleWeight;
        gPelvisRoll += (0.045 + swayS) * idleWeight;
        gWaistYaw += 0.08 * idleWeight;
        gChestYaw += 0.12 * idleWeight;
        gChestX += (-0.035 + hoverPulse * 0.35) * idleWeight;
        gHeadYaw += -0.04 * idleWeight;

        gUpperLegXL += 0.08 * idleWeight;
        gLowerLegXL += -0.14 * idleWeight;
        gUpperLegZL += -0.03 * idleWeight;
        gUpperLegXR += -0.06 * idleWeight;
        gUpperLegZR += 0.075 * idleWeight;

        // Right hand planted cleanly on hip
        gUpperArmXR += -0.14 * idleWeight;
        gUpperArmZR += (0.34 + wBreath * 0.02) * idleWeight;
        gLowerArmXR += 0.78 * idleWeight;
        rightHandRotX = -0.2 * idleWeight;
        rightHandRotZ = -0.28 * idleWeight;

        // Left arm relaxed low beside waist channeling subtle magnetism
        gUpperArmXL += (0.08 + wWaveA * 0.045 * previewBoost) * idleWeight;
        gUpperArmZL += (-0.16 - wBreath * 0.03) * idleWeight;
        gLowerArmXL += (0.24 + wWaveB * 0.05) * idleWeight;
        leftHandRotX = (0.18 + Math.sin(this.idleTime * 2.3) * 0.07) * idleWeight;
      } else {
        // Magneto: commanding sovereign poise — broad upright stance, arms lowered beside hips with open palms
        const hoverPulse = Math.sin(this.idleTime * 1.9) * 0.024 * previewBoost;
        gPelvisYaw += -0.09 * idleWeight;
        gChestX += (-0.045 + hoverPulse * 0.35) * idleWeight;
        gHeadX += 0.035 * idleWeight;
        gUpperLegZL += -0.06 * idleWeight;
        gUpperLegZR += 0.06 * idleWeight;
        gUpperArmXL += (0.04 + wWaveA * 0.04 * previewBoost) * idleWeight;
        gUpperArmXR += (0.04 + wWaveB * 0.04 * previewBoost) * idleWeight;
        gUpperArmZL += (-0.16 - wBreath * 0.03) * idleWeight;
        gUpperArmZR += (0.16 + wBreath * 0.03) * idleWeight;
        gLowerArmXL += (0.2 + wWaveB * 0.05) * idleWeight;
        gLowerArmXR += (0.2 + wWaveA * 0.05) * idleWeight;
        leftHandRotX = (0.18 + Math.sin(this.idleTime * 2.3) * 0.06) * idleWeight;
        rightHandRotX = (0.18 + Math.cos(this.idleTime * 2.3) * 0.06) * idleWeight;
      }
    } else if (this.archetype === 'quicksilver') {
      // Quicksilver: loose cocky sprinter bounce — weight forward, arms relaxed low ready to bolt
      const bounce = Math.abs(Math.sin(this.idleTime * 3.4)) * 0.024 * previewBoost;
      gPelvisYaw += -0.22 * idleWeight;
      gChestYaw += 0.18 * idleWeight;
      gChestX += -0.1 * idleWeight;
      gHeadX += 0.08 * idleWeight;
      gUpperLegXL += (0.2 + bounce) * idleWeight;
      gLowerLegXL += (-0.3 - bounce) * idleWeight;
      gUpperLegXR += -0.16 * idleWeight;
      gLowerLegXR += -0.14 * idleWeight;
      gUpperArmXL += (0.12 + bounce) * idleWeight;
      gUpperArmXR += (-0.06 - bounce) * idleWeight;
      gUpperArmZL += -0.1 * idleWeight;
      gUpperArmZR += 0.1 * idleWeight;
      gLowerArmXL += 0.32 * idleWeight;
      gLowerArmXR += 0.38 * idleWeight;
    } else if (this.archetype === 'doctor-strange') {
      // Doctor Strange: poised MCU Sorcerer Supreme — calm upright dignity, arms relaxed at waist level
      gPelvisYaw += -0.11 * idleWeight;
      gChestYaw += 0.09 * idleWeight;
      gChestX += -0.02 * idleWeight;
      gUpperLegZL += -0.04 * idleWeight;
      gUpperLegZR += 0.05 * idleWeight;
      gUpperArmXL += (0.04 + wWaveA * 0.035 * previewBoost) * idleWeight;
      gUpperArmZL += -0.12 * idleWeight;
      gLowerArmXL += (0.2 + wWaveB * 0.05) * idleWeight;
      gUpperArmXR += (0.12 + wWaveB * 0.035 * previewBoost) * idleWeight;
      gUpperArmZR += 0.14 * idleWeight;
      gLowerArmXR += (0.36 + wWaveA * 0.05) * idleWeight;
      leftHandRotX = (0.12 + Math.sin(this.idleTime * 2.3) * 0.06) * idleWeight;
      rightHandRotX = (-0.12 + Math.cos(this.idleTime * 2.3) * 0.06) * idleWeight;
    } else if (this.archetype === 'vision') {
      // Vision: serene synthezoid dignity — upright poise, arms relaxed naturally at sides (no chest clipping)
      const hoverFloat = Math.sin(this.idleTime * 1.7) * 0.018 * previewBoost;
      gChestX += (-0.03 + hoverFloat) * idleWeight;
      gHeadX += -hoverFloat * 0.5 * idleWeight;
      gUpperLegZL += -0.028 * idleWeight;
      gUpperLegZR += 0.028 * idleWeight;
      gUpperArmXL += (-0.06 + wBreath * 0.018) * idleWeight;
      gUpperArmXR += (-0.06 + wBreath * 0.018) * idleWeight;
      gUpperArmZL += -0.1 * idleWeight;
      gUpperArmZR += 0.1 * idleWeight;
      gLowerArmXL += 0.14 * idleWeight;
      gLowerArmXR += 0.14 * idleWeight;
    } else if (this.archetype === 'captain-america') {
      // Captain America: grounded MCU super-soldier stance — Vibranium shield carried low on left forearm
      gChestX += -0.035 * idleWeight;
      gChestYaw += 0.08 * idleWeight;
      gUpperLegZL += -0.045 * idleWeight;
      gUpperLegZR += 0.045 * idleWeight;
      gUpperArmXL += (0.06 + wBreath * 0.02) * idleWeight;
      gUpperArmZL += -0.12 * idleWeight;
      gLowerArmXL += 0.24 * idleWeight;
      gUpperArmXR += (-0.06 + wBreath * 0.02) * idleWeight;
      gUpperArmZR += 0.1 * idleWeight;
      gLowerArmXR += 0.16 * idleWeight;
    } else if (this.archetype === 'thor') {
      // Thor: broad thunder-god stance — Mjolnir held low & steady beside right thigh
      gChestX += -0.03 * idleWeight;
      gChestYaw += -0.06 * idleWeight;
      gUpperLegZL += -0.05 * idleWeight;
      gUpperLegZR += 0.05 * idleWeight;
      gUpperArmXL += (-0.04 + wBreath * 0.02) * idleWeight;
      gUpperArmZL += -0.1 * idleWeight;
      gLowerArmXL += 0.14 * idleWeight;
      gUpperArmXR += (0.04 + wBreath * 0.02) * idleWeight;
      gUpperArmZR += 0.12 * idleWeight;
      gLowerArmXR += 0.18 * idleWeight;
    } else if (this.archetype === 'silver-surfer') {
      // Silver Surfer: poised cosmic sentinel — taut athletic frame, arms lowered & balanced
      gChestX += -0.04 * idleWeight;
      gPelvisYaw += -0.1 * idleWeight;
      gChestYaw += 0.1 * idleWeight;
      gUpperLegZL += -0.045 * idleWeight;
      gUpperLegZR += 0.045 * idleWeight;
      gUpperArmXL += (-0.04 + wBreath * 0.02) * idleWeight;
      gUpperArmZL += -0.12 * idleWeight;
      gLowerArmXL += 0.14 * idleWeight;
      gUpperArmXR += (-0.04 + wBreath * 0.02) * idleWeight;
      gUpperArmZR += 0.12 * idleWeight;
      gLowerArmXR += 0.14 * idleWeight;
    } else if (this.archetype === 'storm') {
      // Storm: regal X-Men '97 weather-goddess stance — poised upright with relaxed open arms & wind sway
      const gale = Math.sin(this.idleTime * 2.0) * 0.02 * previewBoost;
      gChestX += (-0.045 + gale * 0.35) * idleWeight;
      gPelvisYaw += -0.1 * idleWeight;
      gChestYaw += 0.1 * idleWeight;
      gUpperLegZL += -0.04 * idleWeight;
      gUpperLegZR += 0.04 * idleWeight;
      gUpperArmXL += (0.04 + wWaveA * 0.04 * previewBoost) * idleWeight;
      gUpperArmZL += (-0.16 - gale) * idleWeight;
      gLowerArmXL += (0.18 + wWaveB * 0.05) * idleWeight;
      gUpperArmXR += (0.06 + wWaveB * 0.04 * previewBoost) * idleWeight;
      gUpperArmZR += (0.16 + gale) * idleWeight;
      gLowerArmXR += (0.2 + wWaveA * 0.05) * idleWeight;
      leftHandRotX = (0.12 + Math.sin(this.idleTime * 2.2) * 0.06) * idleWeight;
      rightHandRotX = (0.12 + Math.cos(this.idleTime * 2.2) * 0.06) * idleWeight;
    } else if (this.archetype === 'mystique') {
      // Mystique: lethal infiltrator stance — relaxed pistol grip lowered along right thigh
      gPelvisYaw += -0.14 * idleWeight;
      gChestYaw += 0.14 * idleWeight;
      gChestX += -0.03 * idleWeight;
      gUpperLegXL += 0.1 * idleWeight;
      gLowerLegXL += -0.15 * idleWeight;
      gUpperLegZL += -0.04 * idleWeight;
      gUpperLegXR += -0.08 * idleWeight;
      gUpperLegZR += 0.045 * idleWeight;

      gUpperArmXL += (-0.04 + wBreath * 0.02) * idleWeight;
      gUpperArmZL += (-0.11 - wBreath * 0.015) * idleWeight;
      gLowerArmXL += 0.18 * idleWeight;

      gUpperArmXR += (0.04 + wBreath * 0.018) * idleWeight;
      gUpperArmZR += 0.1 * idleWeight;
      gLowerArmXR += 0.22 * idleWeight;
      rightHandRotX = -0.14 * idleWeight;
    } else if (this.archetype === 'invisible-woman') {
      // Invisible Woman: poised Fantastic Four stance — graceful hip balance, arms relaxed at sides
      gPelvisYaw += -0.12 * idleWeight;
      gPelvisRoll += (0.04 + swayS) * idleWeight;
      gWaistYaw += 0.07 * idleWeight;
      gChestYaw += 0.07 * idleWeight;
      gChestX += -0.025 * idleWeight;
      gUpperLegXL += 0.09 * idleWeight;
      gLowerLegXL += -0.13 * idleWeight;
      gUpperLegZL += -0.03 * idleWeight;
      gUpperLegXR += -0.06 * idleWeight;
      gUpperLegZR += 0.05 * idleWeight;

      gUpperArmXL += (0.06 + wWaveA * 0.03) * idleWeight;
      gUpperArmZL += (-0.12 - wBreath * 0.02) * idleWeight;
      gLowerArmXL += (0.22 + wWaveB * 0.04) * idleWeight;

      gUpperArmXR += (-0.04 + wWaveB * 0.03) * idleWeight;
      gUpperArmZR += (0.12 + wBreath * 0.02) * idleWeight;
      gLowerArmXR += 0.16 * idleWeight;
    } else if (this.archetype === 'vampire') {
      // Rogue (Vampire): X-Men '97 Southern brawler poise — casual hip rest, confident tilt
      gPelvisYaw += -0.15 * idleWeight;
      gPelvisRoll += (0.045 + swayS) * idleWeight;
      gWaistYaw += 0.08 * idleWeight;
      gChestYaw += 0.1 * idleWeight;
      gChestX += -0.03 * idleWeight;
      gHeadYaw += -0.05 * idleWeight;
      gUpperLegXL += 0.1 * idleWeight;
      gLowerLegXL += -0.14 * idleWeight;
      gUpperLegXR += -0.07 * idleWeight;
      gUpperLegZL += -0.03 * idleWeight;
      gUpperLegZR += 0.05 * idleWeight;

      gUpperArmXL += (0.04 + wWaveA * 0.025) * idleWeight;
      gUpperArmZL += -0.11 * idleWeight;
      gLowerArmXL += 0.18 * idleWeight;

      gUpperArmXR += -0.12 * idleWeight;
      gUpperArmZR += 0.28 * idleWeight;
      gLowerArmXR += 0.68 * idleWeight;
      rightHandRotX = -0.16 * idleWeight;
      rightHandRotZ = -0.22 * idleWeight;
    } else if (this.archetype === 'black-widow') {
      // Black Widow: sleek spy-assassin stance — loose athletic angle, arms relaxed low ready to strike
      gPelvisYaw += -0.16 * idleWeight;
      gChestYaw += 0.14 * idleWeight;
      gChestX += -0.035 * idleWeight;
      gHeadYaw += -0.06 * idleWeight;
      gUpperLegXL += 0.12 * idleWeight;
      gLowerLegXL += -0.18 * idleWeight;
      gUpperLegXR += -0.08 * idleWeight;
      gLowerLegXR += -0.08 * idleWeight;
      gUpperLegZL += -0.035 * idleWeight;
      gUpperLegZR += 0.045 * idleWeight;

      gUpperArmXL += (0.06 + wBreath * 0.02) * idleWeight;
      gUpperArmZL += -0.11 * idleWeight;
      gLowerArmXL += 0.24 * idleWeight;

      gUpperArmXR += (-0.06 + wBreath * 0.02) * idleWeight;
      gUpperArmZR += 0.11 * idleWeight;
      gLowerArmXR += 0.22 * idleWeight;
    } else if (this.archetype === 'npc-bandit') {
      // Armed thug / bandit: street posture with gun arm relaxed beside thigh
      gPelvisYaw += -0.1 * idleWeight;
      gChestYaw += 0.08 * idleWeight;
      gUpperLegZL += -0.035 * idleWeight;
      gUpperLegZR += 0.035 * idleWeight;
      gUpperArmXL += 0.02 * idleWeight;
      gUpperArmZL += -0.09 * idleWeight;
      gLowerArmXL += 0.16 * idleWeight;
      gUpperArmXR += 0.06 * idleWeight;
      gUpperArmZR += 0.1 * idleWeight;
      gLowerArmXR += 0.24 * idleWeight;
    } else if (this.archetype === 'npc-thug') {
      // Heavy brawler NPC: wide shoulders, loose heavy arms
      gChestX += -0.04 * idleWeight;
      gUpperLegZL += -0.055 * idleWeight;
      gUpperLegZR += 0.055 * idleWeight;
      gUpperArmZL += -0.14 * idleWeight;
      gUpperArmZR += 0.14 * idleWeight;
      gLowerArmXL += 0.22 * idleWeight;
      gLowerArmXR += 0.22 * idleWeight;
    } else {
      // Standard / Prisoner / Robot / Basic NPC: balanced natural breathing idle
      gPelvisYaw += -0.05 * idleWeight;
      gChestYaw += 0.05 * idleWeight;
      gUpperLegZL += -0.03 * idleWeight;
      gUpperLegZR += 0.03 * idleWeight;
      gUpperArmZL += -0.08 * idleWeight;
      gUpperArmZR += 0.08 * idleWeight;
      gLowerArmXL += 0.14 * idleWeight;
      gLowerArmXR += 0.14 * idleWeight;
    }

    // 5. Airborne (Jump / Fall)
    const riseT = smoothstep(0.0, 0.9, this.riseFallBlend);
    const fallT = smoothstep(0.0, 0.9, -this.riseFallBlend);
    const airFlutter = Math.sin(this.idleTime * 11.0) * 0.04 * fallT;

    const aPelvisY = 0.88 + riseT * 0.05 - fallT * 0.04;
    const aChestX = -0.14 * riseT + 0.08 * fallT - this.smoothFwd * 0.12;
    const aChestZ = -this.smoothRight * 0.14;

    const aUpperLegXL = 0.56 * riseT + 0.24 * fallT + this.smoothFwd * 0.15;
    const aLowerLegXL = -(0.88 * riseT + 0.46 * fallT);
    const aUpperLegXR = -0.22 * riseT + 0.06 * fallT + this.smoothFwd * 0.1;
    const aLowerLegXR = -(0.34 * riseT + 0.38 * fallT);

    const aUpperLegZL = -0.08 - fallT * 0.07;
    const aUpperLegZR = 0.08 + fallT * 0.07;

    const aFootXL = -0.22 * riseT + 0.16 * fallT;
    const aFootXR = -0.28 * riseT + 0.12 * fallT;

    const aUpperArmXL = 0.65 * riseT + 0.32 * fallT + airFlutter;
    const aUpperArmXR = 0.48 * riseT + 0.32 * fallT - airFlutter;
    const aUpperArmZL = -(0.28 + 0.24 * fallT);
    const aUpperArmZR = 0.28 + 0.24 * fallT;
    const aLowerArmXL = 0.55 * riseT + 0.42 * fallT;
    const aLowerArmXR = 0.48 * riseT + 0.42 * fallT;

    // 6. Blend Grounded <-> Airborne
    const ab = this.airBlend;
    const rig = this.rig;

    let pPosX = THREE.MathUtils.lerp(gPelvisX, 0, ab);
    let pPosY = THREE.MathUtils.lerp(gPelvisY, aPelvisY, ab);
    let pRotX = 0;
    let pRotY = THREE.MathUtils.lerp(gPelvisYaw, -this.smoothRight * 0.12, ab);
    let pRotZ = THREE.MathUtils.lerp(gPelvisRoll, 0, ab);

    let waistY = THREE.MathUtils.lerp(gWaistYaw, 0, ab);
    let chestX = THREE.MathUtils.lerp(gChestX, aChestX, ab);
    let chestY = THREE.MathUtils.lerp(gChestYaw, this.smoothRight * 0.08, ab);
    let chestZ = THREE.MathUtils.lerp(gChestZ, aChestZ, ab);

    let headX = THREE.MathUtils.lerp(gHeadX, -aChestX * 0.4, ab);
    let headY = THREE.MathUtils.lerp(gHeadYaw, 0, ab);
    let headZ = THREE.MathUtils.lerp(gHeadZ, -aChestZ * 0.4, ab);

    let uLegLX = THREE.MathUtils.lerp(gUpperLegXL, aUpperLegXL, ab);
    let uLegLY = 0;
    let uLegLZ = THREE.MathUtils.lerp(gUpperLegZL, aUpperLegZL, ab);
    let lLegLX = THREE.MathUtils.lerp(gLowerLegXL, aLowerLegXL, ab);
    let lLegLZ = 0;
    let footLX = THREE.MathUtils.lerp(gFootXL, aFootXL, ab);

    let uLegRX = THREE.MathUtils.lerp(gUpperLegXR, aUpperLegXR, ab);
    let uLegRY = 0;
    let uLegRZ = THREE.MathUtils.lerp(gUpperLegZR, aUpperLegZR, ab);
    let lLegRX = THREE.MathUtils.lerp(gLowerLegXR, aLowerLegXR, ab);
    let lLegRZ = 0;
    let footRX = THREE.MathUtils.lerp(gFootXR, aFootXR, ab);

    let uArmLX = THREE.MathUtils.lerp(gUpperArmXL, aUpperArmXL, ab);
    let uArmLY = 0;
    let uArmLZ = THREE.MathUtils.lerp(gUpperArmZL, aUpperArmZL, ab);
    let lArmLX = THREE.MathUtils.lerp(gLowerArmXL, aLowerArmXL, ab);

    let uArmRX = THREE.MathUtils.lerp(gUpperArmXR, aUpperArmXR, ab);
    let uArmRY = 0;
    let uArmRZ = THREE.MathUtils.lerp(gUpperArmZR, aUpperArmZR, ab);
    let lArmRX = THREE.MathUtils.lerp(gLowerArmXR, aLowerArmXR, ab);

    // 7. Blend Flight Pose (directional body tilt + trailing legs + neutral return when stationary)
    if (this.flyBlend > 0.001) {
      const fb = this.flyBlend;
      const hoverBob = Math.sin(this.idleTime * 2.4) * 0.055;
      const fwdEffort = THREE.MathUtils.clamp(this.smoothFwd / 1.25, -1, 1);
      const rightEffort = THREE.MathUtils.clamp(this.smoothRight / 1.15, -1, 1);

      if (this.archetype === 'invisible-woman') {
        const shieldMix = this.forcefieldShieldBlend;
        const kneelFb = fb * (1 - shieldMix);
        const hoverFb = fb * shieldMix;

        if (kneelFb > 0.001) {
          // Kneeling atop circular blue Forcefield platform (matching Invisible Woman reference)
          const flyTiltFwd =
            fwdEffort >= 0 ? -0.26 * fwdEffort : -0.1 * fwdEffort;
          const flyBank = -0.14 * rightEffort;
          pPosX = THREE.MathUtils.lerp(pPosX, Math.sin(this.idleTime * 1.4) * 0.015, kneelFb);
          pPosY = THREE.MathUtils.lerp(pPosY, 0.64 + hoverBob * 0.8, kneelFb);
          pRotX = THREE.MathUtils.lerp(pRotX, flyTiltFwd * 0.6, kneelFb);
          pRotY = THREE.MathUtils.lerp(pRotY, -rightEffort * 0.12, kneelFb);
          pRotZ = THREE.MathUtils.lerp(pRotZ, flyBank, kneelFb);

          chestX = THREE.MathUtils.lerp(chestX, flyTiltFwd * 0.48 - 0.12, kneelFb);
          chestZ = THREE.MathUtils.lerp(chestZ, flyBank * 0.45, kneelFb);
          headX = THREE.MathUtils.lerp(headX, -flyTiltFwd * 0.65 + 0.1, kneelFb);
          headZ = THREE.MathUtils.lerp(headZ, -flyBank * 0.4, kneelFb);

          // Left leg bent forward supporting kneel; right knee bent back on platform
          uLegLX = THREE.MathUtils.lerp(uLegLX, 0.88, kneelFb);
          lLegLX = THREE.MathUtils.lerp(lLegLX, -1.52, kneelFb);
          footLX = THREE.MathUtils.lerp(footLX, -0.35, kneelFb);
          uLegLZ = THREE.MathUtils.lerp(uLegLZ, -0.14, kneelFb);

          uLegRX = THREE.MathUtils.lerp(uLegRX, -0.28, kneelFb);
          lLegRX = THREE.MathUtils.lerp(lLegRX, -1.62, kneelFb);
          footRX = THREE.MathUtils.lerp(footRX, -0.52, kneelFb);
          uLegRZ = THREE.MathUtils.lerp(uLegRZ, 0.12, kneelFb);

          // Graceful balanced arms while kneeling on Forcefield disc
          uArmLX = THREE.MathUtils.lerp(
            uArmLX,
            0.48 - fwdEffort * 0.1 + Math.sin(this.idleTime * 2.2) * 0.05,
            kneelFb,
          );
          uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.38, kneelFb);
          lArmLX = THREE.MathUtils.lerp(lArmLX, 0.72, kneelFb);

          uArmRX = THREE.MathUtils.lerp(
            uArmRX,
            0.36 - fwdEffort * 0.1 + Math.cos(this.idleTime * 2.2) * 0.05,
            kneelFb,
          );
          uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.44, kneelFb);
          lArmRX = THREE.MathUtils.lerp(lArmRX, 0.64, kneelFb);
        }

        if (hoverFb > 0.001) {
          // Hover stance while Forcefield Shield is active (platform hidden)
          const flyTiltFwd =
            fwdEffort >= 0 ? -0.3 * fwdEffort : -0.12 * fwdEffort;
          const flyBank = -0.16 * rightEffort;
          pPosY = THREE.MathUtils.lerp(pPosY, 0.92 + hoverBob, hoverFb);
          pRotX = THREE.MathUtils.lerp(pRotX, flyTiltFwd * 0.6, hoverFb);
          pRotZ = THREE.MathUtils.lerp(pRotZ, flyBank, hoverFb);
          chestX = THREE.MathUtils.lerp(chestX, flyTiltFwd * 0.4, hoverFb);
          headX = THREE.MathUtils.lerp(headX, -flyTiltFwd * 0.5, hoverFb);
          uLegLX = THREE.MathUtils.lerp(uLegLX, 0.22, hoverFb);
          lLegLX = THREE.MathUtils.lerp(lLegLX, -0.55, hoverFb);
          uLegRX = THREE.MathUtils.lerp(uLegRX, -0.12, hoverFb);
          lLegRX = THREE.MathUtils.lerp(lLegRX, -0.22, hoverFb);
        }
      } else if (this.archetype === 'vampire') {
        // Super Flight: strong Superman-style forward lean with right arm extended straight ahead
        const hasFwd = Math.max(0, fwdEffort);
        const flyTiltFwd =
          fwdEffort >= 0
            ? -0.24 - 0.68 * hasFwd
            : -0.15 * fwdEffort;
        const flyBank = -0.24 * rightEffort;

        pPosX = THREE.MathUtils.lerp(pPosX, Math.sin(this.idleTime * 1.4) * 0.018, fb);
        pPosY = THREE.MathUtils.lerp(pPosY, 0.96 + hoverBob, fb);
        pRotX = THREE.MathUtils.lerp(pRotX, flyTiltFwd * 0.72, fb);
        pRotY = THREE.MathUtils.lerp(pRotY, -rightEffort * 0.16, fb);
        pRotZ = THREE.MathUtils.lerp(pRotZ, flyBank, fb);

        chestX = THREE.MathUtils.lerp(
          chestX,
          flyTiltFwd * 0.46 + Math.sin(this.idleTime * 2.2) * 0.02,
          fb,
        );
        chestZ = THREE.MathUtils.lerp(chestZ, flyBank * 0.42, fb);
        headX = THREE.MathUtils.lerp(headX, -flyTiltFwd * 0.84, fb);
        headZ = THREE.MathUtils.lerp(headZ, -flyBank * 0.45, fb);

        const moveTrail = hasFwd * 0.26;
        uLegLX = THREE.MathUtils.lerp(
          uLegLX,
          -0.28 + moveTrail + Math.sin(this.idleTime * 2.0) * 0.04,
          fb,
        );
        lLegLX = THREE.MathUtils.lerp(lLegLX, -0.34, fb);
        uLegRX = THREE.MathUtils.lerp(
          uLegRX,
          -0.12 + moveTrail * 0.75 + Math.cos(this.idleTime * 2.0) * 0.03,
          fb,
        );
        lLegRX = THREE.MathUtils.lerp(lLegRX, -0.18, fb);

        // Right arm extended straight ahead in the direction of flight; left arm swept back
        uArmRX = THREE.MathUtils.lerp(
          uArmRX,
          1.45 + hasFwd * 0.34,
          fb,
        );
        uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.08, fb);
        lArmRX = THREE.MathUtils.lerp(lArmRX, 0.12, fb);

        uArmLX = THREE.MathUtils.lerp(
          uArmLX,
          -0.24 - hasFwd * 0.36 + Math.sin(this.idleTime * 2.3) * 0.04,
          fb,
        );
        uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.26, fb);
        lArmLX = THREE.MathUtils.lerp(lArmLX, 0.22, fb);
      } else if (this.archetype === 'silver-surfer') {
        // Cosmic Flight: crouched forward fast-flight posture when speeding ahead atop larger surfboard
        const fwdPos = Math.max(0, fwdEffort);
        const boardBank = -0.28 * rightEffort;
        const boardPitch = fwdEffort >= 0 ? -0.24 * fwdEffort : 0.08 * -fwdEffort;

        pPosX = THREE.MathUtils.lerp(pPosX, Math.sin(this.idleTime * 2.0) * 0.015, fb);
        pPosY = THREE.MathUtils.lerp(
          pPosY,
          0.95 - fwdPos * 0.16 + hoverBob * 0.35,
          fb,
        );
        pRotX = THREE.MathUtils.lerp(pRotX, boardPitch * 0.58 - fwdPos * 0.22, fb);
        pRotY = THREE.MathUtils.lerp(pRotY, -0.92 - rightEffort * 0.16 + fwdPos * 0.08, fb);
        pRotZ = THREE.MathUtils.lerp(pRotZ, boardBank, fb);

        waistY = THREE.MathUtils.lerp(waistY, 0.36 + fwdPos * 0.08, fb);
        chestY = THREE.MathUtils.lerp(chestY, 0.48 + fwdPos * 0.1, fb);
        chestX = THREE.MathUtils.lerp(chestX, -0.14 - fwdPos * 0.36, fb);
        chestZ = THREE.MathUtils.lerp(chestZ, boardBank * 0.62, fb);
        headY = THREE.MathUtils.lerp(headY, 0.12 - fwdPos * 0.06, fb);
        headX = THREE.MathUtils.lerp(headX, 0.14 + fwdPos * 0.42, fb);

        // Deeper athletic crouched surfing knees when carving forward at high velocity
        uLegLX = THREE.MathUtils.lerp(uLegLX, 0.48 + fwdPos * 0.34, fb);
        lLegLX = THREE.MathUtils.lerp(lLegLX, -0.72 - fwdPos * 0.38, fb);
        footLX = THREE.MathUtils.lerp(footLX, 0.2 + fwdPos * 0.1, fb);
        uLegLZ = THREE.MathUtils.lerp(uLegLZ, -0.16, fb);

        uLegRX = THREE.MathUtils.lerp(uLegRX, -0.24 + fwdPos * 0.14, fb);
        lLegRX = THREE.MathUtils.lerp(lLegRX, -0.34 - fwdPos * 0.32, fb);
        footRX = THREE.MathUtils.lerp(footRX, 0.44 + fwdPos * 0.12, fb);
        uLegRZ = THREE.MathUtils.lerp(uLegRZ, 0.18, fb);

        // Swept dynamic balance arms (widen and trail cleanly with speed)
        uArmLX = THREE.MathUtils.lerp(
          uArmLX,
          0.32 - fwdPos * 0.26 + Math.sin(this.idleTime * 2.4) * 0.04,
          fb,
        );
        uArmLZ = THREE.MathUtils.lerp(uArmLZ, -1.04 - fwdPos * 0.18, fb);
        lArmLX = THREE.MathUtils.lerp(lArmLX, 0.26 + fwdPos * 0.14, fb);

        uArmRX = THREE.MathUtils.lerp(
          uArmRX,
          0.36 - fwdPos * 0.22 + Math.cos(this.idleTime * 2.4) * 0.04,
          fb,
        );
        uArmRZ = THREE.MathUtils.lerp(uArmRZ, 1.04 + fwdPos * 0.18, fb);
        lArmRX = THREE.MathUtils.lerp(lArmRX, 0.26 + fwdPos * 0.14, fb);
      } else {
        // Noticeable forward inclination, subtle backward inclination, neutral (0) when stopped
        const flyTiltFwd =
          fwdEffort >= 0 ? -0.46 * fwdEffort : -0.17 * fwdEffort;
        // Subtle lateral banking toward direction of strafe
        const flyBank = -0.21 * rightEffort;

        pPosX = THREE.MathUtils.lerp(pPosX, Math.sin(this.idleTime * 1.4) * 0.02, fb);
        pPosY = THREE.MathUtils.lerp(pPosY, 0.92 + hoverBob, fb);
        pRotX = THREE.MathUtils.lerp(pRotX, flyTiltFwd * 0.68, fb);
        pRotY = THREE.MathUtils.lerp(pRotY, -rightEffort * 0.16, fb);
        pRotZ = THREE.MathUtils.lerp(pRotZ, flyBank, fb);

        chestX = THREE.MathUtils.lerp(
          chestX,
          flyTiltFwd * 0.48 + Math.sin(this.idleTime * 2.2) * 0.025,
          fb,
        );
        chestZ = THREE.MathUtils.lerp(chestZ, flyBank * 0.45, fb);
        headX = THREE.MathUtils.lerp(headX, -flyTiltFwd * 0.72, fb);
        headZ = THREE.MathUtils.lerp(headZ, -flyBank * 0.45, fb);

        const moveTrail = Math.abs(fwdEffort) * 0.22;
        // Left leg bent higher, right leg extended trailing naturally
        uLegLX = THREE.MathUtils.lerp(
          uLegLX,
          0.26 + moveTrail + Math.sin(this.idleTime * 1.9) * 0.045,
          fb,
        );
        lLegLX = THREE.MathUtils.lerp(lLegLX, -0.78, fb);
        footLX = THREE.MathUtils.lerp(footLX, -0.38, fb);

        uLegRX = THREE.MathUtils.lerp(
          uLegRX,
          -0.14 + moveTrail * 0.8 + Math.cos(this.idleTime * 1.9) * 0.04,
          fb,
        );
        lLegRX = THREE.MathUtils.lerp(lLegRX, -0.26, fb);
        footRX = THREE.MathUtils.lerp(footRX, -0.44, fb);

        uLegLZ = THREE.MathUtils.lerp(uLegLZ, -0.07, fb);
        uLegRZ = THREE.MathUtils.lerp(uLegRZ, 0.07, fb);

        // Serene hovering arms relaxed outward/downward when stationary, sweeping back dynamically when flying forward
        const hoverSpread = Math.abs(fwdEffort) * 0.12;
        uArmLX = THREE.MathUtils.lerp(
          uArmLX,
          0.02 - fwdEffort * 0.24 + Math.sin(this.idleTime * 2.2) * 0.045,
          fb,
        );
        uArmLZ = THREE.MathUtils.lerp(
          uArmLZ,
          -0.28 - hoverSpread - Math.cos(this.idleTime * 2.0) * 0.035,
          fb,
        );
        lArmLX = THREE.MathUtils.lerp(lArmLX, 0.24 + Math.max(0, fwdEffort) * 0.12, fb);

        uArmRX = THREE.MathUtils.lerp(
          uArmRX,
          0.04 - fwdEffort * 0.24 + Math.cos(this.idleTime * 2.2) * 0.045,
          fb,
        );
        uArmRZ = THREE.MathUtils.lerp(
          uArmRZ,
          0.28 + hoverSpread + Math.sin(this.idleTime * 2.0) * 0.035,
          fb,
        );
        lArmRX = THREE.MathUtils.lerp(lArmRX, 0.24 + Math.max(0, fwdEffort) * 0.12, fb);

        if (this.archetype === 'thor' && fwdEffort > 0.04) {
          const thorFwd = THREE.MathUtils.smoothstep(fwdEffort, 0.04, 0.34);
          const armBlend = fb * thorFwd;
          // Left arm poised backward for balance while Mjolnir-holding right arm thrusts straight ahead
          uArmLX = THREE.MathUtils.lerp(
            uArmLX,
            -0.18 - fwdEffort * 0.24 + Math.sin(this.idleTime * 2.4) * 0.05,
            armBlend,
          );
          uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.34, armBlend);
          lArmLX = THREE.MathUtils.lerp(lArmLX, 0.26, armBlend);

          uArmRX = THREE.MathUtils.lerp(
            uArmRX,
            1.54 + fwdEffort * 0.16 + Math.cos(this.idleTime * 2.2) * 0.02,
            armBlend,
          );
          uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.06, armBlend);
          lArmRX = THREE.MathUtils.lerp(lArmRX, 0.08, armBlend);
          rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.06, armBlend);
        }

        if (
          this.archetype === 'magneto' &&
          this.skinId === 'polaris' &&
          !this.castKind &&
          !this.metalTornadoActive
        ) {
          const moveSpeed = Math.hypot(fwdEffort, rightEffort);
          const hipPoseMix = fb * (1 - smoothstep(0.06, 0.28, moveSpeed));
          if (hipPoseMix > 0.001) {
            pRotY = THREE.MathUtils.lerp(pRotY, -0.14, hipPoseMix);
            chestY = THREE.MathUtils.lerp(chestY, 0.12, hipPoseMix);
            // Right hand planted gracefully on hip while hovering
            uArmRX = THREE.MathUtils.lerp(uArmRX, -0.14, hipPoseMix);
            uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.34, hipPoseMix);
            lArmRX = THREE.MathUtils.lerp(lArmRX, 0.78, hipPoseMix);
            rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.2, hipPoseMix);
            rightHandRotZ = THREE.MathUtils.lerp(rightHandRotZ, -0.28, hipPoseMix);
            // Left arm relaxed low beside waist with subtle magnetic palm float
            uArmLX = THREE.MathUtils.lerp(
              uArmLX,
              0.12 + Math.sin(this.idleTime * 2.4) * 0.045,
              hipPoseMix,
            );
            uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.2, hipPoseMix);
            lArmLX = THREE.MathUtils.lerp(lArmLX, 0.26, hipPoseMix);
            leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, 0.18, hipPoseMix);
          }
        }
      }
    }

    // 8. Sustained Weapon / Manifest / Telepathic Poses (blended cleanly under casts)
    if (this.swordHeldBlend > 0.01) {
      // Aggressive, elegant dual-sword combat stance (idle, walking, turning) angled outward with zero clipping
      const sb = this.swordHeldBlend;
      const dualBreath = Math.sin(this.idleTime * 2.4) * 0.04;
      const moveSway = Math.sin(this.stridePhase) * 0.11 * moveActive;
      const combatWeight = sb * (1 - this.flyBlend * 0.35);

      chestX = THREE.MathUtils.lerp(chestX, -0.09 - 0.05 * moveActive, combatWeight * 0.72);
      chestY = THREE.MathUtils.lerp(chestY, -this.smoothRight * 0.14 + moveSway * 0.6, combatWeight * 0.7);

      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.36 + dualBreath + moveSway * 0.9, combatWeight * 0.88);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.44 - Math.abs(this.smoothRight) * 0.08, combatWeight * 0.9);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.78, combatWeight * 0.88);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.16, sb);
      leftHandRotZ = THREE.MathUtils.lerp(leftHandRotZ, 0.14, sb);

      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.46 - dualBreath - moveSway * 0.9, combatWeight * 0.88);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.44 + Math.abs(this.smoothRight) * 0.08, combatWeight * 0.9);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.82, combatWeight * 0.88);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.16, sb);
      rightHandRotZ = THREE.MathUtils.lerp(rightHandRotZ, -0.14, sb);
    }

    if (this.telepathicWaveBlend > 0.01) {
      // Emma Frost raising BOTH hands to her temples (matches reference image)
      const tb = this.telepathicWaveBlend;
      const tremor = Math.sin(this.idleTime * 16) * 0.025 * tb;
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.52 + tremor, tb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.48, tb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 1.56, tb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.52 - tremor, tb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.48, tb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 1.56, tb);
      chestX = THREE.MathUtils.lerp(chestX, -0.1, tb);
      headX = THREE.MathUtils.lerp(headX, 0.08, tb);
    }

    if (this.phoenixManifestBlend > 0.01) {
      // Regal stationary hovering Phoenix manifestation pose in sky
      const mb = this.phoenixManifestBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 0.92 + Math.sin(this.idleTime * 2.6) * 0.03, mb);
      pRotX = THREE.MathUtils.lerp(pRotX, -0.06, mb);
      chestX = THREE.MathUtils.lerp(chestX, -0.18, mb);
      headX = THREE.MathUtils.lerp(headX, 0.14, mb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.36, mb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.96, mb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.18, mb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.36, mb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.96, mb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.18, mb);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.18, mb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.34, mb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, -0.08, mb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.14, mb);
    }

    // 8a-new. Sustained New Character Poses
    if (this.metalTornadoBlend > 0.01) {
      const mt = this.metalTornadoBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 0.98 + Math.sin(this.idleTime * 5.2) * 0.05, mt);
      chestX = THREE.MathUtils.lerp(chestX, -0.14, mt);
      headX = THREE.MathUtils.lerp(headX, 0.1, mt);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.32 + Math.sin(this.idleTime * 7.5) * 0.12, mt);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.32 + Math.cos(this.idleTime * 7.5) * 0.12, mt);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.78, mt);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.78, mt);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.38, mt);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.38, mt);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.24, mt);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.58, mt);
      uLegRX = THREE.MathUtils.lerp(uLegRX, -0.1, mt);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.22, mt);
    }

    if (this.rapidPunchBlend > 0.01) {
      const rp = this.rapidPunchBlend;
      const pFreq = 38.0;
      const altL = Math.sin(this.rapidPunchTime * pFreq);
      const altR = -altL;
      const pushL = Math.max(0, altL);
      const pushR = Math.max(0, altR);
      chestX = THREE.MathUtils.lerp(chestX, -0.24, rp);
      chestY = THREE.MathUtils.lerp(chestY, altL * 0.34, rp);
      headX = THREE.MathUtils.lerp(headX, 0.18, rp);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.45 + pushL * 1.42, rp);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.45 + pushR * 1.42, rp);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 1.25 - pushL * 1.1, rp);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 1.25 - pushR * 1.1, rp);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.14, rp);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.14, rp);
    }

    if (this.headGripBlend > 0.01) {
      const hg = this.headGripBlend;
      chestX = THREE.MathUtils.lerp(chestX, -0.12, hg);
      chestY = THREE.MathUtils.lerp(chestY, 0.24, hg);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.88, hg);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.08, hg);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.18, hg);
      uArmLX = THREE.MathUtils.lerp(uArmLX, -0.18, hg);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.28, hg);
    }

    if (this.mindLaserBlend > 0.01) {
      const ml = this.mindLaserBlend;
      chestX = THREE.MathUtils.lerp(chestX, -0.18, ml);
      headX = THREE.MathUtils.lerp(headX, 0.14, ml);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.22, ml);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.22, ml);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.34, ml);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.34, ml);
    }

    if (this.visionBoltChargeBlend > 0.01) {
      // Vision levitates slightly while leaning backward to focus energy into the Mind Stone
      const vb = this.visionBoltChargeBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 1.24 + Math.sin(this.idleTime * 6.5) * 0.03, vb);
      pRotX = THREE.MathUtils.lerp(pRotX, 0.08, vb);
      chestX = THREE.MathUtils.lerp(chestX, 0.34, vb);
      headX = THREE.MathUtils.lerp(headX, 0.24, vb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, -0.24, vb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, -0.24, vb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.58, vb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.58, vb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.28, vb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.28, vb);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.24, vb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.45, vb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, -0.16, vb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.22, vb);
    }

    // 8a-ext: Agatha Energy Absorption Drain (levitating arched back, arms wide with open palms)
    if (this.agathaAbsorbBlend > 0.01) {
      const ab2 = this.agathaAbsorbBlend;
      const pulse = Math.sin(this.idleTime * 9.5) * 0.028 * ab2;
      chestX = THREE.MathUtils.lerp(chestX, 0.34, ab2);
      headX = THREE.MathUtils.lerp(headX, 0.62 + pulse * 0.5, ab2);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.18 + pulse, ab2);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.18 - pulse, ab2);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -1.32, ab2);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 1.32, ab2);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.08, ab2);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.08, ab2);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.25, ab2);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.25, ab2);
      leftHandRotZ = THREE.MathUtils.lerp(leftHandRotZ, 0.35, ab2);
      rightHandRotZ = THREE.MathUtils.lerp(rightHandRotZ, -0.35, ab2);
    }

    // 8a-ext-shield: Agatha Absorption Shield Stance (arms held open in glowing purple flame veil, Reference Image 42)
    if (this.agathaShieldBlend > 0.01) {
      const sb2 = this.agathaShieldBlend;
      const sway = Math.sin(this.idleTime * 6.5) * 0.03 * sb2;
      chestX = THREE.MathUtils.lerp(chestX, 0.08, sb2);
      headX = THREE.MathUtils.lerp(headX, 0.1, sb2);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.44 + sway, sb2);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.44 - sway, sb2);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.82, sb2);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.82, sb2);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.36, sb2);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.36, sb2);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.35, sb2);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.35, sb2);
    }

    // 8a-ext-tk: Agatha Telekinesis Stance (right hand high above lower horizontal left hand, Reference Image 3)
    if (this.agathaTelekinesisBlend > 0.01) {
      const tk = this.agathaTelekinesisBlend;
      const tremor = Math.sin(this.idleTime * 14) * 0.022 * tk;
      chestX = THREE.MathUtils.lerp(chestX, -0.08, tk);
      chestY = THREE.MathUtils.lerp(chestY, 0.14, tk);
      headY = THREE.MathUtils.lerp(headY, -0.1, tk);
      // Right hand raised high over right shoulder/chest
      uArmRX = THREE.MathUtils.lerp(uArmRX, 2.02 + tremor, tk);
      uArmRY = THREE.MathUtils.lerp(uArmRY, 0.28, tk);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.16, tk);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 1.24, tk);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.68, tk);
      rightHandRotZ = THREE.MathUtils.lerp(rightHandRotZ, 0.16, tk);
      // Left hand tucked horizontally across lower chest vertically aligned beneath right hand
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.82 - tremor, tk);
      uArmLY = THREE.MathUtils.lerp(uArmLY, -0.54, tk);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.18, tk);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 1.38, tk);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.44, tk);
      leftHandRotZ = THREE.MathUtils.lerp(leftHandRotZ, 0.24, tk);
    }

    // 8a-ext2: Supreme Sorceress Energy Drain Beam (right hand raised palm upward while free to move/fly)
    if (this.supremeDrainBlend > 0.01) {
      const sd = this.supremeDrainBlend;
      const tremor = Math.sin(this.idleTime * 15) * 0.025 * sd;
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.44 + tremor, sd);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.2, sd);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.24, sd);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.92, sd);
      chestY = THREE.MathUtils.lerp(chestY, 0.16, sd);
    }

    // 8a-ext3: Wanda Zombie Beam (right hand raised channeling corrupted dark-red energy)
    if (this.zombieBeamBlend > 0.01) {
      const zb = this.zombieBeamBlend;
      const tremor = Math.sin(this.idleTime * 18) * 0.03 * zb;
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.48 + tremor, zb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.14, zb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.16, zb);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.65, zb);
      chestX = THREE.MathUtils.lerp(chestX, -0.18, zb);
    }

    // 8a-ext4: Invisible Woman Forcefield Shield (one hand lowered, other raised behind her)
    if (this.forcefieldShieldBlend > 0.01) {
      const fsb = this.forcefieldShieldBlend;
      const sway = Math.sin(this.idleTime * 3.1) * 0.025 * fsb;
      // Left hand lowered beside hip
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.16 + sway, fsb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.34, fsb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.22, fsb);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, 0.26, fsb);
      // Right hand raised behind her shoulder projecting sphere
      uArmRX = THREE.MathUtils.lerp(uArmRX, -0.92 - sway, fsb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.72, fsb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 1.38, fsb);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.35, fsb);
      chestY = THREE.MathUtils.lerp(chestY, -0.22, fsb);
      chestX = THREE.MathUtils.lerp(chestX, -0.06, fsb);
    }

    // 8a-ext5: Vampire Power Absorption stance (both hands raised onto target's neck, facing eye-to-eye)
    if (this.vampireAbsorbBlend > 0.01) {
      const vab = this.vampireAbsorbBlend;
      const pulse = Math.sin(this.idleTime * 10) * 0.025 * vab;
      const healBob = Math.sin(this.idleTime * 4.8) * 0.028 * vab;
      pPosY += healBob;
      chestX = THREE.MathUtils.lerp(chestX, -0.04, vab);
      chestY = THREE.MathUtils.lerp(chestY, 0, vab);
      headX = THREE.MathUtils.lerp(headX, 0.02, vab);
      headY = THREE.MathUtils.lerp(headY, 0, vab);
      // Both arms raised forward gripping target's neck
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.72 + pulse, vab);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.72 - pulse, vab);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.24, vab);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, -0.24, vab);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.28, vab);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.28, vab);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.18, vab);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.18, vab);
      leftHandRotZ = THREE.MathUtils.lerp(leftHandRotZ, 0.2, vab);
      rightHandRotZ = THREE.MathUtils.lerp(rightHandRotZ, -0.2, vab);
    }

    // 8a-ext6: Captain America Shield Defense (raises left arm across front with shield protecting forward)
    if (this.capShieldDefenseBlend > 0.01) {
      const db = this.capShieldDefenseBlend;
      chestX = THREE.MathUtils.lerp(chestX, -0.1, db);
      chestY = THREE.MathUtils.lerp(chestY, -0.26, db);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.18, db);
      uArmLY = THREE.MathUtils.lerp(uArmLY, -0.82, db);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.24, db);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 1.02, db);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.22, db);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.2, db);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.72, db);
    }

    // 8a-ext7: Captain America Shield Charge (high-speed forward rush bracing shield straight ahead)
    if (this.capShieldChargeBlend > 0.01) {
      const cb = this.capShieldChargeBlend;
      chestX = THREE.MathUtils.lerp(chestX, -0.28, cb);
      chestY = THREE.MathUtils.lerp(chestY, -0.22, cb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.38, cb);
      uArmLY = THREE.MathUtils.lerp(uArmLY, -0.84, cb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.16, cb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.88, cb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, -0.45, cb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.22, cb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.85, cb);
    }

    // 8a-ext8: Thor raising right hand to summon Mjolnir back
    if (this.thorMjolnirSummonBlend > 0.01) {
      const sb = this.thorMjolnirSummonBlend;
      const tremble = Math.sin(this.idleTime * 22) * 0.03 * sb;
      chestY = THREE.MathUtils.lerp(chestY, 0.14, sb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.56 + tremble, sb);
      uArmRY = THREE.MathUtils.lerp(uArmRY, -0.06, sb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.24, sb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.1, sb);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.18, sb);
    }

    // 8a-ext9: Thor Lightning Slam Ascent (diagonally forward/upward leaning pose) & Ground Dive
    if (this.thorSlamAscendBlend > 0.01) {
      const ab = this.thorSlamAscendBlend;
      pRotX = THREE.MathUtils.lerp(pRotX, -0.28, ab);
      chestX = THREE.MathUtils.lerp(chestX, -0.24, ab);
      headX = THREE.MathUtils.lerp(headX, 0.26, ab);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 2.55, ab);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.22, ab);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.28, ab);
      uArmLX = THREE.MathUtils.lerp(uArmLX, -0.35, ab);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.42, ab);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.48, ab);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.82, ab);
      uLegRX = THREE.MathUtils.lerp(uLegRX, -0.32, ab);
    }
    if (this.thorSlamDiveBlend > 0.01) {
      const db = this.thorSlamDiveBlend;
      pRotX = THREE.MathUtils.lerp(pRotX, -0.56, db);
      chestX = THREE.MathUtils.lerp(chestX, -0.42, db);
      headX = THREE.MathUtils.lerp(headX, 0.48, db);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 2.35, db);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.12, db);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.12, db);
      uArmLX = THREE.MathUtils.lerp(uArmLX, -0.28, db);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.35, db);
    }

    // 8a-ext10: Thor Lightning Storm Beam Phase 1 (T-pose + raised head sky channel) & Phase 2 (both hands forward together)
    if (this.thorStormChannelBlend > 0.01) {
      const cb = this.thorStormChannelBlend;
      const surge = Math.sin(this.idleTime * 26) * 0.04 * cb;
      chestX = THREE.MathUtils.lerp(chestX, 0.16, cb);
      headX = THREE.MathUtils.lerp(headX, 0.62, cb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0, cb);
      uArmLY = THREE.MathUtils.lerp(uArmLY, 0, cb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -1.55 + surge, cb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.08, cb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0, cb);
      uArmRY = THREE.MathUtils.lerp(uArmRY, 0, cb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 1.55 - surge, cb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.08, cb);
    }
    if (this.thorStormBeamBlend > 0.01) {
      const bb = this.thorStormBeamBlend;
      const recoil = Math.sin(this.idleTime * 34) * 0.03 * bb;
      chestX = THREE.MathUtils.lerp(chestX, -0.12, bb);
      headX = THREE.MathUtils.lerp(headX, 0.06, bb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.48 + recoil, bb);
      uArmLY = THREE.MathUtils.lerp(uArmLY, 0.24, bb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.22, bb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.12, bb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.48 - recoil, bb);
      uArmRY = THREE.MathUtils.lerp(uArmRY, -0.24, bb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, -0.22, bb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.12, bb);
    }

    // 8a-ext11: Silver Surfer Damage Absorption (both hands draw inward absorbing energy toward chest)
    if (this.silverAbsorbBlend > 0.01) {
      const ab = this.silverAbsorbBlend;
      const hitBoost = this.silverAbsorbPulseTimer > 0 ? 1.0 : 0.48;
      const w = ab * hitBoost;
      const tremor = Math.sin(this.idleTime * 16) * 0.03 * w;
      chestX = THREE.MathUtils.lerp(chestX, 0.08, w);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.96 + tremor, w);
      uArmLY = THREE.MathUtils.lerp(uArmLY, 0.45, w);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.24, w);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 1.18, w);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.96 - tremor, w);
      uArmRY = THREE.MathUtils.lerp(uArmRY, -0.45, w);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, -0.24, w);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 1.18, w);
    }

    // 8a-ext12: Silver Surfer Cosmic Blast charge (gather silver orb tightly between both palms)
    if (this.silverCosmicChargeBlend > 0.01) {
      const cb = this.silverCosmicChargeBlend;
      const pulse = Math.sin(this.idleTime * 20) * 0.025 * cb;
      chestY = THREE.MathUtils.lerp(chestY, 0.12, cb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.12 + pulse, cb);
      uArmLY = THREE.MathUtils.lerp(uArmLY, 0.36, cb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.14, cb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.72, cb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.12 - pulse, cb);
      uArmRY = THREE.MathUtils.lerp(uArmRY, -0.36, cb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, -0.14, cb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.72, cb);
    }

    // 8a-ext12b: Silver Surfer Dual Cosmic Beam (wide embracing arms firing beams forward from each hand)
    if (this.silverDualBeamBlend > 0.01) {
      const db = this.silverDualBeamBlend;
      const tremor = Math.sin(this.idleTime * 24) * 0.028 * db;
      pRotY = THREE.MathUtils.lerp(pRotY, 0, db);
      waistY = THREE.MathUtils.lerp(waistY, 0, db);
      chestY = THREE.MathUtils.lerp(chestY, 0, db);
      chestX = THREE.MathUtils.lerp(chestX, 0.12, db);
      headY = THREE.MathUtils.lerp(headY, 0, db);
      headX = THREE.MathUtils.lerp(headX, -0.1, db);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.62 + tremor, db);
      uArmLY = THREE.MathUtils.lerp(uArmLY, -0.14, db);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -1.32, db);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.34, db);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.52, db);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.62 - tremor, db);
      uArmRY = THREE.MathUtils.lerp(uArmRY, 0.14, db);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 1.32, db);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.34, db);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.52, db);
    }

    // 8a-ext13: Storm Lightning Strike hover rise (elevates & gathers storm arc above head)
    if (this.stormLightningRiseBlend > 0.01) {
      const lb = this.stormLightningRiseBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 1.12 + Math.sin(this.idleTime * 5.2) * 0.04, lb);
      chestX = THREE.MathUtils.lerp(chestX, 0.14, lb);
      headX = THREE.MathUtils.lerp(headX, 0.18, lb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 2.38, lb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.32, lb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.24, lb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 2.38, lb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.32, lb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.24, lb);
    }

    // 8a-ext14: Storm Tornado sustained levitation channel
    if (this.stormTornadoBlend > 0.01) {
      const tb = this.stormTornadoBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 1.04 + Math.sin(this.idleTime * 4.8) * 0.05, tb);
      chestX = THREE.MathUtils.lerp(chestX, 0.1, tb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.24 + Math.sin(this.idleTime * 6.5) * 0.1, tb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.82, tb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.36, tb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.24 + Math.cos(this.idleTime * 6.5) * 0.1, tb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.82, tb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.36, tb);
    }

    // 8a-ext15: Storm Wind Blast continuous forward gale stance
    if (this.stormWindBlastBlend > 0.01) {
      const wb = this.stormWindBlastBlend;
      const sway = Math.sin(this.idleTime * 14) * 0.03 * wb;
      chestX = THREE.MathUtils.lerp(chestX, -0.14, wb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.46 + sway, wb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.14, wb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.16, wb);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.68, wb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.46 - sway, wb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.14, wb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.16, wb);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.68, wb);
    }

    // 8a-ext16: Supreme Mage Ritual (kneel candle summon -> ignite gesture -> floating cross-legged meditation)
    if (this.ritualBlend > 0.01) {
      const rb = this.ritualBlend;
      const rt = this.ritualElapsed;
      if (this.ritualPhase === 'kneel-summon') {
        const weave = Math.sin(rt * 3.8);
        const pulse = Math.cos(rt * 2.9);
        pPosX = THREE.MathUtils.lerp(pPosX, 0, rb);
        pPosY = THREE.MathUtils.lerp(pPosY, 0.56, rb);
        pRotX = THREE.MathUtils.lerp(pRotX, -0.05, rb);
        pRotY = THREE.MathUtils.lerp(pRotY, weave * 0.08, rb);
        pRotZ = THREE.MathUtils.lerp(pRotZ, 0, rb);
        chestX = THREE.MathUtils.lerp(chestX, -0.1, rb);
        chestY = THREE.MathUtils.lerp(chestY, weave * 0.16, rb);
        headX = THREE.MathUtils.lerp(headX, -0.08, rb);

        uLegLX = THREE.MathUtils.lerp(uLegLX, 0.88, rb);
        uLegLY = THREE.MathUtils.lerp(uLegLY, 0.14, rb);
        uLegLZ = THREE.MathUtils.lerp(uLegLZ, -0.1, rb);
        lLegLX = THREE.MathUtils.lerp(lLegLX, -1.58, rb);
        footLX = THREE.MathUtils.lerp(footLX, -0.34, rb);

        uLegRX = THREE.MathUtils.lerp(uLegRX, 0.88, rb);
        uLegRY = THREE.MathUtils.lerp(uLegRY, -0.14, rb);
        uLegRZ = THREE.MathUtils.lerp(uLegRZ, 0.1, rb);
        lLegRX = THREE.MathUtils.lerp(lLegRX, -1.58, rb);
        footRX = THREE.MathUtils.lerp(footRX, -0.34, rb);

        uArmLX = THREE.MathUtils.lerp(uArmLX, 0.92 + weave * 0.18, rb);
        uArmLY = THREE.MathUtils.lerp(uArmLY, -0.14, rb);
        uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.44 - pulse * 0.18, rb);
        lArmLX = THREE.MathUtils.lerp(lArmLX, 0.54 + pulse * 0.12, rb);
        leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.46, rb);

        uArmRX = THREE.MathUtils.lerp(uArmRX, 0.92 - weave * 0.18, rb);
        uArmRY = THREE.MathUtils.lerp(uArmRY, 0.14, rb);
        uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.44 - pulse * 0.18, rb);
        lArmRX = THREE.MathUtils.lerp(lArmRX, 0.54 - pulse * 0.12, rb);
        rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.46, rb);
      } else if (this.ritualPhase === 'ignite-gesture') {
        const gp = THREE.MathUtils.clamp(rt / 0.55, 0, 1);
        const rise = smoothstep(0.0, 0.72, gp);
        const snap = Math.sin(gp * Math.PI);
        pPosX = THREE.MathUtils.lerp(pPosX, 0, rb);
        pPosY = THREE.MathUtils.lerp(pPosY, THREE.MathUtils.lerp(0.56, 0.96, rise), rb);
        pRotX = THREE.MathUtils.lerp(pRotX, 0, rb);
        pRotY = THREE.MathUtils.lerp(pRotY, 0, rb);
        pRotZ = THREE.MathUtils.lerp(pRotZ, 0, rb);
        chestX = THREE.MathUtils.lerp(chestX, 0.08 * snap, rb);
        headX = THREE.MathUtils.lerp(headX, 0.14 * snap, rb);

        uLegLX = THREE.MathUtils.lerp(uLegLX, THREE.MathUtils.lerp(0.88, 1.18, rise), rb);
        uLegLY = THREE.MathUtils.lerp(uLegLY, THREE.MathUtils.lerp(0.14, 0.52, rise), rb);
        uLegLZ = THREE.MathUtils.lerp(uLegLZ, THREE.MathUtils.lerp(-0.1, -0.78, rise), rb);
        lLegLX = THREE.MathUtils.lerp(lLegLX, -1.6, rb);
        lLegLZ = THREE.MathUtils.lerp(lLegLZ, 0.28 * rise, rb);
        footLX = THREE.MathUtils.lerp(footLX, -0.25, rb);

        uLegRX = THREE.MathUtils.lerp(uLegRX, THREE.MathUtils.lerp(0.88, 1.12, rise), rb);
        uLegRY = THREE.MathUtils.lerp(uLegRY, THREE.MathUtils.lerp(-0.14, -0.52, rise), rb);
        uLegRZ = THREE.MathUtils.lerp(uLegRZ, THREE.MathUtils.lerp(0.1, 0.78, rise), rb);
        lLegRX = THREE.MathUtils.lerp(lLegRX, -1.58, rb);
        lLegRZ = THREE.MathUtils.lerp(lLegRZ, -0.28 * rise, rb);
        footRX = THREE.MathUtils.lerp(footRX, -0.25, rb);

        uArmLX = THREE.MathUtils.lerp(uArmLX, 1.1 + snap * 0.75, rb);
        uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.55 - snap * 0.3, rb);
        lArmLX = THREE.MathUtils.lerp(lArmLX, 0.42, rb);
        leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.62, rb);

        uArmRX = THREE.MathUtils.lerp(uArmRX, 1.1 + snap * 0.75, rb);
        uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.55 + snap * 0.3, rb);
        lArmRX = THREE.MathUtils.lerp(lArmRX, 0.42, rb);
        rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.62, rb);
      } else {
        // 'meditate': Floating cross-legged meditation pose with hands resting gracefully on knees
        const floatBob = Math.sin(this.idleTime * 1.95) * 0.085;
        const breathe = Math.sin(this.idleTime * 2.1) * 0.02;
        pPosX = THREE.MathUtils.lerp(pPosX, 0, rb);
        pPosY = THREE.MathUtils.lerp(pPosY, 1.08 + floatBob, rb);
        pRotX = THREE.MathUtils.lerp(pRotX, 0, rb);
        pRotY = THREE.MathUtils.lerp(pRotY, 0, rb);
        pRotZ = THREE.MathUtils.lerp(pRotZ, 0, rb);
        waistY = THREE.MathUtils.lerp(waistY, 0, rb);
        chestX = THREE.MathUtils.lerp(chestX, 0.02 + breathe * 0.5, rb);
        chestY = THREE.MathUtils.lerp(chestY, 0, rb);
        chestZ = THREE.MathUtils.lerp(chestZ, 0, rb);
        headX = THREE.MathUtils.lerp(headX, -0.04 - breathe * 0.3, rb);
        headY = THREE.MathUtils.lerp(headY, 0, rb);
        headZ = THREE.MathUtils.lerp(headZ, 0, rb);

        uLegLX = THREE.MathUtils.lerp(uLegLX, 1.18, rb);
        uLegLY = THREE.MathUtils.lerp(uLegLY, 0.52, rb);
        uLegLZ = THREE.MathUtils.lerp(uLegLZ, -0.78, rb);
        lLegLX = THREE.MathUtils.lerp(lLegLX, -1.62, rb);
        lLegLZ = THREE.MathUtils.lerp(lLegLZ, 0.28, rb);
        footLX = THREE.MathUtils.lerp(footLX, -0.25, rb);

        uLegRX = THREE.MathUtils.lerp(uLegRX, 1.12, rb);
        uLegRY = THREE.MathUtils.lerp(uLegRY, -0.52, rb);
        uLegRZ = THREE.MathUtils.lerp(uLegRZ, 0.78, rb);
        lLegRX = THREE.MathUtils.lerp(lLegRX, -1.58, rb);
        lLegRZ = THREE.MathUtils.lerp(lLegRZ, -0.28, rb);
        footRX = THREE.MathUtils.lerp(footRX, -0.25, rb);

        uArmLX = THREE.MathUtils.lerp(uArmLX, 0.42 + breathe, rb);
        uArmLY = THREE.MathUtils.lerp(uArmLY, 0.14, rb);
        uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.24, rb);
        lArmLX = THREE.MathUtils.lerp(lArmLX, 0.58 - breathe, rb);
        leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.38, rb);
        leftHandRotZ = THREE.MathUtils.lerp(leftHandRotZ, -0.14, rb);

        uArmRX = THREE.MathUtils.lerp(uArmRX, 0.42 + breathe, rb);
        uArmRY = THREE.MathUtils.lerp(uArmRY, -0.14, rb);
        uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.24, rb);
        lArmRX = THREE.MathUtils.lerp(lArmRX, 0.58 - breathe, rb);
        rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.38, rb);
        rightHandRotZ = THREE.MathUtils.lerp(rightHandRotZ, 0.14, rb);
      }
    }

    // 8a-ext17: Mystique Inverted Spinning Dual-Pistol Barrage (launch -> mid-jump flip -> spin & shoot downward -> unflip land)
    if (this.mystiqueSpinBlend > 0.01) {
      const sb = this.mystiqueSpinBlend;
      const u = THREE.MathUtils.clamp(this.mystiqueSpinTime / 2.0, 0, 1);
      const flipIn = smoothstep(0.08, 0.24, u);
      const flipOut = smoothstep(0.79, 0.96, u);
      const flipAngle = (flipIn + flipOut) * Math.PI;
      const shootEnv = smoothstep(0.18, 0.28, u) * (1 - smoothstep(0.76, 0.86, u));
      const tuckEnv = Math.sin(u * Math.PI);
      const recoilAlt = Math.sin(this.mystiqueSpinTime * 42.0);

      pPosX = THREE.MathUtils.lerp(pPosX, 0, sb);
      pPosY = THREE.MathUtils.lerp(pPosY, 1.06 + 0.22 * shootEnv, sb);
      pRotX = THREE.MathUtils.lerp(pRotX, flipAngle, sb);
      pRotY = THREE.MathUtils.lerp(pRotY, 0, sb);
      pRotZ = THREE.MathUtils.lerp(pRotZ, 0, sb);
      waistY = THREE.MathUtils.lerp(waistY, 0, sb);
      chestX = THREE.MathUtils.lerp(chestX, -0.14 * shootEnv - 0.16 * (1 - shootEnv) * tuckEnv, sb);
      chestY = THREE.MathUtils.lerp(chestY, 0, sb);
      chestZ = THREE.MathUtils.lerp(chestZ, 0, sb);
      headX = THREE.MathUtils.lerp(headX, 0.22 * shootEnv, sb);

      // Tucked acrobatic legs while flipping & spinning, opening cleanly for landing
      const legTuck = Math.max(shootEnv, tuckEnv * 0.7);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.44 * legTuck, sb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.86 * legTuck, sb);
      uLegLZ = THREE.MathUtils.lerp(uLegLZ, -0.16 * shootEnv, sb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, 0.26 * legTuck, sb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.72 * legTuck, sb);
      uLegRZ = THREE.MathUtils.lerp(uLegRZ, 0.16 * shootEnv, sb);

      // Arms draw pistols smoothly as she flips upside-down, then return naturally on unflip
      const armPitch = THREE.MathUtils.lerp(0.65, 2.52 + recoilAlt * 0.14, shootEnv);
      const armSplay = THREE.MathUtils.lerp(0.42, 0.34, shootEnv);
      const elbowBend = THREE.MathUtils.lerp(0.55, 0.16, shootEnv);
      uArmLX = THREE.MathUtils.lerp(uArmLX, armPitch, sb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -armSplay, sb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, elbowBend, sb);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.2 * shootEnv, sb);

      uArmRX = THREE.MathUtils.lerp(uArmRX, THREE.MathUtils.lerp(0.65, 2.52 - recoilAlt * 0.14, shootEnv), sb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, armSplay, sb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, elbowBend, sb);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.2 * shootEnv, sb);
    }

    // 8a-ext18: Mystique Chain-Kick Latch behind target (clinging acrobatically before kick)
    if (this.mystiqueChainLatchBlend > 0.01) {
      const lb = this.mystiqueChainLatchBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 1.04, lb);
      chestX = THREE.MathUtils.lerp(chestX, -0.24, lb);
      headX = THREE.MathUtils.lerp(headX, 0.18, lb);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.72, lb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -1.25, lb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, -0.38, lb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -1.18, lb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.38, lb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.18, lb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.65, lb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.24, lb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.24, lb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.78, lb);
    }

    // 8a-ext19: Black Widow Grapple Zip Pose (right arm anchored to cable forward, sleek aerial tuck)
    if (this.widowGrappleZipBlend > 0.01) {
      const gb = this.widowGrappleZipBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 1.04, gb);
      pRotX = THREE.MathUtils.lerp(pRotX, -0.58, gb);
      chestX = THREE.MathUtils.lerp(chestX, -0.2, gb);
      headX = THREE.MathUtils.lerp(headX, 0.45, gb);
      uLegLX = THREE.MathUtils.lerp(uLegLX, -0.35, gb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.45, gb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, 0.28, gb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.88, gb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 2.28, gb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.08, gb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.08, gb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, -0.52, gb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.38, gb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.36, gb);
    }

    // 8a-ext20: Black Widow Toxic Gas Acrobatic Leap & Inverted Flip (clean 360deg somersault releasing 3 canisters)
    if (this.widowGasFlipBlend > 0.01) {
      const fb = this.widowGasFlipBlend;
      const u = THREE.MathUtils.clamp(this.widowGasFlipTime / 1.08, 0, 1);
      // Smooth full inverted somersault (-2*PI) reaching upside-down at u=0.5
      const flipAngle = -smoothstep(0.06, 0.94, u) * Math.PI * 2;
      const tuck = Math.sin(u * Math.PI);
      const dropSwing = Math.sin(u * Math.PI * 3) * 0.28 * tuck;
      pPosY = THREE.MathUtils.lerp(pPosY, 1.06, fb);
      pRotX = THREE.MathUtils.lerp(pRotX, flipAngle, fb);
      chestX = THREE.MathUtils.lerp(chestX, 0.22 * tuck, fb);
      headX = THREE.MathUtils.lerp(headX, 0.18 * tuck, fb);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.64 * tuck, fb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -1.08 * tuck, fb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, 0.48 * tuck, fb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.96 * tuck, fb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.05 * tuck - dropSwing, fb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.45 * tuck, fb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.35 * tuck, fb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.05 * tuck + dropSwing, fb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.45 * tuck, fb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.35 * tuck, fb);
    }

    // 8a-ext21: Black Widow Taser Shock Aim Stance (1 arm raised straight forward, ready to shock)
    if (this.widowTaserAimBlend > 0.01) {
      const tb = this.widowTaserAimBlend;
      const breathe = Math.sin(this.idleTime * 4.2) * 0.03;
      chestY = THREE.MathUtils.lerp(chestY, 0.18, tb);
      chestX = THREE.MathUtils.lerp(chestX, -0.08, tb);
      headY = THREE.MathUtils.lerp(headY, -0.14, tb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.56 + breathe, tb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.05, tb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.08, tb);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.04, tb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.25, tb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.26, tb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.62, tb);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.14, tb);
      uLegRX = THREE.MathUtils.lerp(uLegRX, -0.16, tb);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.2, tb);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.18, tb);
    }

    // 8a-ext22: Black Widow Dual Orange Pistols (usable while moving, BOTH arms raised forward & alternating recoil)
    if (this.widowDualPistolsBlend > 0.01) {
      const db = this.widowDualPistolsBlend;
      const recEnv = Math.sin((this.widowDualRecoilTimer / 0.16) * Math.PI);
      const rKick = this.widowDualRecoilSide === 'right' && this.widowDualRecoilTimer > 0 ? recEnv * 0.26 : 0;
      const lKick = this.widowDualRecoilSide === 'left' && this.widowDualRecoilTimer > 0 ? recEnv * 0.26 : 0;
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.54 + rKick, db);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.08, db);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.12 + rKick * 0.45, db);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.06 + rKick * 0.6, db);

      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.54 + lKick, db);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.08, db);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.12 + lKick * 0.45, db);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.06 + lKick * 0.6, db);
      chestX = THREE.MathUtils.lerp(chestX, -0.08, db);
    }

    // 8b. Crossfaded Casting Pose Overlay (zero abrupt cuts when chaining or interrupting casts)
    if (this.castKind) {
      const bp = this.basePoseScratch;
      bp.pPosX = pPosX;
      bp.pPosY = pPosY;
      bp.pRotX = pRotX;
      bp.pRotY = pRotY;
      bp.pRotZ = pRotZ;
      bp.waistY = waistY;
      bp.chestX = chestX;
      bp.chestY = chestY;
      bp.chestZ = chestZ;
      bp.headX = headX;
      bp.headY = headY;
      bp.headZ = headZ;
      bp.uLegLX = uLegLX;
      bp.uLegLY = uLegLY;
      bp.uLegLZ = uLegLZ;
      bp.lLegLX = lLegLX;
      bp.lLegLZ = lLegLZ;
      bp.footLX = footLX;
      bp.uLegRX = uLegRX;
      bp.uLegRY = uLegRY;
      bp.uLegRZ = uLegRZ;
      bp.lLegRX = lLegRX;
      bp.lLegRZ = lLegRZ;
      bp.footRX = footRX;
      bp.uArmLX = uArmLX;
      bp.uArmLY = uArmLY;
      bp.uArmLZ = uArmLZ;
      bp.lArmLX = lArmLX;
      bp.leftHandRotX = leftHandRotX;
      bp.leftHandRotZ = leftHandRotZ;
      bp.uArmRX = uArmRX;
      bp.uArmRY = uArmRY;
      bp.uArmRZ = uArmRZ;
      bp.lArmRX = lArmRX;
      bp.rightHandRotX = rightHandRotX;
      bp.rightHandRotZ = rightHandRotZ;

      const inPose = this.inPoseScratch;
      copyJointPose(inPose, bp);
      this.applyCastOverlay(this.castKind, this.castElapsed, this.castDuration, inPose);

      if (this.outgoingCastKind) {
        const outPose = this.outPoseScratch;
        copyJointPose(outPose, bp);
        this.applyCastOverlay(
          this.outgoingCastKind,
          this.outgoingCastElapsed,
          this.outgoingCastDuration,
          outPose,
        );
        const cf = smoothstep(0, 1, this.castBlendElapsed / Math.max(this.castBlendDuration, 0.01));
        lerpJointPose(inPose, outPose, inPose, cf);
      }

      pPosX = inPose.pPosX;
      pPosY = inPose.pPosY;
      pRotX = inPose.pRotX;
      pRotY = inPose.pRotY;
      pRotZ = inPose.pRotZ;
      waistY = inPose.waistY;
      chestX = inPose.chestX;
      chestY = inPose.chestY;
      chestZ = inPose.chestZ;
      headX = inPose.headX;
      headY = inPose.headY;
      headZ = inPose.headZ;
      uLegLX = inPose.uLegLX;
      uLegLY = inPose.uLegLY;
      uLegLZ = inPose.uLegLZ;
      lLegLX = inPose.lLegLX;
      lLegLZ = inPose.lLegLZ;
      footLX = inPose.footLX;
      uLegRX = inPose.uLegRX;
      uLegRY = inPose.uLegRY;
      uLegRZ = inPose.uLegRZ;
      lLegRX = inPose.lLegRX;
      lLegRZ = inPose.lLegRZ;
      footRX = inPose.footRX;
      uArmLX = inPose.uArmLX;
      uArmLY = inPose.uArmLY;
      uArmLZ = inPose.uArmLZ;
      lArmLX = inPose.lArmLX;
      leftHandRotX = inPose.leftHandRotX;
      leftHandRotZ = inPose.leftHandRotZ;
      uArmRX = inPose.uArmRX;
      uArmRY = inPose.uArmRY;
      uArmRZ = inPose.uArmRZ;
      lArmRX = inPose.lArmRX;
      rightHandRotX = inPose.rightHandRotX;
      rightHandRotZ = inPose.rightHandRotZ;
    }

    // 8c. Pain Infliction Channeling Pose
    if (this.painChannelBlend > 0.01) {
      const pb = this.painChannelBlend;
      const tremor = Math.sin(this.idleTime * 14) * 0.03 * pb;
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.32 + tremor, pb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.16, pb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.24, pb);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.85 - tremor, pb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.32, pb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.42, pb);
      chestX = THREE.MathUtils.lerp(chestX, -0.06, pb);
    }

    // 8d. NPC Headache Reaction (clutching head & trembling in pain during Telepathic Wave)
    if (this.headacheBlend > 0.01) {
      const hb = this.headacheBlend;
      const shake = Math.sin(this.idleTime * 28) * 0.12 * hb;
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.62, hb);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.52, hb);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 1.75, hb);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.62, hb);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.52, hb);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 1.75, hb);
      headX = THREE.MathUtils.lerp(headX, -0.32, hb);
      headY += shake;
      headZ += Math.cos(this.idleTime * 23) * 0.09 * hb;
      chestX = THREE.MathUtils.lerp(chestX, -0.22, hb);
    }

    // 8e. Lifeless Slumped Target Pose during Ancient One's Astral Extraction
    if (this.astralLimpBlend > 0.01) {
      const al = this.astralLimpBlend;
      pPosY = THREE.MathUtils.lerp(pPosY, 0.78, al);
      pRotX = THREE.MathUtils.lerp(pRotX, 0.14, al);
      chestX = THREE.MathUtils.lerp(chestX, -0.36, al);
      headX = THREE.MathUtils.lerp(headX, -0.44, al);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.18, al);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.18, al);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.06, al);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.06, al);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.12, al);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.12, al);
      uLegLX = THREE.MathUtils.lerp(uLegLX, 0.24, al);
      lLegLX = THREE.MathUtils.lerp(lLegLX, -0.46, al);
      uLegRX = THREE.MathUtils.lerp(uLegRX, 0.16, al);
      lLegRX = THREE.MathUtils.lerp(lLegRX, -0.34, al);
    }

    // 8f. Agatha Drain Victim Pose (faces Agatha, leans forward, extends both arms forward)
    if (this.agathaDrainVictimBlend > 0.01) {
      const dv = this.agathaDrainVictimBlend;
      const strain = Math.sin(this.idleTime * 20) * 0.045 * dv;
      chestX = THREE.MathUtils.lerp(chestX, -0.36, dv);
      headX = THREE.MathUtils.lerp(headX, 0.18, dv);
      headY += strain * 0.6;
      uArmLX = THREE.MathUtils.lerp(uArmLX, 1.46 + strain, dv);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.46 - strain, dv);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, -0.18, dv);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.18, dv);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.14, dv);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.14, dv);
      leftHandRotX = THREE.MathUtils.lerp(leftHandRotX, -0.35, dv);
      rightHandRotX = THREE.MathUtils.lerp(rightHandRotX, -0.35, dv);
    }

    // 8f-2. Vampire Power Absorption Victim Pose (faces Vampire eye-to-eye while gripped by the neck)
    if (this.vampireVictimBlend > 0.01) {
      const vv = this.vampireVictimBlend;
      const strain = Math.sin(this.idleTime * 16) * 0.02 * vv;
      chestX = THREE.MathUtils.lerp(chestX, -0.04, vv);
      chestY = THREE.MathUtils.lerp(chestY, 0, vv);
      headX = THREE.MathUtils.lerp(headX, 0.03, vv);
      headY = THREE.MathUtils.lerp(headY, strain, vv);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.85, vv);
      uArmRX = THREE.MathUtils.lerp(uArmRX, 0.85, vv);
      uArmLZ = THREE.MathUtils.lerp(uArmLZ, 0.16, vv);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, -0.16, vv);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.95, vv);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.95, vv);
    }

    // 8g. Bandit steady pistol aiming pose (blends cleanly under npc-pistol-shoot recoil)
    if (this.npcPistolAimBlend > 0.01) {
      const ab = this.npcPistolAimBlend;
      uArmRX = THREE.MathUtils.lerp(uArmRX, 1.52, ab);
      uArmRZ = THREE.MathUtils.lerp(uArmRZ, 0.04, ab);
      lArmRX = THREE.MathUtils.lerp(lArmRX, 0.08, ab);
      uArmLX = THREE.MathUtils.lerp(uArmLX, 0.65, ab * 0.7);
      lArmLX = THREE.MathUtils.lerp(lArmLX, 0.85, ab * 0.7);
      chestY += 0.12 * ab;
    }

    // 9. Additive Directional Hit Reaction (organic target/NPC recoil with knee buckle & whip recovery)
    if (this.hitTimer > 0) {
      const t = this.hitTimer / this.hitDuration;
      const snap = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const whip = snap * (0.65 + 0.35 * t);
      pPosY -= 0.055 * whip;
      chestX += this.hitLocalFwd * 0.56 * whip;
      chestY += -this.hitLocalRight * 0.34 * whip;
      chestZ += -this.hitLocalRight * 0.44 * whip;
      waistY += this.hitLocalRight * 0.18 * whip;
      headX += -this.hitLocalFwd * 0.42 * snap;
      headZ += this.hitLocalRight * 0.34 * snap;
      lLegLX -= 0.26 * whip;
      lLegRX -= 0.22 * whip;
      uLegLX += 0.14 * whip;
      uLegRX += 0.1 * whip;
      uArmLX += 0.52 * whip;
      uArmRX += 0.52 * whip;
      uArmLZ -= 0.4 * whip;
      uArmRZ += 0.4 * whip;
      lArmLX += 0.24 * whip;
      lArmRX += 0.24 * whip;
    }

    // 10. Smooth final articulated joint pose across abrupt transitions
    const sp = this.smoothPose;
    const isMultiTurnFlip =
      this.widowGasFlipBlend > 0.05 || this.mystiqueSpinBlend > 0.05;
    if (!this.smoothPoseInitialized) {
      this.smoothPoseInitialized = true;
      sp.pPosX = pPosX;
      sp.pPosY = pPosY;
      sp.pRotX = pRotX;
      sp.pRotY = pRotY;
      sp.pRotZ = pRotZ;
      sp.waistY = waistY;
      sp.chestX = chestX;
      sp.chestY = chestY;
      sp.chestZ = chestZ;
      sp.headX = headX;
      sp.headY = headY;
      sp.headZ = headZ;
      sp.uLegLX = uLegLX;
      sp.uLegLY = uLegLY;
      sp.uLegLZ = uLegLZ;
      sp.lLegLX = lLegLX;
      sp.lLegLZ = lLegLZ;
      sp.footLX = footLX;
      sp.uLegRX = uLegRX;
      sp.uLegRY = uLegRY;
      sp.uLegRZ = uLegRZ;
      sp.lLegRX = lLegRX;
      sp.lLegRZ = lLegRZ;
      sp.footRX = footRX;
      sp.uArmLX = uArmLX;
      sp.uArmLY = uArmLY;
      sp.uArmLZ = uArmLZ;
      sp.lArmLX = lArmLX;
      sp.leftHandRotX = leftHandRotX;
      sp.leftHandRotZ = leftHandRotZ;
      sp.uArmRX = uArmRX;
      sp.uArmRY = uArmRY;
      sp.uArmRZ = uArmRZ;
      sp.lArmRX = lArmRX;
      sp.rightHandRotX = rightHandRotX;
      sp.rightHandRotZ = rightHandRotZ;
    } else {
      const kCore = 24;
      const kLimb = 24;
      sp.pPosX = THREE.MathUtils.damp(sp.pPosX, pPosX, kCore, safeDt);
      sp.pPosY = THREE.MathUtils.damp(sp.pPosY, pPosY, kCore, safeDt);
      sp.pRotX = isMultiTurnFlip
        ? THREE.MathUtils.damp(sp.pRotX, pRotX, 32, safeDt)
        : dampAngle(sp.pRotX, pRotX, kCore, safeDt);
      sp.pRotY = isMultiTurnFlip
        ? THREE.MathUtils.damp(sp.pRotY, pRotY, 32, safeDt)
        : dampAngle(sp.pRotY, pRotY, kCore, safeDt);
      sp.pRotZ = THREE.MathUtils.damp(sp.pRotZ, pRotZ, kCore, safeDt);
      sp.waistY = THREE.MathUtils.damp(sp.waistY, waistY, kCore, safeDt);
      sp.chestX = THREE.MathUtils.damp(sp.chestX, chestX, kCore, safeDt);
      sp.chestY = THREE.MathUtils.damp(sp.chestY, chestY, kCore, safeDt);
      sp.chestZ = THREE.MathUtils.damp(sp.chestZ, chestZ, kCore, safeDt);
      sp.headX = THREE.MathUtils.damp(sp.headX, headX, kLimb, safeDt);
      sp.headY = THREE.MathUtils.damp(sp.headY, headY, kLimb, safeDt);
      sp.headZ = THREE.MathUtils.damp(sp.headZ, headZ, kLimb, safeDt);

      sp.uLegLX = THREE.MathUtils.damp(sp.uLegLX, uLegLX, kLimb, safeDt);
      sp.uLegLY = THREE.MathUtils.damp(sp.uLegLY, uLegLY, kLimb, safeDt);
      sp.uLegLZ = THREE.MathUtils.damp(sp.uLegLZ, uLegLZ, kLimb, safeDt);
      sp.lLegLX = THREE.MathUtils.damp(sp.lLegLX, lLegLX, kLimb, safeDt);
      sp.lLegLZ = THREE.MathUtils.damp(sp.lLegLZ, lLegLZ, kLimb, safeDt);
      sp.footLX = THREE.MathUtils.damp(sp.footLX, footLX, kLimb, safeDt);

      sp.uLegRX = THREE.MathUtils.damp(sp.uLegRX, uLegRX, kLimb, safeDt);
      sp.uLegRY = THREE.MathUtils.damp(sp.uLegRY, uLegRY, kLimb, safeDt);
      sp.uLegRZ = THREE.MathUtils.damp(sp.uLegRZ, uLegRZ, kLimb, safeDt);
      sp.lLegRX = THREE.MathUtils.damp(sp.lLegRX, lLegRX, kLimb, safeDt);
      sp.lLegRZ = THREE.MathUtils.damp(sp.lLegRZ, lLegRZ, kLimb, safeDt);
      sp.footRX = THREE.MathUtils.damp(sp.footRX, footRX, kLimb, safeDt);

      sp.uArmLX = THREE.MathUtils.damp(sp.uArmLX, uArmLX, kLimb, safeDt);
      sp.uArmLY = THREE.MathUtils.damp(sp.uArmLY, uArmLY, kLimb, safeDt);
      sp.uArmLZ = THREE.MathUtils.damp(sp.uArmLZ, uArmLZ, kLimb, safeDt);
      sp.lArmLX = THREE.MathUtils.damp(sp.lArmLX, lArmLX, kLimb, safeDt);
      sp.leftHandRotX = THREE.MathUtils.damp(sp.leftHandRotX, leftHandRotX, kLimb, safeDt);
      sp.leftHandRotZ = THREE.MathUtils.damp(sp.leftHandRotZ, leftHandRotZ, kLimb, safeDt);

      sp.uArmRX = THREE.MathUtils.damp(sp.uArmRX, uArmRX, kLimb, safeDt);
      sp.uArmRY = THREE.MathUtils.damp(sp.uArmRY, uArmRY, kLimb, safeDt);
      sp.uArmRZ = THREE.MathUtils.damp(sp.uArmRZ, uArmRZ, kLimb, safeDt);
      sp.lArmRX = THREE.MathUtils.damp(sp.lArmRX, lArmRX, kLimb, safeDt);
      sp.rightHandRotX = THREE.MathUtils.damp(sp.rightHandRotX, rightHandRotX, kLimb, safeDt);
      sp.rightHandRotZ = THREE.MathUtils.damp(sp.rightHandRotZ, rightHandRotZ, kLimb, safeDt);
    }

    // Apply all joint rotations & pivots
    rig.pelvis.position.set(sp.pPosX, sp.pPosY, 0);
    rig.pelvis.rotation.set(sp.pRotX, sp.pRotY, sp.pRotZ);
    rig.waist.rotation.set(0, sp.waistY, 0);
    rig.chest.rotation.set(sp.chestX, sp.chestY, sp.chestZ);
    rig.head.rotation.set(sp.headX, sp.headY, sp.headZ);

    rig.leftUpperLeg.rotation.set(sp.uLegLX, sp.uLegLY, sp.uLegLZ);
    rig.leftLowerLeg.rotation.set(sp.lLegLX, 0, sp.lLegLZ);
    rig.leftFoot.rotation.set(sp.footLX, 0, 0);

    rig.rightUpperLeg.rotation.set(sp.uLegRX, sp.uLegRY, sp.uLegRZ);
    rig.rightLowerLeg.rotation.set(sp.lLegRX, 0, sp.lLegRZ);
    rig.rightFoot.rotation.set(sp.footRX, 0, 0);

    rig.leftUpperArm.rotation.set(sp.uArmLX, sp.uArmLY, sp.uArmLZ);
    rig.leftLowerArm.rotation.set(sp.lArmLX, 0, 0);
    rig.leftHand.rotation.set(sp.leftHandRotX, 0, sp.leftHandRotZ);

    rig.rightUpperArm.rotation.set(sp.uArmRX, sp.uArmRY, sp.uArmRZ);
    rig.rightLowerArm.rotation.set(sp.lArmRX, 0, 0);
    rig.rightHand.rotation.set(sp.rightHandRotX, 0, sp.rightHandRotZ);

    // Billowing Cape & Doctor Strange Cloak of Levitation (strictly negative X = flows backward +Z, smoothed)
    if (rig.capePivot) {
      const turnVel = THREE.MathUtils.clamp(state.turnVelocity ?? 0, -4.5, 4.5);
      const turnMag = Math.min(Math.abs(turnVel) * 0.08, 0.26);
      const isStrangeCloak = this.archetype === 'doctor-strange';
      const cloakExtra = isStrangeCloak ? this.cloakSurge + turnMag : turnMag * 0.5;
      const backwardWave =
        Math.sin(this.idleTime * (isStrangeCloak ? 3.8 : 2.8)) *
        (0.03 + 0.04 * this.flyBlend + 0.035 * moveActive);
      const fwdTrail = Math.max(0, this.smoothFwd);
      const baseBackFlow =
        (isStrangeCloak ? 0.18 : 0.15) +
        Math.min(this.smoothSpeed, 1.6) * (isStrangeCloak ? 0.26 : 0.2) +
        fwdTrail * 0.08 +
        this.flyBlend * (isStrangeCloak ? 0.34 : 0.26) +
        cloakExtra;

      const torsoPitch = sp.pRotX + sp.chestX;
      const rawCapeX =
        -(baseBackFlow + Math.max(0, torsoPitch) * 0.85) + backwardWave;
      const targetCapePitch = Math.min(-0.14, rawCapeX, -0.15 - torsoPitch);
      const targetCapeRoll = THREE.MathUtils.clamp(
        -this.smoothRight * (isStrangeCloak ? 0.2 : 0.13) -
          turnVel * 0.065 +
          Math.cos(this.idleTime * 2.1) * 0.03,
        -0.32,
        0.32,
      );
      const targetCapeYaw = THREE.MathUtils.clamp(
        -turnVel * 0.055 - this.smoothRight * 0.08,
        -0.24,
        0.24,
      );
      if (!this.capeSmoothed) {
        this.smoothCapeX = targetCapePitch;
        this.smoothCapeY = targetCapeYaw;
        this.smoothCapeZ = targetCapeRoll;
      } else {
        this.smoothCapeX = THREE.MathUtils.damp(this.smoothCapeX, targetCapePitch, 14, safeDt);
        this.smoothCapeY = THREE.MathUtils.damp(this.smoothCapeY, targetCapeYaw, 14, safeDt);
        this.smoothCapeZ = THREE.MathUtils.damp(this.smoothCapeZ, targetCapeRoll, 14, safeDt);
      }
      rig.capePivot.rotation.set(this.smoothCapeX, this.smoothCapeY, this.smoothCapeZ);

      if (rig.capeLowerPivot) {
        const targetLowerX = Math.min(
          -0.06,
          -(
            0.07 +
            Math.min(this.smoothSpeed, 1.5) * 0.12 +
            this.flyBlend * 0.14 +
            Math.sin(this.idleTime * (isStrangeCloak ? 4.2 : 3.2) - 1.1) *
              (0.03 + 0.04 * moveActive + 0.04 * this.flyBlend)
          ),
        );
        const targetLowerZ = THREE.MathUtils.clamp(
          -turnVel * 0.045 -
            this.smoothRight * 0.07 +
            Math.sin(this.idleTime * 2.4 - 0.9) * 0.025,
          -0.22,
          0.22,
        );
        if (!this.capeSmoothed) {
          this.smoothCapeLowerX = targetLowerX;
          this.smoothCapeLowerZ = targetLowerZ;
        } else {
          this.smoothCapeLowerX = THREE.MathUtils.damp(this.smoothCapeLowerX, targetLowerX, 13, safeDt);
          this.smoothCapeLowerZ = THREE.MathUtils.damp(this.smoothCapeLowerZ, targetLowerZ, 13, safeDt);
        }
        rig.capeLowerPivot.rotation.set(this.smoothCapeLowerX, 0, this.smoothCapeLowerZ);
      }
    }

    if (rig.hairBackPivot) {
      const turnVel = THREE.MathUtils.clamp(state.turnVelocity ?? 0, -4.5, 4.5);
      const headBackPitch = Math.max(0, sp.pRotX + sp.chestX + sp.headX);
      const targetHairX = Math.min(
        -0.08,
        -(
          0.08 +
          this.smoothSpeed * 0.14 +
          this.flyBlend * 0.16 +
          headBackPitch * 0.8
        ) +
          Math.sin(this.idleTime * 2.5 - 0.6) * 0.03,
      );
      const targetHairZ = THREE.MathUtils.clamp(
        -this.smoothRight * 0.08 -
          turnVel * 0.03 +
          Math.sin(this.idleTime * 1.9) * 0.025,
        -0.24,
        0.24,
      );
      if (!this.capeSmoothed) {
        this.smoothHairX = targetHairX;
        this.smoothHairZ = targetHairZ;
      } else {
        this.smoothHairX = THREE.MathUtils.damp(this.smoothHairX, targetHairX, 15, safeDt);
        this.smoothHairZ = THREE.MathUtils.damp(this.smoothHairZ, targetHairZ, 15, safeDt);
      }
      rig.hairBackPivot.rotation.set(this.smoothHairX, 0, this.smoothHairZ);
    }

    if (rig.zombieHairGroup) {
      const t = this.idleTime;
      // Keep scalp anchor fixed at (0, 0.43, 0.015) so hair never detaches from the head
      rig.zombieHairGroup.position.set(0, 0.43, 0.015);
      rig.zombieHairGroup.scale.set(1, 1, 1);

      const globalWaveX = Math.sin(t * 1.85) * 0.045;
      const globalWaveZ = Math.cos(t * 1.45) * 0.035;
      rig.zombieHairGroup.rotation.set(
        -0.05 - this.smoothSpeed * 0.07 - this.flyBlend * 0.12 + globalWaveX,
        0,
        globalWaveZ - this.smoothRight * 0.06,
      );

      // Coordinated upward float + independently phased serpentine flow across all 3 tendril joints
      const strands = rig.zombieHairStrands;
      const upwardLift = 0.07 + this.flyBlend * 0.1;
      for (let i = 0; i < strands.length; i++) {
        const s = strands[i];
        const w1 = Math.sin(t * s.speed + s.phase);
        const w2 = Math.cos(t * (s.speed * 1.42) + s.phase * 1.3);
        const w3 = Math.sin(t * (s.speed * 2.05) + s.phase * 0.7);
        const swayAmp = 0.095 * s.amp;

        // Pull outward angles slightly inward/upward smoothly while keeping roots sealed inside scalp
        s.rootPivot.rotation.set(
          s.baseRx + w1 * swayAmp * 0.85 + this.smoothSpeed * 0.12,
          s.baseRy + w2 * swayAmp * 0.55,
          s.baseRz * (1 - upwardLift * 0.25) + w2 * swayAmp * 0.95 - this.smoothRight * 0.06,
        );
        s.midPivot.rotation.set(
          s.midRx + w2 * swayAmp * 1.25 + w1 * 0.04,
          0,
          s.midRz + w3 * swayAmp * 1.35,
        );
        s.tipPivot.rotation.set(
          s.tipRx + w3 * swayAmp * 1.55,
          0,
          s.tipRz + w1 * swayAmp * 1.45,
        );
      }
    }

    if (rig.zombieAuraLayers.length > 0) {
      const t = this.idleTime;
      const pulseSpeed = 2.6 + this.smoothSpeed * 1.4 + this.flyBlend * 1.1;
      for (let i = 0; i < rig.zombieAuraLayers.length; i++) {
        const layer = rig.zombieAuraLayers[i];
        const wave = Math.sin(t * pulseSpeed + layer.phase);
        const shimmer = Math.cos(t * (pulseSpeed * 1.6) + layer.phase * 1.7);
        const scalePulse = 1 + wave * 0.032 + shimmer * 0.015;
        layer.mesh.scale.set(
          layer.baseScale.x * scalePulse,
          layer.baseScale.y * (1 + wave * 0.024),
          layer.baseScale.z * scalePulse,
        );
        layer.mat.opacity = layer.baseOpacity * (0.82 + wave * 0.22 + this.flyBlend * 0.12);
      }
    }

    if (rig.sashPivot) {
      const sashLift =
        0.08 +
        this.smoothSpeed * 0.26 +
        this.flyBlend * 0.32 +
        Math.sin(this.idleTime * 2.9) * (0.05 + 0.06 * moveActive + 0.06 * this.flyBlend);
      const sashSwing =
        0.12 +
        this.smoothSpeed * 0.16 +
        this.flyBlend * 0.18 +
        Math.cos(this.idleTime * 2.4) * 0.045;
      if (!this.capeSmoothed) {
        this.smoothSashX = sashLift;
        this.smoothSashZ = -sashSwing;
      } else {
        this.smoothSashX = THREE.MathUtils.damp(this.smoothSashX, sashLift, 14, safeDt);
        this.smoothSashZ = THREE.MathUtils.damp(this.smoothSashZ, -sashSwing, 14, safeDt);
      }
      rig.sashPivot.rotation.set(this.smoothSashX, 0, this.smoothSashZ);
    }
    this.capeSmoothed = true;

    if (this.mystiqueSpinBlend > 0.05) {
      const spinU = THREE.MathUtils.clamp(this.mystiqueSpinTime / 2.0, 0, 1);
      const spinTurn = Math.PI * 8 * smoothstep(0.14, 0.88, spinU);
      this.smoothSpinX = 0;
      this.smoothSpinY = spinTurn;
    } else if (this.spinningLeapActive) {
      this.smoothSpinX = -this.spinningLeapTime * 10.5;
      this.smoothSpinY = this.spinningLeapTime * 7.5;
    } else if (this.spinDuration > 0) {
      const spVal = THREE.MathUtils.clamp(this.spinElapsed / this.spinDuration, 0, 1);
      const eased = 1 - Math.pow(1 - spVal, 2.4);
      this.smoothSpinX = 0;
      this.smoothSpinY = eased * Math.PI * 2;
    } else {
      // Unwind remainder smoothly back to 0 without snapping on spin termination
      this.smoothSpinX = dampAngle(wrapAngle(this.smoothSpinX), 0, 18, safeDt);
      this.smoothSpinY = dampAngle(wrapAngle(this.smoothSpinY), 0, 18, safeDt);
    }
    rig.bodyPivot.rotation.set(this.smoothSpinX, this.smoothSpinY, 0);

    const sy = 1 + this.squashValue * (1 - this.flyBlend);
    const sxz = 1 / Math.sqrt(Math.max(0.75, sy));
    rig.bodyPivot.scale.set(sxz, sy, sxz);

    if (this.archetype === 'silver-surfer') {
      const targetBoard = isFlying ? 1 : 0;
      const rate = isFlying ? 7.5 : 10.5;
      this.surferBoardProgress = THREE.MathUtils.damp(
        this.surferBoardProgress,
        targetBoard,
        rate,
        safeDt,
      );
      const fwdEff = THREE.MathUtils.clamp(this.smoothFwd / 1.25, -1, 1);
      const rightEff = THREE.MathUtils.clamp(this.smoothRight / 1.15, -1, 1);
      rig.setSurferBoardProgress(
        this.surferBoardProgress,
        -0.28 * rightEff,
        fwdEff >= 0 ? -0.2 * fwdEff : 0.07 * -fwdEff,
      );
    } else if (this.surferBoardProgress > 0) {
      this.surferBoardProgress = 0;
      rig.setSurferBoardProgress(0, 0, 0);
    }
  }

  private applyCastOverlay(
    kind: CastKind,
    elapsed: number,
    duration: number,
    jp: JointPose,
  ): void {
    const p = THREE.MathUtils.clamp(elapsed / Math.max(duration, 0.01), 0, 1);
    // Universal gentle ramp-in / ramp-out envelope prevents frame-0 or end-frame pops
    const env = smoothstep(0, 0.12, p) * (1 - smoothstep(0.84, 1, p));

    switch (kind) {
      case 'bolt-left':
      case 'bolt-right': {
        const isRight = kind === 'bolt-right';
        const s = isRight ? 1 : -1;
        const thrust = smoothstep(0.05, 0.28, p) * (1 - smoothstep(0.62, 1, p));
        const recoil = smoothstep(0.18, 0.42, p) * (1 - smoothstep(0.75, 1, p));
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, -0.34 * s, thrust);
        jp.chestX -= 0.08 * thrust;
        jp.headY = THREE.MathUtils.lerp(jp.headY, 0.22 * s, thrust);
        if (isRight) {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.56 + 0.14 * recoil, thrust);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.14, thrust);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.14, thrust);
          jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, -0.45, thrust);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.42, thrust * 0.7);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.72, thrust * 0.7);
        } else {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.56 + 0.14 * recoil, thrust);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.14, thrust);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.14, thrust);
          jp.leftHandRotX = THREE.MathUtils.lerp(jp.leftHandRotX, -0.45, thrust);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.42, thrust * 0.7);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.72, thrust * 0.7);
        }
        break;
      }

      case 'agatha-bolt-right':
      case 'agatha-bolt-left': {
        const isRight = kind === 'agatha-bolt-right';
        const s = isRight ? 1 : -1;
        const arc = smoothstep(0, 0.24, p) * (1 - smoothstep(0.68, 1, p));
        const wristFlick = smoothstep(0.16, 0.42, p) * (1 - smoothstep(0.75, 1, p));
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, -0.38 * s, arc);
        jp.chestZ = THREE.MathUtils.lerp(jp.chestZ, 0.08 * s, arc);
        jp.headY = THREE.MathUtils.lerp(jp.headY, 0.24 * s, arc);
        if (isRight) {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.48, arc);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.26, arc);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.22 - 0.12 * wristFlick, arc);
          jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, -0.62, wristFlick);
          jp.rightHandRotZ = THREE.MathUtils.lerp(jp.rightHandRotZ, 0.24, wristFlick);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.56, arc * 0.75);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.34, arc * 0.75);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.92, arc * 0.75);
        } else {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.48, arc);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.26, arc);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.22 - 0.12 * wristFlick, arc);
          jp.leftHandRotX = THREE.MathUtils.lerp(jp.leftHandRotX, -0.62, wristFlick);
          jp.leftHandRotZ = THREE.MathUtils.lerp(jp.leftHandRotZ, -0.24, wristFlick);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.56, arc * 0.75);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.34, arc * 0.75);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.92, arc * 0.75);
        }
        break;
      }

      case 'supreme-beam-bolt':
      case 'vision-bolt':
      case 'vision-bolt-small': {
        const heavy = kind !== 'vision-bolt-small';
        const fire = smoothstep(0.06, 0.26, p) * (1 - smoothstep(0.72, 1, p));
        if (kind === 'supreme-beam-bolt') {
          jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.14, fire);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.56, fire);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.56, fire);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.14, fire);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.14, fire);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.16, fire);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.16, fire);
          jp.leftHandRotX = THREE.MathUtils.lerp(jp.leftHandRotX, -0.5, fire);
          jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, -0.5, fire);
        } else {
          // Mind Stone forehead beam: steady, poised hover/stance
          jp.chestX = THREE.MathUtils.lerp(jp.chestX, heavy ? 0.1 : 0.05, fire);
          jp.headX = THREE.MathUtils.lerp(jp.headX, heavy ? -0.1 : -0.05, fire);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.24, fire);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.24, fire);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, heavy ? -0.44 : -0.26, fire);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, heavy ? 0.44 : 0.26, fire);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.32, fire);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.32, fire);
        }
        break;
      }

      case 'teleport': {
        const tuck = smoothstep(0, 0.35, p) * (1 - smoothstep(0.65, 1, p));
        jp.pPosY += 0.12 * tuck;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.24, tuck);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.95, tuck);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.95, tuck);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.38, tuck);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.38, tuck);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.92, tuck);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.92, tuck);
        break;
      }

      case 'implosion': {
        const mix = smoothstep(0.36, 0.56, p);
        const targetArmX = THREE.MathUtils.lerp(1.42, 0.72, mix);
        const targetArmZ = THREE.MathUtils.lerp(-0.08, -0.96, mix);
        const targetElbow = THREE.MathUtils.lerp(0.95, 0.14, mix);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(-0.22, 0.18, mix), env);
        jp.headX = THREE.MathUtils.lerp(jp.headX, THREE.MathUtils.lerp(-0.08, 0.16, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, targetArmX, env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, targetArmX, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, targetArmZ, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, -targetArmZ, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, targetElbow, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, targetElbow, env);
        break;
      }

      case 'revive': {
        // Phase-blended charge -> outward burst without double-overwriting elbows
        const mix = smoothstep(0.42, 0.62, p);
        const targetArmX = THREE.MathUtils.lerp(1.88, 1.38, mix);
        const targetArmZ = THREE.MathUtils.lerp(0.22, -0.92, mix);
        const targetElbow = THREE.MathUtils.lerp(0.95, 0.16, mix);
        jp.pPosY += 0.16 * env;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(-0.14, 0.24, mix), env);
        jp.headX = THREE.MathUtils.lerp(jp.headX, THREE.MathUtils.lerp(-0.12, 0.28, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, targetArmX, env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, targetArmX, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, targetArmZ, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, -targetArmZ, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, targetElbow, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, targetElbow, env);
        break;
      }

      case 'mental-focus':
      case 'diamond-cast': {
        const focus = smoothstep(0, 0.22, p) * (1 - smoothstep(0.74, 1, p));
        if (kind === 'mental-focus') {
          jp.headX = THREE.MathUtils.lerp(jp.headX, -0.06, focus);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.92, focus);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.22, focus);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 1.85, focus);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.92, focus);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.32, focus);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.32, focus);
        } else {
          jp.chestX = THREE.MathUtils.lerp(jp.chestX, 0.14, focus);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.95, focus);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.95, focus);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.68, focus);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.68, focus);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.42, focus);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.42, focus);
        }
        break;
      }

      case 'crown-transform':
      case 'zombie-stone-explosion': {
        const mix = smoothstep(0.45, 0.68, p);
        const armX = THREE.MathUtils.lerp(1.48, 1.92, mix);
        const armZ = THREE.MathUtils.lerp(0.18, -0.82, mix);
        const elbow = THREE.MathUtils.lerp(0.85, 0.18, mix);
        jp.pPosY += 0.22 * env;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(-0.18, 0.26, mix), env);
        jp.headX = THREE.MathUtils.lerp(jp.headX, THREE.MathUtils.lerp(-0.14, 0.34, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, armZ, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, -armZ, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, elbow, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, elbow, env);
        break;
      }

      case 'sword-summon-open': {
        const spread = smoothstep(0.08, 0.38, p) * (1 - smoothstep(0.75, 1, p));
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, 0.14, spread);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.72, spread);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.72, spread);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.88, spread);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.88, spread);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.25, spread);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.25, spread);
        break;
      }

      case 'sword-throw-right':
      case 'sword-throw-left':
      case 'sword-throw': {
        const isLeft = kind === 'sword-throw-left';
        const s = isLeft ? -1 : 1;
        const mix = smoothstep(0.28, 0.56, p);
        const armX = THREE.MathUtils.lerp(2.42, 1.08, mix);
        const elbow = THREE.MathUtils.lerp(0.65, 0.14, mix);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.45, -0.55, mix) * s, env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.12, -0.22, mix), env);
        if (isLeft) {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.22, env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, elbow, env);
        } else {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.22, env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, elbow, env);
        }
        break;
      }

      case 'sword-slash-right':
      case 'sword-slash-left': {
        const isLeft = kind === 'sword-slash-left';
        const s = isLeft ? -1 : 1;
        const mix = smoothstep(0.22, 0.55, p);
        const armX = THREE.MathUtils.lerp(2.15, 0.82, mix);
        const armZ = THREE.MathUtils.lerp(0.68, -0.42, mix) * s;
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.42, -0.58, mix) * s, env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.08, -0.2, mix), env);
        if (isLeft) {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, armZ, env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.22, env);
        } else {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, armZ, env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.22, env);
        }
        break;
      }

      case 'sword-slash-dual': {
        const mix = smoothstep(0.22, 0.56, p);
        const armX = THREE.MathUtils.lerp(2.05, 0.92, mix);
        const armZ = THREE.MathUtils.lerp(-0.72, 0.28, mix);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.12, -0.26, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, armZ, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, -armZ, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.22, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.22, env);
        break;
      }

      case 'green-charge-slam': {
        // Raise right fist overhead, then drive chest & fist downward into floor impact
        const mix = smoothstep(0.42, 0.58, p);
        const slamImpact = smoothstep(0.48, 0.62, p) * (1 - smoothstep(0.84, 1, p));
        jp.pPosY -= slamImpact * 0.16;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.18, -0.36, mix), env);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.24, -0.34, mix), env);
        jp.headX = THREE.MathUtils.lerp(jp.headX, THREE.MathUtils.lerp(0.14, -0.18, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(2.58, 0.62, mix), env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(0.26, 0.14, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(0.64, 0.18, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.45, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.52, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.65, env);
        jp.uLegLX = THREE.MathUtils.lerp(jp.uLegLX, 0.52, slamImpact);
        jp.lLegLX = THREE.MathUtils.lerp(jp.lLegLX, -0.78, slamImpact);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, -0.28, slamImpact);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.45, slamImpact);
        break;
      }

      case 'hero-landing': {
        const drop = (1 - smoothstep(0.18, 0.96, p)) * smoothstep(0, 0.08, p);
        const riseHead = smoothstep(0.28, 0.72, p) * (1 - smoothstep(0.88, 1, p));
        jp.pPosY -= 0.34 * drop;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.42 + 0.18 * riseHead, drop);
        jp.headX = THREE.MathUtils.lerp(jp.headX, -0.14 + 0.28 * riseHead, drop);
        jp.uLegLX = THREE.MathUtils.lerp(jp.uLegLX, 0.92, drop);
        jp.lLegLX = THREE.MathUtils.lerp(jp.lLegLX, -1.32, drop);
        jp.footLX = THREE.MathUtils.lerp(jp.footLX, 0.24, drop);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, -0.46, drop);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.98, drop);
        jp.footRX = THREE.MathUtils.lerp(jp.footRX, -0.28, drop);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.38, drop);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.14, drop);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, -0.52, drop);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.48, drop);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.42, drop);
        break;
      }

      case 'npc-pistol-shoot':
      case 'mystique-gun-shoot': {
        const kick = smoothstep(0, 0.14, p) * (1 - smoothstep(0.26, 0.96, p));
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.54 + 0.28 * kick, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.05, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.08 + 0.22 * kick, env);
        jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, 0.28 * kick, env);
        jp.chestX += 0.08 * kick;
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, 0.12, env);
        break;
      }

      case 'npc-punch-left':
      case 'npc-punch-right': {
        const isRight = kind === 'npc-punch-right';
        const s = isRight ? 1 : -1;
        const mix = smoothstep(0.18, 0.44, p);
        const armX = THREE.MathUtils.lerp(0.62, 1.62, mix);
        const elbow = THREE.MathUtils.lerp(1.22, 0.12, mix);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.32, -0.48, mix) * s, env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.06, -0.18, mix), env);
        if (isRight) {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, elbow, env);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.72, env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 1.25, env);
        } else {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, elbow, env);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.72, env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 1.25, env);
        }
        break;
      }

      case 'magneto-throw-right':
      case 'magneto-throw-left': {
        const isRight = kind === 'magneto-throw-right';
        const s = isRight ? 1 : -1;
        const mix = smoothstep(0.25, 0.54, p);
        const armX = THREE.MathUtils.lerp(1.25, 1.62, mix);
        const elbow = THREE.MathUtils.lerp(0.95, 0.14, mix);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.32, -0.44, mix) * s, env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.1, -0.14, mix), env);
        if (isRight) {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.24, env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, elbow, env);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.62, env);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.32, env);
        } else {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.24, env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, elbow, env);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.62, env);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.32, env);
        }
        break;
      }

      case 'meteor-raise': {
        // Interpolate cleanly between overhead summon and forward hurl (no >3 rad over-rotation)
        const mix = smoothstep(0.66, 0.84, p);
        const armX = THREE.MathUtils.lerp(2.68, 1.48, mix);
        const armZ = THREE.MathUtils.lerp(-0.26, -0.12, mix);
        const elbow = THREE.MathUtils.lerp(0.34, 0.12, mix);
        jp.pPosY += 0.18 * env * (1 - mix * 0.5);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.22, -0.28, mix), env);
        jp.headX = THREE.MathUtils.lerp(jp.headX, THREE.MathUtils.lerp(0.26, -0.1, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, armX, env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, armX, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, armZ, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, -armZ, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, elbow, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, elbow, env);
        break;
      }

      case 'qs-time-slam': {
        const mix = smoothstep(0.38, 0.56, p);
        const slamWave = smoothstep(0.42, 0.6, p) * (1 - smoothstep(0.84, 1, p));
        jp.pPosY -= slamWave * 0.18;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.2, -0.34, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, THREE.MathUtils.lerp(2.28, 0.52, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(2.28, 0.52, mix), env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, THREE.MathUtils.lerp(-0.46, -0.22, mix), env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(0.46, 0.22, mix), env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, THREE.MathUtils.lerp(0.45, 0.2, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(0.45, 0.2, mix), env);
        jp.uLegLX = THREE.MathUtils.lerp(jp.uLegLX, 0.48, slamWave);
        jp.lLegLX = THREE.MathUtils.lerp(jp.lLegLX, -0.78, slamWave);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, -0.28, slamWave);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.45, slamWave);
        break;
      }

      case 'qs-finisher-punch': {
        const mix = smoothstep(0.26, 0.5, p);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.55, -0.68, mix), env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.08, -0.24, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(0.68, 1.68, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(1.45, 0.08, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.56, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 1.18, env);
        break;
      }

      case 'strange-disc-cast': {
        const thrust = smoothstep(0.06, 0.26, p) * (1 - smoothstep(0.7, 1, p));
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, -0.28, thrust);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.54, thrust);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.18, thrust);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.22, thrust);
        jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, -0.52, thrust);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.92, thrust);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.26, thrust);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.65, thrust);
        break;
      }

      case 'strange-shield-cast': {
        // Smooth circular mandala sweep with clean frame-0 ramp-in
        const arcWeight = smoothstep(0, 0.2, p) * (1 - smoothstep(0.76, 1, p));
        const sweep = p * Math.PI * 1.65;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.06, arcWeight);
        jp.uArmLX = THREE.MathUtils.lerp(
          jp.uArmLX,
          1.34 + Math.sin(sweep) * 0.18,
          arcWeight,
        );
        jp.uArmRX = THREE.MathUtils.lerp(
          jp.uArmRX,
          1.34 - Math.sin(sweep) * 0.18,
          arcWeight,
        );
        jp.uArmLZ = THREE.MathUtils.lerp(
          jp.uArmLZ,
          -0.22 - Math.cos(sweep) * 0.16,
          arcWeight,
        );
        jp.uArmRZ = THREE.MathUtils.lerp(
          jp.uArmRZ,
          0.22 + Math.cos(sweep) * 0.16,
          arcWeight,
        );
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.38, arcWeight);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.38, arcWeight);
        break;
      }

      case 'strange-clones-precast':
      case 'strange-clones-cast': {
        const isPre = kind === 'strange-clones-precast';
        const mix = isPre ? smoothstep(0, 0.45, p) : smoothstep(0.3, 0.6, p);
        const armZ = isPre
          ? -0.26 * (1 - mix) - 0.56 * mix
          : THREE.MathUtils.lerp(-0.22, -0.92, mix);
        jp.pPosY += (isPre ? 0.1 : 0.22) * env;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, 0.16, env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, isPre ? 1.24 : 1.56, env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, isPre ? 1.24 : 1.56, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, armZ, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, -armZ, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, isPre ? 0.72 : 0.28, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, isPre ? 0.72 : 0.28, env);
        break;
      }

      case 'ancient-one-extract':
      case 'purgatory-grasp-cast': {
        const push = smoothstep(0.1, 0.35, p) * (1 - smoothstep(0.75, 1, p));
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.14, push);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.5, push);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.5, push);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.18, push);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.18, push);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.22, push);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.22, push);
        jp.leftHandRotX = THREE.MathUtils.lerp(jp.leftHandRotX, -0.48, push);
        jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, -0.48, push);
        break;
      }

      case 'invisible-disc-throw':
      case 'cap-shield-throw':
      case 'thor-mjolnir-throw': {
        const mix = smoothstep(0.24, 0.54, p);
        const isLeft = kind === 'invisible-disc-throw';
        const s = isLeft ? -1 : 1;
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.44, -0.58, mix) * s, env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.1, -0.2, mix), env);
        if (isLeft) {
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, THREE.MathUtils.lerp(2.05, 1.38, mix), env);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, THREE.MathUtils.lerp(-0.78, -0.1, mix), env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, THREE.MathUtils.lerp(0.68, 0.12, mix), env);
        } else {
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(2.05, 1.38, mix), env);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(0.78, 0.1, mix), env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(0.68, 0.12, mix), env);
        }
        break;
      }

      case 'cap-shield-catch':
      case 'thor-mjolnir-catch': {
        const catchSnap = smoothstep(0, 0.22, p) * (1 - smoothstep(0.65, 1, p));
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, 0.24, catchSnap);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.24, catchSnap);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.26, catchSnap);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.85, catchSnap);
        break;
      }

      case 'cap-combo-1':
      case 'widow-punch-1': {
        const mix = smoothstep(0.2, 0.48, p);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.32, -0.48, mix), env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.06, -0.18, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(0.64, 1.62, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(1.32, 0.12, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.72, env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 1.28, env);
        break;
      }

      case 'cap-combo-2':
      case 'widow-punch-2': {
        const mix = smoothstep(0.2, 0.48, p);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(-0.34, 0.52, mix), env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.06, -0.2, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, THREE.MathUtils.lerp(0.64, 1.64, mix), env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, THREE.MathUtils.lerp(1.32, 0.12, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.78, env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 1.22, env);
        break;
      }

      case 'cap-combo-3': {
        const mix = smoothstep(0.24, 0.54, p);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.5, -0.62, mix), env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.1, -0.26, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, THREE.MathUtils.lerp(0.95, 1.56, mix), env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, THREE.MathUtils.lerp(-0.68, 0.28, mix), env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, THREE.MathUtils.lerp(0.85, 0.24, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.46, env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.48, env);
        break;
      }

      case 'mjolnir-combo-1': {
        const mix = smoothstep(0.22, 0.52, p);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(0.45, -0.58, mix), env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.1, -0.2, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(1.72, 1.24, mix), env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(0.82, -0.45, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.24, env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.48, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.48, env);
        break;
      }

      case 'mjolnir-combo-2': {
        const mix = smoothstep(0.22, 0.52, p);
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, THREE.MathUtils.lerp(-0.48, 0.56, mix), env);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.08, -0.22, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(1.38, 1.62, mix), env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(-0.56, 0.85, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.22, env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.44, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.54, env);
        break;
      }

      case 'mjolnir-combo-3': {
        // Interpolate cleanly overhead -> smash forward (prevents >3 rad backward flip)
        const mix = smoothstep(0.28, 0.48, p);
        const smashImpact = smoothstep(0.36, 0.54, p) * (1 - smoothstep(0.82, 1, p));
        jp.pPosY -= smashImpact * 0.14;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.24, -0.36, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(2.68, 0.98, mix), env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(0.32, 0.08, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(0.38, 0.12, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.55, env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.62, env);
        jp.uLegLX = THREE.MathUtils.lerp(jp.uLegLX, 0.42, smashImpact);
        jp.lLegLX = THREE.MathUtils.lerp(jp.lLegLX, -0.68, smashImpact);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, -0.32, smashImpact);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.4, smashImpact);
        break;
      }

      case 'vampire-stomp-dive': {
        const dive = smoothstep(0.06, 0.35, p) * (1 - smoothstep(0.75, 1, p));
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.32, dive);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.32, dive);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.32, dive);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.78, dive);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.78, dive);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, 0.52, dive);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.36, dive);
        jp.uLegLX = THREE.MathUtils.lerp(jp.uLegLX, -0.24, dive);
        jp.lLegLX = THREE.MathUtils.lerp(jp.lLegLX, -0.68, dive);
        break;
      }

      case 'silver-sonic-blast':
      case 'silver-cosmic-blast': {
        const heavy = kind === 'silver-cosmic-blast';
        const fire = smoothstep(0.08, 0.28, p) * (1 - smoothstep(0.72, 1, p));
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, heavy ? 0.14 : -0.08, fire);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.54, fire);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.54, fire);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, heavy ? -0.34 : -0.14, fire);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, heavy ? 0.34 : 0.14, fire);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.16, fire);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.16, fire);
        break;
      }

      case 'storm-lightning-cast':
      case 'storm-ice-create':
      case 'storm-ice-launch': {
        if (kind === 'storm-lightning-cast') {
          const raise = smoothstep(0.06, 0.3, p) * (1 - smoothstep(0.75, 1, p));
          jp.pPosY += 0.22 * raise;
          jp.chestX = THREE.MathUtils.lerp(jp.chestX, 0.2, raise);
          jp.headX = THREE.MathUtils.lerp(jp.headX, 0.26, raise);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 2.52, raise);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 2.52, raise);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.44, raise);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.44, raise);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.24, raise);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.24, raise);
        } else if (kind === 'storm-ice-create') {
          const gather = smoothstep(0.08, 0.35, p) * (1 - smoothstep(0.75, 1, p));
          jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.12, gather);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.24, gather);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.24, gather);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.45, gather);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.45, gather);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.65, gather);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.65, gather);
        } else {
          const mix = smoothstep(0.18, 0.46, p);
          jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.1, -0.22, mix), env);
          jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 1.56, env);
          jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 1.56, env);
          jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.12, env);
          jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.12, env);
          jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.14, env);
          jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.14, env);
        }
        break;
      }

      case 'mystique-morph': {
        const pose = smoothstep(0.08, 0.36, p) * (1 - smoothstep(0.72, 1, p));
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.12, pose);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.85, pose);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, 0.85, pose);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.58, pose);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.58, pose);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 0.65, pose);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.65, pose);
        break;
      }

      case 'mystique-chain-leap': {
        const leap = smoothstep(0.06, 0.28, p) * (1 - smoothstep(0.75, 1, p));
        jp.pPosY += 0.16 * leap;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, -0.28, leap);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, 0.85, leap);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -1.12, leap);
        jp.uLegLX = THREE.MathUtils.lerp(jp.uLegLX, -0.45, leap);
        jp.lLegLX = THREE.MathUtils.lerp(jp.lLegLX, -0.32, leap);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.92, leap);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, -0.42, leap);
        break;
      }

      case 'mystique-chain-kick': {
        // Complete 360° spin so wrapAngle(pRotY) cleanly returns to 0 with zero exit snap
        const kick = smoothstep(0.2, 0.45, p) * (1 - smoothstep(0.72, 1, p));
        jp.pRotY = smoothstep(0.06, 0.72, p) * Math.PI * 2;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, 0.24, kick);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, 1.56, kick);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.1, kick);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.75, kick);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.65, kick);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, -0.36, kick);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.55, kick);
        break;
      }

      case 'widow-grapple-cast':
      case 'widow-taser-fire': {
        const isGrapple = kind === 'widow-grapple-cast';
        const fire = smoothstep(0.06, 0.26, p) * (1 - smoothstep(0.72, 1, p));
        jp.chestY = THREE.MathUtils.lerp(jp.chestY, -0.34, fire);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, isGrapple ? 1.88 : 1.54, fire);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.1, fire);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, 0.14, fire);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.65, fire * 0.75);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, 1.15, fire * 0.75);
        break;
      }

      case 'widow-punch-3': {
        // Complete 360° spinning roundhouse/backfist combo finisher with smooth exit
        const kick = smoothstep(0.22, 0.46, p) * (1 - smoothstep(0.74, 1, p));
        jp.pRotY = smoothstep(0.06, 0.74, p) * Math.PI * 2;
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, 0.22, kick);
        jp.uLegRX = THREE.MathUtils.lerp(jp.uLegRX, 1.52, kick);
        jp.lLegRX = THREE.MathUtils.lerp(jp.lLegRX, -0.12, kick);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, 0.92, kick);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, -0.68, kick);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, -0.4, kick);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, 0.58, kick);
        break;
      }

      case 'agatha-telekinesis-slam': {
        // Double-handed downward throw slamming levitated targets onto the floor
        const mix = smoothstep(0.08, 0.52, p);
        jp.chestX = THREE.MathUtils.lerp(jp.chestX, THREE.MathUtils.lerp(0.14, -0.34, mix), env);
        jp.headX = THREE.MathUtils.lerp(jp.headX, THREE.MathUtils.lerp(0.12, -0.16, mix), env);
        jp.uArmLX = THREE.MathUtils.lerp(jp.uArmLX, THREE.MathUtils.lerp(2.2, 0.48, mix), env);
        jp.uArmRX = THREE.MathUtils.lerp(jp.uArmRX, THREE.MathUtils.lerp(2.2, 0.48, mix), env);
        jp.uArmLZ = THREE.MathUtils.lerp(jp.uArmLZ, THREE.MathUtils.lerp(-0.34, -0.16, mix), env);
        jp.uArmRZ = THREE.MathUtils.lerp(jp.uArmRZ, THREE.MathUtils.lerp(0.34, 0.16, mix), env);
        jp.lArmLX = THREE.MathUtils.lerp(jp.lArmLX, THREE.MathUtils.lerp(0.55, 0.14, mix), env);
        jp.lArmRX = THREE.MathUtils.lerp(jp.lArmRX, THREE.MathUtils.lerp(0.55, 0.14, mix), env);
        jp.leftHandRotX = THREE.MathUtils.lerp(jp.leftHandRotX, -0.45, env);
        jp.rightHandRotX = THREE.MathUtils.lerp(jp.rightHandRotX, -0.45, env);
        break;
      }
    }
  }
}
