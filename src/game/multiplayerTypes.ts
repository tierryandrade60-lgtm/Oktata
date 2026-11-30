import type { MapId } from './maps.ts';
import type { ImpactIntensity } from './impactSystem.ts';

export const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;
export const MIN_ROOM_PLAYERS = 2;
export const MAX_ROOM_PLAYERS = 8;

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export type GameModeKind = 'classic' | 'duel-1v1' | 'team-battle' | 'ffa';
export type TeamSizeOption = 2 | 3 | 4;
export type TeamId = 'A' | 'B' | 'none';
export type MatchPhase = 'waiting' | 'selecting' | 'playing' | 'round-end' | 'match-end';

export interface MatchStateSnapshot {
  mode: GameModeKind;
  teamSize: TeamSizeOption;
  phase: MatchPhase;
  targetKills: number;
  currentRound: number;
  totalRounds: number;
  roundsWonA: number;
  roundsWonB: number;
  killsA: number;
  killsB: number;
  roundKillsA: number;
  roundKillsB: number;
  timeRemainingSec: number;
  waitingNeeded: number;
  winnerTeam: TeamId | null;
  winnerPlayerIds: string[];
  winnerName: string | null;
  rewardCoins: number;
}

export interface MatchEndedEvent {
  mode: GameModeKind;
  winnerTeam: TeamId | null;
  winnerPlayerIds: string[];
  winnerName: string;
  rewardCoins: number;
  roundsWonA: number;
  roundsWonB: number;
  killsA: number;
  killsB: number;
}

export type RemoteShieldKind =
  | 'auto-shield'
  | 'agatha-auto-shield'
  | 'diamond-form'
  | 'mystic-shield'
  | 'forcefield-shield'
  | 'shield-defense'
  | 'agatha-shield'
  | 'magneto-shield'
  | 'silver-absorb'
  | null;

export interface PlayerPublicInfo {
  playerId: string;
  name: string;
  characterId: string;
  skinId: string | null;
  isOwner: boolean;
  team?: TeamId;
  kills: number;
  roundKills?: number;
  deaths?: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  inSelector?: boolean;
  mapId?: MapId;
  stolenAbilityId?: string | null;
  stolenAbilityIds?: string[];
}

export interface RoomSnapshot {
  roomId: string;
  code: string;
  mapId: MapId;
  maxPlayers: number;
  isPrivate: boolean;
  isOfficial?: boolean;
  serverName?: string;
  mapsLocked?: boolean;
  npcProfile?: 'default' | 'bandits-prisoners';
  ownerPlayerId: string;
  npcsRemoved: boolean;
  mode?: GameModeKind;
  teamSize?: TeamSizeOption;
  match?: MatchStateSnapshot;
  players: PlayerPublicInfo[];
}

export interface ServerSummary {
  roomId: string;
  ownerName: string;
  serverName?: string;
  isOfficial?: boolean;
  mapsLocked?: boolean;
  playerCount: number;
  maxPlayers: number;
  isPrivate: boolean;
  mapId: MapId;
  mode?: GameModeKind;
  teamSize?: TeamSizeOption;
  phase?: MatchPhase;
  waitingNeeded?: number;
  createdAtMs: number;
}

export interface PlayerMotionPacket {
  characterId: string;
  skinId: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  localForward: number;
  localRight: number;
  turnVelocity?: number;
  grounded: boolean;
  justJumped?: boolean;
  landImpactSpeed?: number;
  sprinting: boolean;
  flying: boolean;
  superSpeed: boolean;
  hp: number;
  maxHp: number;
  dead: boolean;
  ragdoll: boolean;
  inSelector?: boolean;
  spawnProtected: boolean;
  invulnerable?: boolean;
  phaseImmune?: boolean;
  shieldKind: RemoteShieldKind;
  invisible: boolean;
  darkholdOpen: boolean;
  crownMode: boolean;
  wingsVisible: boolean;
  swordHeld: boolean;
  ritualPhase: string;
  sustainedFlags: number;
  stolenAbilityId?: string | null;
  stolenAbilityIds?: string[];
  disguiseCharacterId?: string | null;
  disguiseSkinId?: string | null;
  disguisePresetKey?: string | null;
  disguiseTag?: string | null;
  targetId?: string | null;
  seq: number;
  clientTimeMs: number;
}

export type SustainedFlagMask = {
  painChannel: number;
  telepathicWave: number;
  metalTornado: number;
  rapidPunch: number;
  headGrip: number;
  mindLaser: number;
  agathaAbsorb: number;
  supremeDrain: number;
  zombieBeam: number;
  vampireAbsorb: number;
  capShieldCharge: number;
  silverAbsorb: number;
  silverDualBeam: number;
  stormTornado: number;
  stormWindBlast: number;
  victimHeadache: number;
  victimAgathaDrain: number;
  mystiqueSpinBarrage: number;
  widowBiteRings: number;
  widowTaserAim: number;
  widowDualPistols: number;
  thorStormChannel: number;
  thorStormBeam: number;
  mindControlBeam: number;
  agathaShield: number;
  agathaTelekinesis: number;
};

export const SUSTAINED_FLAGS: SustainedFlagMask = {
  painChannel: 1 << 0,
  telepathicWave: 1 << 1,
  metalTornado: 1 << 2,
  rapidPunch: 1 << 3,
  headGrip: 1 << 4,
  mindLaser: 1 << 5,
  agathaAbsorb: 1 << 6,
  supremeDrain: 1 << 7,
  zombieBeam: 1 << 8,
  vampireAbsorb: 1 << 9,
  capShieldCharge: 1 << 10,
  silverAbsorb: 1 << 11,
  silverDualBeam: 1 << 12,
  stormTornado: 1 << 13,
  stormWindBlast: 1 << 14,
  victimHeadache: 1 << 15,
  victimAgathaDrain: 1 << 16,
  mystiqueSpinBarrage: 1 << 17,
  widowBiteRings: 1 << 18,
  widowTaserAim: 1 << 19,
  widowDualPistols: 1 << 20,
  thorStormChannel: 1 << 21,
  thorStormBeam: 1 << 22,
  mindControlBeam: 1 << 23,
  agathaShield: 1 << 24,
  agathaTelekinesis: 1 << 25,
};

export type AbilityVfxKind =
  | 'cast'
  | 'bolt'
  | 'explosion'
  | 'shockwave'
  | 'teleport'
  | 'lightning'
  | 'respawn'
  | 'death'
  | 'projectile'
  | 'beam'
  | 'tornado'
  | 'meteor'
  | 'slash'
  | 'shield'
  | 'aura'
  | 'slam'
  | 'ritual'
  | 'grab'
  | 'clones'
  | 'stomp'
  | 'freeze'
  | 'disc'
  | 'spear'
  | 'wind'
  | 'vampire-absorb'
  | 'morph'
  | 'dash';

export interface AbilityVfxPacket {
  playerId?: string;
  mapId?: MapId;
  kind: AbilityVfxKind;
  abilityId?: string;
  characterId?: string;
  skinId?: string | null;
  stage?: string;
  hand?: 'left' | 'right' | 'both';
  targetPlayerId?: string;
  targetId?: string;
  castName?: string;
  castDuration?: number;
  duration?: number;
  scale?: number;
  originX: number;
  originY: number;
  originZ: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  colorHex?: string;
  radius?: number;
}

export interface CombatHitRequest {
  targetPlayerId: string;
  damage: number;
  hitDirX: number;
  hitDirY: number;
  hitDirZ: number;
  ragdollSec?: number;
  knockX?: number;
  knockY?: number;
  knockZ?: number;
  kind?: 'weapon' | 'punch' | 'pistol' | 'ai-ability';
  isBeam?: boolean;
  burnSec?: number;
  burnDps?: number;
  paralyzeSec?: number;
  headacheSec?: number;
  pushOnly?: boolean;
  intensity?: ImpactIntensity;
  clientImpactId?: string;
}

export interface CombatEffectEvent {
  impactId?: string;
  clientImpactId?: string;
  seed?: number;
  serverTimeMs?: number;
  ragdollUntilServerTimeMs?: number;
  intensity?: ImpactIntensity;
  attackerPlayerId: string;
  targetPlayerId: string;
  damage: number;
  serverAppliedDamage?: number;
  remainingHp?: number;
  hitDirX: number;
  hitDirY: number;
  hitDirZ: number;
  ragdollSec: number;
  knockX: number;
  knockY: number;
  knockZ: number;
  kind: 'weapon' | 'punch' | 'pistol' | 'ai-ability';
  isBeam: boolean;
  burnSec: number;
  burnDps: number;
  paralyzeSec: number;
  headacheSec: number;
  pushOnly: boolean;
}

export interface CombatVitalsEvent {
  playerId: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  spawnProtected: boolean;
  shieldKind: RemoteShieldKind;
  shieldRemaining: number;
  silverAbsorbEnergy?: number;
  lastAttackerId?: string | null;
  serverTimeMs: number;
}

export type CombatCrowdControlKind =
  | 'external-control'
  | 'external-pose'
  | 'paralyze'
  | 'mind-control-paralyze'
  | 'pain'
  | 'clones'
  | 'agatha-drain'
  | 'forcefield'
  | 'clear';

export interface CombatCrowdControlPacket {
  attackerPlayerId?: string;
  targetPlayerId: string;
  kind: CombatCrowdControlKind;
  active: boolean;
  durationMs?: number;
  x?: number;
  y?: number;
  z?: number;
  attackerX?: number;
  attackerZ?: number;
  yaw?: number;
  pose?: 'kneel' | 'hang' | 'grabbed';
  forcefieldMode?: 'locked' | 'protection' | 'suffocation' | 'none';
  forcefieldShieldHp?: number;
  seq?: number;
  serverTimeMs?: number;
}

export interface CombatHealRequest {
  amount: number;
  source?: string;
  targetPlayerId?: string;
}

export interface CombatNpcDamageRequest {
  damage: number;
  knockX?: number;
  knockY?: number;
  knockZ?: number;
  ragdollSec?: number;
  paralyzeSec?: number;
  burnSec?: number;
  burnDps?: number;
  isBeam?: boolean;
  source?: string;
}

export interface VampireAbsorbRequest {
  targetPlayerId: string;
  phase: 'start' | 'complete' | 'cancel';
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  targetYaw?: number;
}

export interface VampireAbsorbEvent {
  vampirePlayerId: string;
  targetPlayerId: string;
  phase: 'start' | 'complete' | 'cancel';
  stolenAbilityId: string | null;
  sourceCharacterId: string;
  sourceSkinId: string | null;
  stolenDurationMs: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  targetYaw?: number;
  serverTimeMs: number;
}

export type RemotePlayerStateUpdate = PlayerMotionPacket & {
  playerId: string;
  mapId?: MapId;
  serverTimeMs: number;
};

export type ServerNpcCategory = 'bandit' | 'prisoner' | 'basic' | 'ai-hero' | 'robot';
export type ServerNpcHeroId = 'wanda-zombie' | 'agatha-harkness' | 'magneto';

export interface ServerNpcState {
  id: string;
  name: string;
  category: ServerNpcCategory;
  heroId?: ServerNpcHeroId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  ragdoll: boolean;
  flying: boolean;
  sprinting: boolean;
  burning: boolean;
  headache: boolean;
  painRestricted: boolean;
  paralyzed: boolean;
  clonesRestricted: boolean;
  agathaDrainVictim: boolean;
  forcefieldTrapped: boolean;
  forcefieldMode: 'idle' | 'choosing' | 'protection' | 'suffocation';
  forcefieldShieldHp: number;
  forcefieldShieldMaxHp: number;
  externalControl: boolean;
  externalHeadache: boolean;
  externalLimp: boolean;
  externalVampireVictim: boolean;
  externalPitchX: number;
  externalMoving: boolean;
  externalSprinting: boolean;
  externalGrounded: boolean;
  externalVerticalVel: number;
  agathaShieldActive: boolean;
  agathaDarkholdActive: boolean;
  magnetoShieldActive: boolean;
  actionKind:
    | 'none'
    | 'zombie-beam'
    | 'zombie-stone'
    | 'agatha-absorb'
    | 'magneto-meteor'
    | 'magneto-tornado'
    | 'robot-laser';
  actionElapsed: number;
  targetPlayerId: string | null;
}

export interface NpcSyncPacket {
  mapId?: MapId;
  removed: boolean;
  npcs: ServerNpcState[];
  serverTimeMs: number;
}

export interface NpcVfxEvent {
  npcId: string;
  mapId?: MapId;
  kind:
    | 'pistol'
    | 'punch'
    | 'robot-laser'
    | 'chaos-bolt'
    | 'agatha-bolt'
    | 'metal-beam'
    | 'zombie-stone-start'
    | 'zombie-stone-blast'
    | 'agatha-absorb-start'
    | 'agatha-teleport'
    | 'magneto-meteor-start'
    | 'magneto-meteor-impact'
    | 'magneto-tornado-start';
  originX: number;
  originY: number;
  originZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetPlayerId?: string | null;
  damage?: number;
}

export interface NpcEliminatedEvent {
  npcId: string;
  mapId?: MapId;
  killerPlayerId: string;
  coins: number;
  healAmount: number;
  x: number;
  y: number;
  z: number;
}

export interface NpcHitRequest {
  npcId: string;
  damage: number;
  hitDirX: number;
  hitDirY: number;
  hitDirZ: number;
  ragdollSec?: number;
  knockX?: number;
  knockY?: number;
  knockZ?: number;
  burnSec?: number;
  burnDps?: number;
  headacheSec?: number;
  paralyzeSec?: number;
  pushOnly?: boolean;
  bypassShield?: boolean;
}

export interface NpcCrowdControlPacket {
  npcId: string;
  kind:
    | 'pain'
    | 'paralyze'
    | 'clones'
    | 'agatha-drain'
    | 'external-control'
    | 'external-pose'
    | 'forcefield'
    | 'headache'
    | 'burn'
    | 'clear';
  active: boolean;
  durationSec?: number;
  dps?: number;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  pose?: 'kneel' | 'hang' | 'grabbed';
  headache?: boolean;
  limp?: boolean;
  vampireVictim?: boolean;
  pitchX?: number;
  moving?: boolean;
  sprinting?: boolean;
  grounded?: boolean;
  verticalVelocity?: number;
  forcefieldTrapped?: boolean;
  forcefieldAbilitiesLocked?: boolean;
  forcefieldExternalImmune?: boolean;
  forcefieldShieldHp?: number;
  forcefieldShieldMaxHp?: number;
}

export interface NpcHealRequest {
  npcId: string;
  amount: number;
}

export interface NpcTestActionRequest {
  action: 'spawn-bot' | 'toggle-bot' | 'toggle-ai';
  enabled?: boolean;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
}

export type RoomAckResult =
  | {
      ok: true;
      playerId: string;
      reconnectToken: string;
      room: RoomSnapshot;
    }
  | {
      ok: false;
      code:
        | 'INVALID_CODE'
        | 'INVALID_NAME'
        | 'ROOM_NOT_FOUND'
        | 'ROOM_FULL'
        | 'RATE_LIMITED'
        | 'UNAUTHORIZED'
        | 'SERVER_ERROR';
      message: string;
    };

export type GenericAckResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

export interface ChatMessageEvent {
  messageId: string;
  playerId: string;
  playerName: string;
  text: string;
  scope: 'room' | 'global';
  roomCode?: string;
  mapId?: MapId;
  serverTimeMs: number;
}

