import 'dotenv/config';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { GoogleGenAI } from '@google/genai';
import type {
  AbilityVfxPacket,
  ChatMessageEvent,
  CombatCrowdControlKind,
  CombatCrowdControlPacket,
  CombatEffectEvent,
  CombatHealRequest,
  CombatHitRequest,
  CombatNpcDamageRequest,
  CombatVitalsEvent,
  GameModeKind,
  GenericAckResult,
  MatchEndedEvent,
  MatchPhase,
  MatchStateSnapshot,
  NpcCrowdControlPacket,
  NpcEliminatedEvent,
  NpcHealRequest,
  NpcHitRequest,
  NpcSyncPacket,
  NpcTestActionRequest,
  NpcVfxEvent,
  PlayerMotionPacket,
  PlayerPublicInfo,
  RemotePlayerStateUpdate,
  RemoteShieldKind,
  RoomAckResult,
  RoomSnapshot,
  ServerSummary,
  TeamId,
  TeamSizeOption,
  VampireAbsorbEvent,
  VampireAbsorbRequest,
} from './src/game/multiplayerTypes.ts';
import type { MapId } from './src/game/maps.ts';
import {
  hashSeed,
  inferImpactIntensity,
  resolveBallisticImpulse,
  type ImpactIntensity,
} from './src/game/impactSystem.ts';
import {
  applyServerNpcCc,
  applyServerNpcHeal,
  applyServerNpcHit,
  applyServerNpcTestAction,
  createRoomNpcRuntime,
  serializeRoomNpcs,
  stepRoomNpcs,
  type ServerNpcRoomRuntime,
  type SimPlayerTarget,
} from './serverNpcSim.ts';

const MIN_ROOM_PLAYERS = 2;
const MAX_ROOM_PLAYERS = 8;
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;
const LOBBY_SERVERS_ROOM = '__lobby_servers__';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, 'dist');
function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--port' && i + 1 < args.length) {
      const parsed = Number.parseInt(args[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number.parseInt(arg.slice('--port='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  if (
    process.env.DEFAULT_APP_PORT &&
    process.env.NGINX_PORT &&
    process.env.PORT === process.env.NGINX_PORT
  ) {
    const fallback = Number.parseInt(process.env.DEFAULT_APP_PORT, 10);
    if (Number.isFinite(fallback) && fallback > 0) return fallback;
  }
  return Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
}

const PORT = resolveServerPort();
const IS_PROD = process.env.NODE_ENV === 'production';

const SESSION_ID_PATTERN = /^[a-zA-Z0-9-]{8,64}$/;
const MAX_SESSIONS = 500;
const MAX_COINS = 1_000_000;
const MAX_STAMINA = 100;
const STAMINA_REGEN_DELAY_SEC = 1.0;

const CHARACTER_MAX_HP: Record<string, number> = {
  'scarlet-witch': 250,
  'phoenix-force': 250,
  'emma-frost': 250,
  hela: 250,
  magneto: 260,
  quicksilver: 240,
  'doctor-strange': 250,
  vision: 260,
  'agatha-harkness': 250,
  'invisible-woman': 250,
  vampire: 250,
  'captain-america': 260,
  thor: 270,
  'silver-surfer': 260,
  storm: 240,
  mystique: 250,
  'black-widow': 250,
};

const CHARACTER_SKIN_IDS: Record<string, ReadonlySet<string>> = {
  'scarlet-witch': new Set(['scarlet-default', 'supreme-sorceress', 'wanda-zombie']),
  'phoenix-force': new Set(['phoenix-default', 'dark-phoenix', 'white-phoenix']),
  'emma-frost': new Set(['emma-default', 'white-queen']),
  hela: new Set(['hela-default', 'white-hela']),
  magneto: new Set(['magneto-default', 'polaris']),
  quicksilver: new Set(['quicksilver-default', 'speed']),
  'doctor-strange': new Set(['strange-default', 'ancient-one']),
  vision: new Set(),
  'agatha-harkness': new Set(),
  'invisible-woman': new Set(),
  vampire: new Set(),
  'captain-america': new Set(),
  thor: new Set(),
  'silver-surfer': new Set(['silver-surfer-default', 'surfista-prateada']),
  storm: new Set(),
  mystique: new Set(),
  'black-widow': new Set(),
};

const ALL_VALID_SKIN_IDS = new Set<string>([
  'scarlet-default',
  'supreme-sorceress',
  'wanda-zombie',
  'phoenix-default',
  'dark-phoenix',
  'white-phoenix',
  'emma-default',
  'white-queen',
  'hela-default',
  'white-hela',
  'magneto-default',
  'polaris',
  'quicksilver-default',
  'speed',
  'strange-default',
  'ancient-one',
  'silver-surfer-default',
  'surfista-prateada',
]);

const SKIN_PRICES: Record<string, number> = {
  'dark-phoenix': 100,
};

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ACTIVE_ROOMS = 300;
const WORLD_POS_BOUND = 220;
const WORLD_VEL_BOUND = 110;
const VALID_SHIELD_KINDS = new Set<string>([
  'auto-shield',
  'agatha-auto-shield',
  'diamond-form',
  'mystic-shield',
  'forcefield-shield',
  'shield-defense',
  'agatha-shield',
  'magneto-shield',
  'silver-absorb',
]);

const SPAWN_PROTECTION_MS = 2800;
const VAMPIRE_STOLEN_DURATION_MS = 40_000;

const SHIELD_CAPACITIES: Record<string, number> = {
  'auto-shield': 100,
  'agatha-auto-shield': 100,
  'diamond-form': 150,
  'mystic-shield': 120,
  'forcefield-shield': 200,
  'shield-defense': 150,
  'agatha-shield': 9999,
  'magneto-shield': 9999,
  'silver-absorb': 9999,
};

const SHIELD_DURATIONS_MS: Record<string, number> = {
  'auto-shield': 10_000,
  'agatha-auto-shield': 10_000,
  'diamond-form': 15_000,
  'mystic-shield': 10_000,
  'forcefield-shield': 10_000,
  'shield-defense': 30_000,
  'agatha-shield': 3_500,
  'magneto-shield': 120_000,
  'silver-absorb': 120_000,
};

const SERVER_STEALABLE_POOLS: Record<string, readonly string[]> = {
  'scarlet-witch': ['chaos-bolt', 'darkhold', 'chaos-implosion'],
  'scarlet-witch:supreme-sorceress': ['supreme-ritual', 'chaos-drain', 'chaos-implosion'],
  'scarlet-witch:wanda-zombie': ['chaos-bolt', 'zombie-beam', 'zombie-stone-explosion'],
  'agatha-harkness': ['agatha-bolt', 'agatha-telekinesis', 'agatha-shield'],
  'phoenix-force': ['phoenix-wave', 'phoenix-fireballs', 'pain-infliction'],
  'emma-frost': ['mental-attack', 'diamond-form', 'telepathic-wave'],
  'emma-frost:white-queen': ['mind-control', 'diamond-form', 'telepathic-wave'],
  hela: ['sword-summon', 'green-explosion', 'ground-sword'],
  magneto: ['metal-projectile', 'magnetic-meteor', 'metal-tornado'],
  quicksilver: ['rapid-punch-combo', 'wind-tornado', 'time-stop'],
  'quicksilver:speed': ['speed-blitz', 'wind-tornado', 'time-stop'],
  'doctor-strange': ['purgatory-grasp', 'mystic-clones', 'eldritch-discs'],
  'doctor-strange:ancient-one': ['astral-extraction', 'mystic-clones', 'eldritch-discs'],
  vision: ['mind-stone-laser', 'mind-stone-projectile', 'head-grip'],
  'invisible-woman': ['invisibility', 'forcefield-shield', 'forcefield-barrier'],
  vampire: ['vampire-bolt', 'ground-stomp'],
  'captain-america': ['shield-throw', 'shield-combo', 'shield-charge'],
  thor: ['mjolnir-combo', 'mjolnir-throw', 'lightning-storm-beam'],
  'silver-surfer': ['damage-absorption', 'cosmic-blast', 'dual-cosmic-beam'],
  storm: ['storm-tornado', 'ice-spear', 'wind-blast'],
  mystique: ['mystique-gun', 'mystique-spin-barrage', 'mystique-chain-kick'],
  'black-widow': ['widow-grapple', 'widow-toxic-gas', 'widow-punches'],
};

function getServerStealablePool(characterId: string, skinId: string | null): readonly string[] {
  if (skinId) {
    const bySkin = SERVER_STEALABLE_POOLS[`${characterId}:${skinId}`];
    if (bySkin) return bySkin;
  }
  return SERVER_STEALABLE_POOLS[characterId] ?? SERVER_STEALABLE_POOLS['scarlet-witch'];
}

const VALID_VFX_KINDS = new Set<string>([
  'cast',
  'bolt',
  'explosion',
  'shockwave',
  'teleport',
  'lightning',
  'respawn',
  'death',
  'projectile',
  'beam',
  'tornado',
  'meteor',
  'slash',
  'shield',
  'aura',
  'slam',
  'ritual',
  'grab',
  'clones',
  'stomp',
  'freeze',
  'disc',
  'spear',
  'wind',
  'vampire-absorb',
  'morph',
  'dash',
]);

const VALID_CC_KINDS = new Set<string>([
  'external-control',
  'external-pose',
  'paralyze',
  'mind-control-paralyze',
  'pain',
  'clones',
  'agatha-drain',
  'forcefield',
  'clear',
]);

const HARD_CC_KINDS = new Set<string>([
  'external-control',
  'external-pose',
  'paralyze',
  'mind-control-paralyze',
  'pain',
  'clones',
  'agatha-drain',
]);

const VALID_HEAL_SOURCES = new Set<string>([
  'potion',
  'forcefield-protection',
  'agatha-drain',
  'agatha-shield-hit',
  'supreme-drain',
  'phoenix-heal',
  'white-phoenix',
  'regenerative',
]);

interface ActiveCcEntry {
  expiresAtMs: number;
  packet: CombatCrowdControlPacket;
}

interface ServerPlayer {
  playerId: string;
  sessionId?: string;
  reconnectToken: string;
  socketId: string;
  disconnectGraceTimer?: ReturnType<typeof setTimeout>;
  name: string;
  joinedAtMs: number;
  team: TeamId;
  mapId: MapId;
  kills: number;
  roundKills: number;
  deaths: number;
  characterId: string;
  skinId: string | null;
  hp: number;
  maxHp: number;
  alive: boolean;
  inSelector: boolean;
  spawnProtected: boolean;
  spawnProtectedUntilMs: number;
  invulnerable: boolean;
  phaseImmuneUntilMs: number;
  phaseImmuneCooldownUntilMs: number;
  lastRespawnAtMs: number;
  lastPhoenixReviveAtMs: number;
  lastDesyncSyncAtMs: number;
  ccLockedUntilMs: number;
  ccImmuneUntilMs: number;
  damageWindowStartMs: number;
  damageWindowTotal: number;
  lastPotionHealAtMs: number;
  shieldKind: RemoteShieldKind;
  shieldRemaining: number;
  shieldExpiresAtMs: number;
  silverAbsorbEnergy: number;
  stolenAbilities: Array<{ id: string; expiresAtMs: number }>;
  pendingAbsorbTargetId: string | null;
  activeCcEntries: Map<string, ActiveCcEntry>;
  lastHitByTarget: Map<string, number>;
  lastSeq: number;
  serverSeq: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  lastStateAtMs: number;
  lastVfxAtMs: number;
  lastCombatHitAtMs: number;
  lastHealAtMs: number;
  lastAttackerId: string | null;
  lastAttackedAtMs: number;
  lastMotion: PlayerMotionPacket;
}

interface ServerRoom {
  roomId: string;
  code: string;
  mapId: MapId;
  maxPlayers: number;
  isPrivate: boolean;
  isOfficial: boolean;
  serverName?: string;
  mapsLocked: boolean;
  npcProfile: 'default' | 'bandits-prisoners';
  ownerPlayerId: string;
  npcsRemoved: boolean;
  npcRuntimes: Map<MapId, ServerNpcRoomRuntime>;
  nextImpactSeq: number;
  createdAtMs: number;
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
  roundEndsAtMs: number;
  roundResetAtMs: number;
  winnerTeam: TeamId | null;
  winnerPlayerIds: string[];
  winnerName: string | null;
  matchRewardGranted: boolean;
  players: Map<string, ServerPlayer>;
}

const PHASE_IMMUNE_MAX_MS = 4500;
const PHASE_IMMUNE_COOLDOWN_MS = 1200;

function getOrCreateNpcRuntime(room: ServerRoom, mapId: MapId): ServerNpcRoomRuntime {
  let rt = room.npcRuntimes.get(mapId);
  if (!rt) {
    rt = createRoomNpcRuntime(mapId, {
      banditsAndPrisonersOnly: room.npcProfile === 'bandits-prisoners',
    });
    room.npcRuntimes.set(mapId, rt);
  }
  return rt;
}

function emitToMap(
  io: SocketIOServer,
  room: ServerRoom,
  mapId: MapId,
  event: string,
  payload: unknown,
  excludeSocketId?: string,
): void {
  for (const p of room.players.values()) {
    if (p.mapId === mapId && p.socketId !== excludeSocketId) {
      io.to(p.socketId).emit(event, payload);
    }
  }
}

const VAMPIRE_MAX_STOLEN_ABILITIES = 3;
const DUEL_ROUND_DURATION_MS = 90_000;
const DUEL_ROUND_BREAK_MS = 3000;
const MATCH_TARGET_KILLS = 20;
const MATCH_REWARD_COINS = 1000;
const rooms = new Map<string, ServerRoom>();
const socketActionWindows = new Map<string, { windowStartMs: number; count: number }>();

function getActiveStolenAbilityIds(player: ServerPlayer, nowMs = Date.now()): string[] {
  if (player.stolenAbilities.length === 0) return [];
  const active = player.stolenAbilities.filter((entry) => entry.expiresAtMs > nowMs);
  if (active.length !== player.stolenAbilities.length) {
    player.stolenAbilities = active;
  }
  return active.map((entry) => entry.id);
}

function clearPlayerStolenAbilities(player: ServerPlayer): void {
  player.stolenAbilities = [];
}

function checkSocketActionRate(socketId: string, maxPerWindow: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = socketActionWindows.get(socketId);
  if (!entry || now - entry.windowStartMs >= windowMs) {
    socketActionWindows.set(socketId, { windowStartMs: now, count: 1 });
    return true;
  }
  if (entry.count >= maxPerWindow) {
    return false;
  }
  entry.count += 1;
  return true;
}

function sanitizePlayerName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return cleaned.length >= 1 ? cleaned : null;
}

function resolveValidCharacterId(raw: unknown): string {
  if (
    typeof raw === 'string' &&
    Object.prototype.hasOwnProperty.call(CHARACTER_MAX_HP, raw)
  ) {
    return raw;
  }
  return 'scarlet-witch';
}

function resolveValidSkinId(characterId: string, raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (CHARACTER_SKIN_IDS[characterId]?.has(raw)) {
    return raw;
  }
  return null;
}

function resolveValidMapId(raw: unknown): MapId {
  if (raw === 'test') return 'test';
  if (raw === 'city') return 'city';
  if (raw === 'pvp') return 'pvp';
  return 'existing';
}

function resolveValidMode(raw: unknown): GameModeKind {
  if (raw === 'duel-1v1') return 'duel-1v1';
  if (raw === 'team-battle') return 'team-battle';
  if (raw === 'ffa') return 'ffa';
  return 'classic';
}

function resolveValidTeamSize(raw: unknown): TeamSizeOption {
  if (raw === 3) return 3;
  if (raw === 4) return 4;
  return 2;
}

function assignTeamForPlayer(room: ServerRoom): TeamId {
  if (room.mode !== 'duel-1v1' && room.mode !== 'team-battle') {
    return 'none';
  }
  let countA = 0;
  let countB = 0;
  for (const p of room.players.values()) {
    if (p.team === 'A') countA += 1;
    else if (p.team === 'B') countB += 1;
  }
  return countA <= countB ? 'A' : 'B';
}

function areTeammates(room: ServerRoom, a: ServerPlayer, b: ServerPlayer): boolean {
  if (room.mode !== 'duel-1v1' && room.mode !== 'team-battle') return false;
  return a.team !== 'none' && a.team === b.team;
}

function buildMatchStateSnapshot(room: ServerRoom, nowMs = Date.now()): MatchStateSnapshot {
  const timeRemainingSec =
    room.mode === 'duel-1v1' && room.phase === 'playing' && room.roundEndsAtMs > 0
      ? Math.max(0, Math.ceil((room.roundEndsAtMs - nowMs) / 1000))
      : 0;
  return {
    mode: room.mode,
    teamSize: room.teamSize,
    phase: room.phase,
    targetKills: room.targetKills,
    currentRound: room.currentRound,
    totalRounds: room.totalRounds,
    roundsWonA: room.roundsWonA,
    roundsWonB: room.roundsWonB,
    killsA: room.killsA,
    killsB: room.killsB,
    roundKillsA: room.roundKillsA,
    roundKillsB: room.roundKillsB,
    timeRemainingSec,
    waitingNeeded: Math.max(0, room.maxPlayers - room.players.size),
    winnerTeam: room.winnerTeam,
    winnerPlayerIds: [...room.winnerPlayerIds],
    winnerName: room.winnerName,
    rewardCoins: MATCH_REWARD_COINS,
  };
}

function finishMatch(
  io: SocketIOServer,
  room: ServerRoom,
  winnerTeam: TeamId | null,
  winnerPlayerIds: string[],
  winnerName: string,
  nowMs: number,
): void {
  if (room.mode === 'classic' || room.phase === 'match-end') return;
  room.phase = 'match-end';
  room.winnerTeam = winnerTeam;
  room.winnerPlayerIds = [...winnerPlayerIds];
  room.winnerName = winnerName;
  room.matchRewardGranted = true;
  for (const winPid of winnerPlayerIds) {
    const winner = room.players.get(winPid);
    creditSessionCoins(winner?.sessionId, MATCH_REWARD_COINS);
  }

  const event: MatchEndedEvent = {
    mode: room.mode,
    winnerTeam,
    winnerPlayerIds: [...winnerPlayerIds],
    winnerName,
    rewardCoins: MATCH_REWARD_COINS,
    roundsWonA: room.roundsWonA,
    roundsWonB: room.roundsWonB,
    killsA: room.killsA,
    killsB: room.killsB,
  };
  io.to(room.code).emit('match:ended', event);
  io.to(room.code).emit('room:update', buildRoomSnapshot(room, nowMs));
  broadcastServerList(io);
}

function recordMatchElimination(
  io: SocketIOServer,
  room: ServerRoom,
  killer: ServerPlayer,
  victim: ServerPlayer,
  nowMs: number,
): void {
  victim.deaths += 1;
  if (room.mode === 'classic' || room.phase !== 'playing') return;

  killer.roundKills += 1;
  if (room.mode === 'duel-1v1') {
    if (killer.team === 'A') {
      room.roundKillsA += 1;
      room.killsA += 1;
    } else if (killer.team === 'B') {
      room.roundKillsB += 1;
      room.killsB += 1;
    }
    return;
  }

  if (room.mode === 'team-battle') {
    if (killer.team === 'A') room.killsA += 1;
    else if (killer.team === 'B') room.killsB += 1;

    if (room.killsA >= room.targetKills || room.killsB >= room.targetKills) {
      const winTeam: TeamId = room.killsA >= room.targetKills ? 'A' : 'B';
      const winners = Array.from(room.players.values())
        .filter((p) => p.team === winTeam)
        .map((p) => p.playerId);
      finishMatch(
        io,
        room,
        winTeam,
        winners,
        winTeam === 'A' ? 'Team Blue' : 'Team Red',
        nowMs,
      );
    }
    return;
  }

  if (room.mode === 'ffa' && killer.kills >= room.targetKills) {
    finishMatch(io, room, null, [killer.playerId], killer.name, nowMs);
  }
}

function generateUniqueRoomCode(): string | null {
  for (let attempt = 0; attempt < 64; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) {
      return code;
    }
  }
  return null;
}

function buildDefaultMotion(characterId: string, skinId: string | null): PlayerMotionPacket {
  const maxHp = CHARACTER_MAX_HP[characterId] ?? 250;
  return {
    characterId,
    skinId,
    x: 0,
    y: 0.4,
    z: 0,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    localForward: 0,
    localRight: 0,
    turnVelocity: 0,
    grounded: true,
    justJumped: false,
    landImpactSpeed: 0,
    sprinting: false,
    flying: false,
    superSpeed: false,
    hp: maxHp,
    maxHp,
    dead: false,
    ragdoll: false,
    inSelector: true,
    spawnProtected: true,
    invulnerable: true,
    shieldKind: null,
    invisible: false,
    darkholdOpen: false,
    crownMode: false,
    wingsVisible: false,
    swordHeld: false,
    ritualPhase: 'idle',
    sustainedFlags: 0,
    stolenAbilityId: null,
    stolenAbilityIds: [],
    disguiseCharacterId: null,
    disguiseSkinId: null,
    disguisePresetKey: null,
    disguiseTag: null,
    targetId: null,
    seq: 0,
    clientTimeMs: Date.now(),
  };
}

function wrapYawRadians(yaw: number): number {
  return Math.atan2(Math.sin(yaw), Math.cos(yaw));
}

function sanitizeMotionPacket(
  prev: ServerPlayer,
  raw: unknown,
): PlayerMotionPacket | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;

  const nums = [p.x, p.y, p.z, p.yaw, p.vx, p.vy, p.vz, p.hp];
  for (const n of nums) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  }

  const characterId = resolveValidCharacterId(p.characterId);
  const skinId = resolveValidSkinId(characterId, p.skinId);
  const maxHp = CHARACTER_MAX_HP[characterId] ?? 250;

  const x = clampFinite(p.x, -WORLD_POS_BOUND, WORLD_POS_BOUND, prev.x);
  const y = clampFinite(p.y, -20, 180, prev.y);
  const z = clampFinite(p.z, -WORLD_POS_BOUND, WORLD_POS_BOUND, prev.z);
  const yaw = wrapYawRadians(p.yaw as number);
  const vx = clampFinite(p.vx, -WORLD_VEL_BOUND, WORLD_VEL_BOUND, 0);
  const vy = clampFinite(p.vy, -WORLD_VEL_BOUND, WORLD_VEL_BOUND, 0);
  const vz = clampFinite(p.vz, -WORLD_VEL_BOUND, WORLD_VEL_BOUND, 0);
  const localForward = clampFinite(p.localForward, -3.5, 3.5, 0);
  const localRight = clampFinite(p.localRight, -3.5, 3.5, 0);
  const turnVelocity = clampFinite(p.turnVelocity, -35, 35, 0);
  const landImpactSpeed = clampFinite(p.landImpactSpeed, 0, 120, 0);
  const hp = Math.round(clampFinite(p.hp, 0, maxHp, prev.hp));
  const dead = Boolean(p.dead) || hp <= 0;
  const shieldKind: RemoteShieldKind =
    typeof p.shieldKind === 'string' && VALID_SHIELD_KINDS.has(p.shieldKind)
      ? (p.shieldKind as RemoteShieldKind)
      : null;

  const ritualPhase =
    typeof p.ritualPhase === 'string' && p.ritualPhase.length <= 24
      ? p.ritualPhase
      : 'idle';

  const targetId =
    typeof p.targetId === 'string' && p.targetId.length <= 64 ? p.targetId : null;

  return {
    characterId,
    skinId,
    x,
    y,
    z,
    yaw,
    vx,
    vy,
    vz,
    localForward,
    localRight,
    turnVelocity,
    grounded: Boolean(p.grounded),
    justJumped: Boolean(p.justJumped),
    landImpactSpeed,
    sprinting: Boolean(p.sprinting),
    flying: Boolean(p.flying),
    superSpeed: Boolean(p.superSpeed),
    hp,
    maxHp,
    dead,
    ragdoll: Boolean(p.ragdoll),
    inSelector: Boolean(p.inSelector),
    spawnProtected: Boolean(p.spawnProtected),
    phaseImmune: Boolean(p.phaseImmune),
    shieldKind,
    invisible: Boolean(p.invisible),
    darkholdOpen: Boolean(p.darkholdOpen),
    crownMode: Boolean(p.crownMode),
    wingsVisible: Boolean(p.wingsVisible),
    swordHeld: Boolean(p.swordHeld),
    ritualPhase,
    sustainedFlags:
      typeof p.sustainedFlags === 'number' && Number.isFinite(p.sustainedFlags)
        ? (p.sustainedFlags & 0x7ffffff)
        : 0,
    stolenAbilityId: getActiveStolenAbilityIds(prev)[0] ?? null,
    stolenAbilityIds: getActiveStolenAbilityIds(prev),
    disguiseCharacterId:
      typeof p.disguiseCharacterId === 'string' && p.disguiseCharacterId.length <= 40
        ? p.disguiseCharacterId
        : null,
    disguiseSkinId:
      typeof p.disguiseSkinId === 'string' && p.disguiseSkinId.length <= 40
        ? p.disguiseSkinId
        : null,
    disguisePresetKey:
      typeof p.disguisePresetKey === 'string' && p.disguisePresetKey.length <= 40
        ? p.disguisePresetKey
        : null,
    disguiseTag:
      typeof p.disguiseTag === 'string' && p.disguiseTag.trim().length > 0
        ? p.disguiseTag.trim().slice(0, 32)
        : null,
    targetId,
    seq:
      typeof p.seq === 'number' && Number.isFinite(p.seq)
        ? Math.max(0, Math.floor(p.seq))
        : prev.lastMotion.seq + 1,
    clientTimeMs:
      typeof p.clientTimeMs === 'number' && Number.isFinite(p.clientTimeMs)
        ? p.clientTimeMs
        : Date.now(),
  };
}

function buildVitalsEvent(player: ServerPlayer, nowMs = Date.now()): CombatVitalsEvent {
  const activeStolenIds = getActiveStolenAbilityIds(player, nowMs);
  return {
    playerId: player.playerId,
    hp: Math.round(player.hp * 10) / 10,
    maxHp: player.maxHp,
    alive: player.alive,
    spawnProtected: nowMs < player.spawnProtectedUntilMs,
    shieldKind: player.shieldKind,
    shieldRemaining: Math.round(player.shieldRemaining * 10) / 10,
    silverAbsorbEnergy:
      player.characterId === 'silver-surfer' || activeStolenIds.includes('damage-absorption')
        ? Math.round(player.silverAbsorbEnergy)
        : undefined,
    lastAttackerId: player.lastAttackerId,
    serverTimeMs: nowMs,
  };
}

function applyServerDamage(
  io: SocketIOServer,
  room: ServerRoom,
  target: ServerPlayer,
  rawDamage: number,
  attacker: ServerPlayer | null,
  isBeam: boolean,
  nowMs: number,
): { appliedHpDamage: number; shieldBroken: boolean; killed: boolean } {
  if (!target.alive || target.inSelector || rawDamage <= 0) {
    return { appliedHpDamage: 0, shieldBroken: false, killed: false };
  }
  if (nowMs < target.spawnProtectedUntilMs || target.invulnerable) {
    return { appliedHpDamage: 0, shieldBroken: false, killed: false };
  }
  if (target.shieldKind === 'magneto-shield') {
    return { appliedHpDamage: 0, shieldBroken: false, killed: false };
  }
  if (
    target.shieldKind === 'agatha-shield' &&
    nowMs <= target.shieldExpiresAtMs
  ) {
    if (target.hp < target.maxHp) {
      target.hp = Math.min(target.maxHp, target.hp + 5);
      target.lastMotion = { ...target.lastMotion, hp: target.hp };
      emitToMap(io, room, target.mapId, 'combat:vitals', buildVitalsEvent(target, nowMs));
    }
    return { appliedHpDamage: 0, shieldBroken: false, killed: false };
  }

  let remainingDamage = rawDamage;
  let shieldBroken = false;

  if (
    target.shieldKind &&
    target.shieldKind !== 'agatha-shield' &&
    target.shieldKind !== 'silver-absorb' &&
    target.shieldRemaining > 0
  ) {
    const absorbed = Math.min(target.shieldRemaining, remainingDamage);
    target.shieldRemaining = Math.max(0, target.shieldRemaining - absorbed);
    remainingDamage -= absorbed;
    if (target.shieldRemaining <= 0) {
      target.shieldKind = null;
      target.shieldExpiresAtMs = 0;
      shieldBroken = true;
    }
  }

  if (
    remainingDamage > 0 &&
    target.shieldKind === 'silver-absorb' &&
    target.silverAbsorbEnergy < 80
  ) {
    remainingDamage *= 0.5;
    target.silverAbsorbEnergy = Math.min(
      100,
      target.silverAbsorbEnergy + Math.max(18, Math.round(rawDamage * 0.75)),
    );
  }

  if (remainingDamage > 0) {
    target.hp = Math.max(0, target.hp - remainingDamage);
  }

  let killed = false;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    target.ccLockedUntilMs = 0;
    target.invulnerable = false;
    target.phaseImmuneUntilMs = 0;
    target.phaseImmuneCooldownUntilMs = 0;
    target.shieldKind = null;
    target.shieldRemaining = 0;
    target.shieldExpiresAtMs = 0;
    clearPlayerStolenAbilities(target);
    target.serverSeq += 1;
    target.lastMotion = {
      ...target.lastMotion,
      vx: 0,
      vy: 0,
      vz: 0,
      localForward: 0,
      localRight: 0,
      turnVelocity: 0,
      sprinting: false,
      flying: false,
      superSpeed: false,
      invisible: false,
      darkholdOpen: false,
      crownMode: false,
      wingsVisible: false,
      swordHeld: false,
      ritualPhase: 'idle',
      sustainedFlags: 0,
      phaseImmune: false,
      hp: 0,
      dead: true,
      ragdoll: true,
      shieldKind: null,
      stolenAbilityId: null,
      stolenAbilityIds: [],
      seq: target.serverSeq,
    };
    killed = true;
    clearCasterCrowdControls(io, room, target);
    clearTargetCrowdControls(io, room, target.playerId);
    clearVampireAbsorbForPlayer(io, room, target.playerId);

    const killerId = attacker?.playerId ?? target.lastAttackerId;
    if (killerId && killerId !== target.playerId) {
      const killer = room.players.get(killerId);
      if (killer) {
        killer.kills += 1;
        recordMatchElimination(io, room, killer, target, nowMs);
        creditSessionCoins(killer.sessionId, 25);
        if (killer.alive && killer.hp < killer.maxHp) {
          killer.hp = Math.min(killer.maxHp, killer.hp + 60);
          killer.lastMotion = { ...killer.lastMotion, hp: killer.hp };
          emitToMap(io, room, killer.mapId, 'combat:vitals', buildVitalsEvent(killer, nowMs));
        }
        io.to(killer.socketId).emit('combat:elimination', {
          victimPlayerId: target.playerId,
          victimName: target.name,
          rewardCoins: 25,
        });
      }
    } else {
      target.deaths += 1;
    }
    target.lastAttackerId = null;
  } else {
    target.lastMotion = {
      ...target.lastMotion,
      hp: target.hp,
      shieldKind: target.shieldKind,
    };
  }

  if (killed) {
    emitToMap(
      io,
      room,
      target.mapId,
      'player:state',
      {
        ...target.lastMotion,
        justJumped: false,
        landImpactSpeed: 0,
        playerId: target.playerId,
        mapId: target.mapId,
        serverTimeMs: nowMs,
      },
      target.socketId,
    );
  }
  emitToMap(io, room, target.mapId, 'combat:vitals', buildVitalsEvent(target, nowMs));
  if (killed) {
    io.to(room.code).emit('room:update', buildRoomSnapshot(room, nowMs));
  }

  return {
    appliedHpDamage: remainingDamage,
    shieldBroken,
    killed,
  };
}

function refreshPlayerCcLock(
  room: ServerRoom,
  targetPlayerId: string,
  nowMs = Date.now(),
): void {
  const target = room.players.get(targetPlayerId);
  if (!target) return;
  let maxUntil = 0;
  for (const other of room.players.values()) {
    for (const entry of other.activeCcEntries.values()) {
      if (entry.packet.targetPlayerId !== targetPlayerId || entry.expiresAtMs <= nowMs) {
        continue;
      }
      const isHard =
        HARD_CC_KINDS.has(entry.packet.kind) ||
        (entry.packet.kind === 'forcefield' &&
          (entry.packet.forcefieldMode === 'locked' ||
            entry.packet.forcefieldMode === 'suffocation'));
      if (isHard && entry.expiresAtMs > maxUntil) {
        maxUntil = entry.expiresAtMs;
      }
    }
  }
  target.ccLockedUntilMs = maxUntil;
}

function clearCasterCrowdControls(
  io: SocketIOServer,
  room: ServerRoom,
  caster: ServerPlayer,
): void {
  if (caster.activeCcEntries.size === 0) return;
  const nowMs = Date.now();
  const notifiedTargets = new Set<string>();
  for (const entry of caster.activeCcEntries.values()) {
    const targetPlayerId = entry.packet.targetPlayerId;
    if (notifiedTargets.has(targetPlayerId)) continue;
    notifiedTargets.add(targetPlayerId);
    const clearPacket: CombatCrowdControlPacket = {
      attackerPlayerId: caster.playerId,
      targetPlayerId,
      kind: 'clear',
      active: false,
      serverTimeMs: nowMs,
    };
    const targetPlayer = room.players.get(targetPlayerId);
    const mapId = targetPlayer?.mapId ?? caster.mapId;
    emitToMap(io, room, mapId, 'combat:cc', clearPacket);
  }
  caster.activeCcEntries.clear();
  for (const targetPlayerId of notifiedTargets) {
    refreshPlayerCcLock(room, targetPlayerId, nowMs);
  }
}

function clearTargetCrowdControls(
  io: SocketIOServer,
  room: ServerRoom,
  targetPlayerId: string,
): void {
  const nowMs = Date.now();
  const targetPlayer = room.players.get(targetPlayerId);
  if (targetPlayer) {
    targetPlayer.ccLockedUntilMs = 0;
  }
  for (const other of room.players.values()) {
    if (other.activeCcEntries.size === 0) continue;
    let deletedAny = false;
    for (const [key, entry] of Array.from(other.activeCcEntries.entries())) {
      if (entry.packet.targetPlayerId === targetPlayerId) {
        other.activeCcEntries.delete(key);
        deletedAny = true;
      }
    }
    if (deletedAny) {
      const mapId = targetPlayer?.mapId ?? other.mapId;
      emitToMap(io, room, mapId, 'combat:cc', {
        attackerPlayerId: other.playerId,
        targetPlayerId,
        kind: 'clear',
        active: false,
        serverTimeMs: nowMs,
      } satisfies CombatCrowdControlPacket);
    }
  }
}

function isHardCcEntry(packet: CombatCrowdControlPacket): boolean {
  return (
    HARD_CC_KINDS.has(packet.kind) ||
    (packet.kind === 'forcefield' &&
      (packet.forcefieldMode === 'locked' || packet.forcefieldMode === 'suffocation'))
  );
}

function cleanupExpiredAndBrokenCrowdControls(
  io: SocketIOServer,
  room: ServerRoom,
  nowMs: number,
): void {
  const releasedHardTargets = new Set<string>();
  const affectedTargets = new Set<string>();

  for (const caster of room.players.values()) {
    if (caster.activeCcEntries.size === 0) continue;
    const casterIncapacitated =
      !caster.alive || caster.inSelector || nowMs < caster.ccLockedUntilMs;

    for (const [key, entry] of Array.from(caster.activeCcEntries.entries())) {
      const targetId = entry.packet.targetPlayerId;
      const target = room.players.get(targetId);
      let shouldClear = nowMs >= entry.expiresAtMs;

      if (!shouldClear) {
        if (!target || !target.alive || target.inSelector || target.mapId !== caster.mapId) {
          shouldClear = true;
        } else if (
          entry.packet.kind === 'pain' ||
          entry.packet.kind === 'mind-control-paralyze' ||
          entry.packet.kind === 'agatha-drain' ||
          entry.packet.kind === 'external-control' ||
          entry.packet.kind === 'external-pose' ||
          entry.packet.kind === 'forcefield'
        ) {
          if (casterIncapacitated) {
            shouldClear = true;
          } else {
            const maxBreakDist =
              entry.packet.kind === 'agatha-drain' ||
              entry.packet.kind === 'external-control' ||
              entry.packet.kind === 'external-pose'
                ? 28
                : 42;
            const d = Math.hypot(target.x - caster.x, target.y - caster.y, target.z - caster.z);
            if (d > maxBreakDist) {
              shouldClear = true;
            }
          }
        }
      }

      if (!shouldClear) continue;
      caster.activeCcEntries.delete(key);
      affectedTargets.add(targetId);
      if (isHardCcEntry(entry.packet)) {
        releasedHardTargets.add(targetId);
      }
      emitToMap(io, room, target?.mapId ?? caster.mapId, 'combat:cc', {
        attackerPlayerId: caster.playerId,
        targetPlayerId: targetId,
        kind: entry.packet.kind,
        active: false,
        forcefieldMode: entry.packet.kind === 'forcefield' ? 'none' : undefined,
        serverTimeMs: nowMs,
      } satisfies CombatCrowdControlPacket);
    }
  }

  for (const targetId of affectedTargets) {
    refreshPlayerCcLock(room, targetId, nowMs);
    if (releasedHardTargets.has(targetId)) {
      const target = room.players.get(targetId);
      if (target && target.alive && nowMs >= target.ccLockedUntilMs) {
        target.ccImmuneUntilMs = Math.max(target.ccImmuneUntilMs, nowMs + 1500);
      }
    }
  }
}

function clearVampireAbsorbForPlayer(
  io: SocketIOServer,
  room: ServerRoom,
  playerId: string,
): void {
  const nowMs = Date.now();
  for (const other of room.players.values()) {
    if (other.playerId === playerId && other.pendingAbsorbTargetId) {
      const target = room.players.get(other.pendingAbsorbTargetId);
      other.pendingAbsorbTargetId = null;
      emitToMap(io, room, other.mapId, 'vampire:absorb', {
        vampirePlayerId: other.playerId,
        targetPlayerId: target?.playerId ?? '',
        phase: 'cancel',
        stolenAbilityId: null,
        sourceCharacterId: target?.characterId ?? 'scarlet-witch',
        sourceSkinId: target?.skinId ?? null,
        stolenDurationMs: 0,
        serverTimeMs: nowMs,
      } satisfies VampireAbsorbEvent);
    } else if (other.pendingAbsorbTargetId === playerId) {
      const target = room.players.get(playerId);
      other.pendingAbsorbTargetId = null;
      emitToMap(io, room, other.mapId, 'vampire:absorb', {
        vampirePlayerId: other.playerId,
        targetPlayerId: playerId,
        phase: 'cancel',
        stolenAbilityId: null,
        sourceCharacterId: target?.characterId ?? 'scarlet-witch',
        sourceSkinId: target?.skinId ?? null,
        stolenDurationMs: 0,
        serverTimeMs: nowMs,
      } satisfies VampireAbsorbEvent);
    }
  }
}

function buildRoomSnapshot(room: ServerRoom, nowMs = Date.now()): RoomSnapshot {
  const players: PlayerPublicInfo[] = [];
  for (const player of room.players.values()) {
    const stolenIds = getActiveStolenAbilityIds(player, nowMs);
    players.push({
      playerId: player.playerId,
      name: player.name,
      characterId: player.characterId,
      skinId: player.skinId,
      isOwner: player.playerId === room.ownerPlayerId,
      team: player.team,
      kills: player.kills,
      roundKills: player.roundKills,
      deaths: player.deaths,
      hp: Math.round(player.hp),
      maxHp: player.maxHp,
      alive: player.alive,
      inSelector: player.inSelector,
      mapId: player.mapId,
      stolenAbilityId: stolenIds[0] ?? null,
      stolenAbilityIds: stolenIds,
    });
  }
  return {
    roomId: room.roomId,
    code: room.code,
    mapId: room.mapId,
    maxPlayers: room.maxPlayers,
    isPrivate: room.isPrivate,
    isOfficial: room.isOfficial,
    serverName: room.serverName,
    mapsLocked: room.mapsLocked,
    npcProfile: room.npcProfile,
    ownerPlayerId: room.ownerPlayerId,
    npcsRemoved: room.npcsRemoved,
    mode: room.mode,
    teamSize: room.teamSize,
    match: buildMatchStateSnapshot(room, nowMs),
    players,
  };
}

function findRoomById(roomId: string): ServerRoom | undefined {
  for (const room of rooms.values()) {
    if (room.roomId === roomId) {
      return room;
    }
  }
  return undefined;
}

function resolveValidMaxPlayers(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return MAX_ROOM_PLAYERS;
  }
  return Math.min(MAX_ROOM_PLAYERS, Math.max(MIN_ROOM_PLAYERS, Math.floor(raw)));
}

function buildServerList(): ServerSummary[] {
  const list: ServerSummary[] = [];
  for (const room of rooms.values()) {
    const owner = room.isOfficial ? undefined : room.players.get(room.ownerPlayerId);
    list.push({
      roomId: room.roomId,
      ownerName: room.isOfficial ? (room.serverName ?? 'Official') : (owner?.name ?? 'Host'),
      serverName: room.serverName,
      isOfficial: room.isOfficial,
      mapsLocked: room.mapsLocked,
      playerCount: room.players.size,
      maxPlayers: room.maxPlayers,
      isPrivate: room.isPrivate,
      mapId: room.mapId,
      mode: room.mode,
      teamSize: room.teamSize,
      phase: room.phase,
      waitingNeeded: room.isOfficial ? 0 : Math.max(0, room.maxPlayers - room.players.size),
      createdAtMs: room.createdAtMs,
    });
  }
  list.sort((a, b) => {
    if (Boolean(a.isOfficial) !== Boolean(b.isOfficial)) {
      return a.isOfficial ? -1 : 1;
    }
    if (a.isOfficial && b.isOfficial) {
      if (a.mapId !== b.mapId) {
        return a.mapId === 'city' ? -1 : 1;
      }
      return a.roomId.localeCompare(b.roomId);
    }
    return b.createdAtMs - a.createdAtMs;
  });
  return list;
}

function broadcastServerList(io: SocketIOServer): void {
  io.to(LOBBY_SERVERS_ROOM).emit('lobby:servers', buildServerList());
}

function removePlayerFromRoomById(
  io: SocketIOServer,
  roomCode: string,
  playerId: string,
): boolean {
  const room = rooms.get(roomCode);
  if (!room) return false;

  const departing = room.players.get(playerId);
  if (!departing) return false;
  if (departing.disconnectGraceTimer) {
    clearTimeout(departing.disconnectGraceTimer);
    departing.disconnectGraceTimer = undefined;
  }
  clearCasterCrowdControls(io, room, departing);
  clearTargetCrowdControls(io, room, playerId);
  clearVampireAbsorbForPlayer(io, room, playerId);
  room.players.delete(playerId);

  if (room.players.size === 0) {
    if (!room.isOfficial) {
      rooms.delete(roomCode);
    }
    broadcastServerList(io);
    return true;
  }

  let newOwnerPlayerId: string | null = null;
  if (!room.isOfficial && room.ownerPlayerId === playerId) {
    let nextOwner: ServerPlayer | undefined;
    for (const candidate of room.players.values()) {
      if (!nextOwner || candidate.joinedAtMs < nextOwner.joinedAtMs) {
        nextOwner = candidate;
      }
    }
    if (nextOwner) {
      room.ownerPlayerId = nextOwner.playerId;
      newOwnerPlayerId = nextOwner.playerId;
    }
  }

  if (room.mode !== 'classic' && (room.phase === 'playing' || room.phase === 'round-end')) {
    const remainingPlayers = Array.from(room.players.values());
    if (room.mode === 'duel-1v1' && remainingPlayers.length === 1) {
      const winner = remainingPlayers[0];
      finishMatch(io, room, winner.team, [winner.playerId], winner.name, Date.now());
    } else if (room.mode === 'team-battle') {
      const hasA = remainingPlayers.some((p) => p.team === 'A');
      const hasB = remainingPlayers.some((p) => p.team === 'B');
      if (hasA !== hasB && remainingPlayers.length > 0) {
        const winTeam: TeamId = hasA ? 'A' : 'B';
        finishMatch(
          io,
          room,
          winTeam,
          remainingPlayers.filter((p) => p.team === winTeam).map((p) => p.playerId),
          winTeam === 'A' ? 'Team Blue' : 'Team Red',
          Date.now(),
        );
      }
    } else if (room.mode === 'ffa' && remainingPlayers.length === 1) {
      const winner = remainingPlayers[0];
      finishMatch(io, room, null, [winner.playerId], winner.name, Date.now());
    }
  } else if (
    room.mode !== 'classic' &&
    room.phase === 'selecting' &&
    room.players.size < room.maxPlayers
  ) {
    room.phase = 'waiting';
    for (const p of room.players.values()) {
      p.inSelector = true;
      p.alive = false;
      p.lastMotion = { ...p.lastMotion, inSelector: true, dead: false };
    }
  }

  const snapshot = buildRoomSnapshot(room);
  io.to(roomCode).emit('room:playerLeft', {
    playerId,
    playerName: departing.name,
    newOwnerPlayerId,
    room: snapshot,
  });
  io.to(roomCode).emit('room:update', snapshot);
  broadcastServerList(io);
  return true;
}

function removePlayerFromCurrentRoom(
  io: SocketIOServer,
  socket: Socket,
): void {
  const roomCode = socket.data.roomCode as string | undefined;
  const playerId = socket.data.playerId as string | undefined;
  if (!roomCode || !playerId) return;

  socket.data.roomCode = undefined;
  socket.data.playerId = undefined;
  void socket.leave(roomCode);

  removePlayerFromRoomById(io, roomCode, playerId);
}

function parseAllowedOrigins(): string[] | true {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw || raw === '*') return true;
  const parsed = raw
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, '').toLowerCase())
    .filter((entry) => entry.length > 0);
  return parsed.length > 0 ? parsed : true;
}

function isOriginAllowed(
  requestOrigin: string | undefined,
  allowed: string[] | true,
): boolean {
  if (allowed === true) return true;
  if (!requestOrigin) return true;
  const normalized = requestOrigin.trim().replace(/\/+$/, '').toLowerCase();
  for (const entry of allowed) {
    if (entry === normalized) return true;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(1); // '.domain.com'
      try {
        const parsed = new URL(normalized);
        if (
          parsed.hostname.endsWith(suffix) ||
          parsed.hostname === suffix.slice(1)
        ) {
          return true;
        }
      } catch {
        // Ignore malformed Origin header
      }
    }
  }
  return false;
}

export interface ValidatedGameState {
  selectedCharacterId: string;
  selectedSkinsByChar: Record<string, string>;
  unlockedSkins: string[];
  coins: number;
  stamina: number;
  maxStamina: number;
  staminaRegenDelayRemaining: number;
  sprintEnabled: boolean;
  flightEnabled: boolean;
  hp: number;
  maxHp: number;
  killStreak: number;
  activeAbilityLocked: boolean;
  invisibilityActive: boolean;
  forcefieldActive: boolean;
  updatedAtMs: number;
}

interface SessionRecord {
  sessionId: string;
  state: ValidatedGameState;
  lastTouchedMs: number;
  initialHydrated?: boolean;
  soloCoinWindowStartMs: number;
  soloCoinsInWindow: number;
}

const sessionStore = new Map<string, SessionRecord>();
const ttsAudioCache = new Map<string, Buffer>();
const ttsInFlight = new Map<string, Promise<Buffer | null>>();
const CHARACTER_NAME_PATTERN = /^[a-zA-Z0-9 .'\-&]{1,60}$/;
const TTS_CACHE_MAX_ENTRIES = 128;
const STATIC_VOICE_DIRS = [
  path.resolve(__dirname, 'public/assets/audio/voices'),
  path.resolve(DIST_DIR, 'assets/audio/voices'),
];
const STATIC_VOICE_ALIASES: Record<string, string> = {
  hela: 'hella',
  'white-hela': 'white-hella',
  agatha: 'agatha-harkness',
  'wanda-zombie': 'zombie-wanda',
};

function toVoiceSlug(name: string): string {
  const raw = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return STATIC_VOICE_ALIASES[raw] ?? raw;
}

async function loadStaticVoiceWav(name: string): Promise<Buffer | null> {
  const slug = toVoiceSlug(name);
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return null;
  }
  for (const dir of STATIC_VOICE_DIRS) {
    const filePath = path.resolve(dir, `${slug}.wav`);
    if (!filePath.startsWith(dir + path.sep)) continue;
    try {
      const buf = await fs.promises.readFile(filePath);
      if (buf.length > 44) {
        return buf;
      }
    } catch {
      // File not present in this directory; continue
    }
  }
  return null;
}

let geminiClient: GoogleGenAI | null | undefined;
function getGeminiClient(): GoogleGenAI | null {
  if (geminiClient !== undefined) return geminiClient;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    geminiClient = null;
    return null;
  }
  geminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return geminiClient;
}

async function synthesizeCharacterNameWav(name: string): Promise<Buffer | null> {
  const cleanName = name.trim();
  if (!cleanName || !CHARACTER_NAME_PATTERN.test(cleanName)) {
    return null;
  }
  const cacheKey = cleanName.toLowerCase();
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const existing = ttsInFlight.get(cacheKey);
  if (existing) {
    return existing;
  }

  const staticWav = await loadStaticVoiceWav(cleanName);
  if (staticWav) {
    if (ttsAudioCache.size >= TTS_CACHE_MAX_ENTRIES) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) {
        ttsAudioCache.delete(oldestKey);
      }
    }
    ttsAudioCache.set(cacheKey, staticWav);
    return staticWav;
  }

  const ai = getGeminiClient();
  if (!ai) {
    return null;
  }

  const task = (async (): Promise<Buffer | null> => {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanName,
                speechMetadata: {
                  style: 'Deep, clear, natural male superhero game announcer',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Charon' },
            },
          },
        },
      });
      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return null;
      }
      const wavBuffer = Buffer.from(base64Audio, 'base64');
      if (wavBuffer.length <= 44) {
        return null;
      }
      if (ttsAudioCache.size >= TTS_CACHE_MAX_ENTRIES) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) {
          ttsAudioCache.delete(oldestKey);
        }
      }
      ttsAudioCache.set(cacheKey, wavBuffer);
      return wavBuffer;
    } catch (error) {
      console.warn('[TTS] Failed to synthesize character voice:', error);
      return null;
    } finally {
      ttsInFlight.delete(cacheKey);
    }
  })();

  ttsInFlight.set(cacheKey, task);
  return task;
}

function createDefaultState(): ValidatedGameState {
  return {
    selectedCharacterId: 'scarlet-witch',
    selectedSkinsByChar: {},
    unlockedSkins: [],
    coins: 0,
    stamina: MAX_STAMINA,
    maxStamina: MAX_STAMINA,
    staminaRegenDelayRemaining: 0,
    sprintEnabled: false,
    flightEnabled: false,
    hp: 250,
    maxHp: 250,
    killStreak: 0,
    activeAbilityLocked: false,
    invisibilityActive: false,
    forcefieldActive: false,
    updatedAtMs: Date.now(),
  };
}

function resolveSessionId(req: Request): string {
  const headerVal = req.header('x-session-id');
  if (headerVal && SESSION_ID_PATTERN.test(headerVal)) {
    return headerVal;
  }
  return crypto.randomUUID();
}

function getOrCreateSession(sessionId: string): SessionRecord {
  const existing = sessionStore.get(sessionId);
  if (existing) {
    existing.lastTouchedMs = Date.now();
    return existing;
  }
  if (sessionStore.size >= MAX_SESSIONS) {
    const oldestKey = sessionStore.keys().next().value;
    if (oldestKey) {
      sessionStore.delete(oldestKey);
    }
  }
  const now = Date.now();
  const created: SessionRecord = {
    sessionId,
    state: createDefaultState(),
    lastTouchedMs: now,
    initialHydrated: false,
    soloCoinWindowStartMs: now,
    soloCoinsInWindow: 0,
  };
  sessionStore.set(sessionId, created);
  return created;
}

function creditSessionCoins(sessionId: string | undefined, amount: number): void {
  if (
    !sessionId ||
    !SESSION_ID_PATTERN.test(sessionId) ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return;
  }
  const record = sessionStore.get(sessionId);
  if (!record) return;
  const now = Date.now();
  record.state = {
    ...record.state,
    coins: Math.min(MAX_COINS, record.state.coins + Math.floor(amount)),
    updatedAtMs: now,
  };
  record.lastTouchedMs = now;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function validateAndMergeState(
  record: SessionRecord,
  payload: unknown,
  nowMs = Date.now(),
): ValidatedGameState {
  const prev = record.state;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return prev;
  }
  const input = payload as Record<string, unknown>;

  const nextCharId =
    typeof input.selectedCharacterId === 'string' &&
    Object.prototype.hasOwnProperty.call(CHARACTER_MAX_HP, input.selectedCharacterId)
      ? input.selectedCharacterId
      : prev.selectedCharacterId;

  const maxHp = CHARACTER_MAX_HP[nextCharId] ?? 250;

  const canInitialHydrate =
    !record.initialHydrated && prev.coins === 0 && prev.unlockedSkins.length === 0;
  const nextUnlockedSet = new Set<string>(prev.unlockedSkins);
  if (Array.isArray(input.unlockedSkins)) {
    for (const skin of input.unlockedSkins) {
      if (typeof skin !== 'string' || !ALL_VALID_SKIN_IDS.has(skin)) continue;
      if (canInitialHydrate || (SKIN_PRICES[skin] ?? 0) === 0) {
        nextUnlockedSet.add(skin);
      }
    }
  }

  let nextCoins = prev.coins;
  if (typeof input.coins === 'number' && Number.isFinite(input.coins)) {
    const requestedCoins = Math.floor(clampFinite(input.coins, 0, MAX_COINS, prev.coins));
    const delta = requestedCoins - prev.coins;
    if (delta <= 0) {
      nextCoins = requestedCoins;
    } else if (canInitialHydrate && requestedCoins <= 1500) {
      nextCoins = requestedCoins;
    } else if (delta <= 200) {
      if (nowMs - record.soloCoinWindowStartMs >= 10_000) {
        record.soloCoinWindowStartMs = nowMs;
        record.soloCoinsInWindow = 0;
      }
      if (record.soloCoinsInWindow + delta <= 600) {
        record.soloCoinsInWindow += delta;
        nextCoins = requestedCoins;
      }
    }
  }
  record.initialHydrated = true;

  // Enforce skin purchase deduction strictly against authoritative session coins
  if (typeof input.purchaseSkinId === 'string' && ALL_VALID_SKIN_IDS.has(input.purchaseSkinId)) {
    const price = SKIN_PRICES[input.purchaseSkinId] ?? 0;
    if (!nextUnlockedSet.has(input.purchaseSkinId) && nextCoins >= price) {
      nextCoins = Math.max(0, nextCoins - price);
      nextUnlockedSet.add(input.purchaseSkinId);
    }
  }

  const nextSkinsByChar: Record<string, string> = { ...prev.selectedSkinsByChar };
  if (
    input.selectedSkinsByChar &&
    typeof input.selectedSkinsByChar === 'object' &&
    !Array.isArray(input.selectedSkinsByChar)
  ) {
    for (const [charId, skinId] of Object.entries(
      input.selectedSkinsByChar as Record<string, unknown>,
    )) {
      if (
        typeof skinId === 'string' &&
        CHARACTER_SKIN_IDS[charId]?.has(skinId)
      ) {
        const price = SKIN_PRICES[skinId] ?? 0;
        if (price === 0 || nextUnlockedSet.has(skinId)) {
          nextSkinsByChar[charId] = skinId;
        }
      }
    }
  }

  const nextStamina = clampFinite(input.stamina, 0, MAX_STAMINA, prev.stamina);
  const nextRegenDelay = clampFinite(
    input.staminaRegenDelayRemaining,
    0,
    STAMINA_REGEN_DELAY_SEC,
    prev.staminaRegenDelayRemaining,
  );
  // Stamina 0 forces sprint disabled
  const requestedSprint =
    typeof input.sprintEnabled === 'boolean' ? input.sprintEnabled : prev.sprintEnabled;
  const nextSprint = nextStamina > 0 ? requestedSprint : false;

  const nextFlight =
    typeof input.flightEnabled === 'boolean' ? input.flightEnabled : prev.flightEnabled;

  // Enforce Magneto flight rule: offensive ground abilities cannot coexist with flight shield
  const activeAbilityLocked =
    nextCharId === 'magneto'
      ? nextFlight
      : typeof input.activeAbilityLocked === 'boolean'
        ? input.activeAbilityLocked
        : prev.activeAbilityLocked;

  const nextHp = Math.round(clampFinite(input.hp, 0, maxHp, prev.hp));
  const nextStreak = Math.floor(clampFinite(input.killStreak, 0, 9999, prev.killStreak));

  // Enforce Invisible Woman rules: Invisibility works grounded or flying and cannot coexist with active Forcefield abilities
  const requestedForcefield =
    nextCharId === 'invisible-woman'
      ? typeof input.forcefieldActive === 'boolean'
        ? input.forcefieldActive
        : prev.forcefieldActive
      : false;
  const requestedInvisibility =
    nextCharId === 'invisible-woman' && !requestedForcefield
      ? typeof input.invisibilityActive === 'boolean'
        ? input.invisibilityActive
        : prev.invisibilityActive
      : false;

  return {
    selectedCharacterId: nextCharId,
    selectedSkinsByChar: nextSkinsByChar,
    unlockedSkins: Array.from(nextUnlockedSet),
    coins: nextCoins,
    stamina: Number(nextStamina.toFixed(2)),
    maxStamina: MAX_STAMINA,
    staminaRegenDelayRemaining: Number(nextRegenDelay.toFixed(3)),
    sprintEnabled: nextSprint,
    flightEnabled: nextFlight,
    hp: nextHp,
    maxHp,
    killStreak: nextStreak,
    activeAbilityLocked,
    invisibilityActive: requestedInvisibility,
    forcefieldActive: requestedForcefield,
    updatedAtMs: Date.now(),
  };
}

function ensureOfficialServersInitialized(): void {
  const now = Date.now();
  const defs: Array<{
    roomId: string;
    code: string;
    serverName: string;
    mapId: MapId;
  }> = [
    {
      roomId: 'official-city-plaza',
      code: 'OFCTY1',
      serverName: 'City Plaza',
      mapId: 'city',
    },
    {
      roomId: 'official-pvp-coliseum',
      code: 'OFPVP1',
      serverName: 'PvP Coliseum',
      mapId: 'pvp',
    },
  ];
  for (const def of defs) {
    if (rooms.has(def.code)) continue;
    const initialNpcRuntime = createRoomNpcRuntime(def.mapId, {
      banditsAndPrisonersOnly: true,
    });
    rooms.set(def.code, {
      roomId: def.roomId,
      code: def.code,
      mapId: def.mapId,
      maxPlayers: 8,
      isPrivate: false,
      isOfficial: true,
      serverName: def.serverName,
      mapsLocked: true,
      npcProfile: 'bandits-prisoners',
      ownerPlayerId: '',
      npcsRemoved: false,
      npcRuntimes: new Map([[def.mapId, initialNpcRuntime]]),
      nextImpactSeq: 1,
      createdAtMs: now,
      mode: 'classic',
      teamSize: 2,
      phase: 'playing',
      targetKills: 0,
      currentRound: 1,
      totalRounds: 1,
      roundsWonA: 0,
      roundsWonB: 0,
      killsA: 0,
      killsB: 0,
      roundKillsA: 0,
      roundKillsB: 0,
      roundEndsAtMs: 0,
      roundResetAtMs: 0,
      winnerTeam: null,
      winnerPlayerIds: [],
      winnerName: null,
      matchRewardGranted: false,
      players: new Map<string, ServerPlayer>(),
    });
  }
}

function attachMultiplayerSocketServer(httpServer: http.Server): SocketIOServer {
  ensureOfficialServersInitialized();

  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    pingInterval: 25000,
    pingTimeout: 60000,
    connectTimeout: 45000,
    maxHttpBufferSize: 128 * 1024,
    cors: {
      origin: (requestOrigin, callback) => {
        const allowed = parseAllowedOrigins();
        callback(null, isOriginAllowed(requestOrigin, allowed));
      },
      methods: ['GET', 'POST'],
      credentials: false,
    },
  });

  const MAX_GLOBAL_CHAT_HISTORY = 200;
  const globalChatHistory: ChatMessageEvent[] = [];

  const broadcastOnlineCount = (): void => {
    io.emit('presence:onlineCount', io.sockets.sockets.size);
  };

  io.on('connection', (socket: Socket) => {
    broadcastOnlineCount();

    if (globalChatHistory.length > 0) {
      socket.emit('chat:globalHistory', globalChatHistory);
    }

    socket.on('chat:message', (payload: { text?: string; scope?: string }) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player) return;

      if (!checkSocketActionRate(`chat:${socket.id}`, 20, 10_000)) return;
      const rawText = typeof payload?.text === 'string' ? payload.text.trim() : '';
      if (rawText.length === 0 || rawText.length > 160) return;
      const text = rawText.replace(/[\u0000-\u001F\u007F<>]/g, '');
      if (text.length === 0) return;

      const scope: 'room' | 'global' = payload?.scope === 'global' ? 'global' : 'room';
      const msg: ChatMessageEvent = {
        messageId: crypto.randomUUID(),
        playerId,
        playerName: player.name,
        text,
        scope,
        roomCode: room.code,
        mapId: player.mapId,
        serverTimeMs: Date.now(),
      };
      if (scope === 'global') {
        globalChatHistory.push(msg);
        if (globalChatHistory.length > MAX_GLOBAL_CHAT_HISTORY) {
          globalChatHistory.splice(0, globalChatHistory.length - MAX_GLOBAL_CHAT_HISTORY);
        }
        io.emit('chat:message', msg);
      } else {
        io.to(room.code).emit('chat:message', msg);
      }
    });

    socket.on('lobby:subscribe', () => {
      void socket.join(LOBBY_SERVERS_ROOM);
      socket.emit('lobby:servers', buildServerList());
    });

    socket.on('lobby:unsubscribe', () => {
      void socket.leave(LOBBY_SERVERS_ROOM);
    });

    socket.on(
      'room:create',
      (
        payload: {
          playerName?: string;
          characterId?: string;
          skinId?: string | null;
          mapId?: MapId;
          maxPlayers?: number;
          isPrivate?: boolean;
          mode?: GameModeKind;
          teamSize?: TeamSizeOption;
          sessionId?: string;
        },
        ack?: (res: RoomAckResult) => void,
      ) => {
        if (!checkSocketActionRate(socket.id, 10, 10_000)) {
          ack?.({
            ok: false,
            code: 'RATE_LIMITED',
            message: 'Too many requests. Wait a moment and try again.',
          });
          return;
        }
        let playerRoomCount = 0;
        for (const r of rooms.values()) {
          if (!r.isOfficial) playerRoomCount += 1;
        }
        if (playerRoomCount >= MAX_ACTIVE_ROOMS) {
          ack?.({
            ok: false,
            code: 'SERVER_ERROR',
            message: 'Server room capacity reached. Try again shortly.',
          });
          return;
        }

        const playerName = sanitizePlayerName(payload?.playerName);
        if (!playerName) {
          ack?.({
            ok: false,
            code: 'INVALID_NAME',
            message: 'Enter a name before creating a server.',
          });
          return;
        }

        removePlayerFromCurrentRoom(io, socket);

        const code = generateUniqueRoomCode();
        if (!code) {
          ack?.({
            ok: false,
            code: 'SERVER_ERROR',
            message: 'Could not allocate a unique room code.',
          });
          return;
        }

        const roomId = crypto.randomUUID();
        const playerId = crypto.randomUUID();
        const reconnectToken = crypto.randomBytes(24).toString('hex');
        const characterId = resolveValidCharacterId(payload?.characterId);
        const skinId = resolveValidSkinId(characterId, payload?.skinId);
        const maxHp = CHARACTER_MAX_HP[characterId] ?? 250;
        const mode = resolveValidMode(payload?.mode);
        const teamSize = resolveValidTeamSize(payload?.teamSize);
        const isGameMode = mode !== 'classic';
        const mapId: MapId = isGameMode ? 'pvp' : resolveValidMapId(payload?.mapId);
        const maxPlayers =
          mode === 'duel-1v1'
            ? 2
            : mode === 'team-battle'
              ? teamSize * 2
              : resolveValidMaxPlayers(payload?.maxPlayers);
        const isPrivate = Boolean(payload?.isPrivate);
        const playerSessionId =
          typeof payload?.sessionId === 'string' && SESSION_ID_PATTERN.test(payload.sessionId)
            ? payload.sessionId
            : undefined;
        if (playerSessionId) {
          getOrCreateSession(playerSessionId);
        }

        const now = Date.now();
        const player: ServerPlayer = {
          playerId,
          sessionId: playerSessionId,
          reconnectToken,
          socketId: socket.id,
          name: playerName,
          joinedAtMs: now,
          team: mode === 'duel-1v1' || mode === 'team-battle' ? 'A' : 'none',
          mapId,
          kills: 0,
          roundKills: 0,
          deaths: 0,
          characterId,
          skinId,
          hp: maxHp,
          maxHp,
          alive: false,
          inSelector: true,
          spawnProtected: true,
          spawnProtectedUntilMs: now + SPAWN_PROTECTION_MS,
          invulnerable: true,
          phaseImmuneUntilMs: 0,
          phaseImmuneCooldownUntilMs: 0,
          lastRespawnAtMs: 0,
          lastPhoenixReviveAtMs: 0,
          lastDesyncSyncAtMs: 0,
          ccLockedUntilMs: 0,
          ccImmuneUntilMs: 0,
          damageWindowStartMs: now,
          damageWindowTotal: 0,
          lastPotionHealAtMs: 0,
          shieldKind: null,
          shieldRemaining: 0,
          shieldExpiresAtMs: 0,
          silverAbsorbEnergy: 0,
          stolenAbilities: [],
          pendingAbsorbTargetId: null,
          activeCcEntries: new Map<string, ActiveCcEntry>(),
          lastHitByTarget: new Map<string, number>(),
          lastSeq: 0,
          serverSeq: 0,
          x: 0,
          y: 0.4,
          z: 0,
          yaw: 0,
          lastStateAtMs: 0,
          lastVfxAtMs: 0,
          lastCombatHitAtMs: 0,
          lastHealAtMs: 0,
          lastAttackerId: null,
          lastAttackedAtMs: 0,
          lastMotion: buildDefaultMotion(characterId, skinId),
        };

        const initialNpcRuntime = createRoomNpcRuntime(mapId);
        const room: ServerRoom = {
          roomId,
          code,
          mapId,
          maxPlayers,
          isPrivate,
          isOfficial: false,
          mapsLocked: isGameMode,
          npcProfile: 'default',
          ownerPlayerId: playerId,
          npcsRemoved: isGameMode,
          npcRuntimes: new Map([[mapId, initialNpcRuntime]]),
          nextImpactSeq: 1,
          createdAtMs: now,
          mode,
          teamSize,
          phase: isGameMode ? 'waiting' : 'playing',
          targetKills:
            mode === 'team-battle' || mode === 'ffa' ? MATCH_TARGET_KILLS : 0,
          currentRound: 1,
          totalRounds: mode === 'duel-1v1' ? 3 : 1,
          roundsWonA: 0,
          roundsWonB: 0,
          killsA: 0,
          killsB: 0,
          roundKillsA: 0,
          roundKillsB: 0,
          roundEndsAtMs: 0,
          roundResetAtMs: 0,
          winnerTeam: null,
          winnerPlayerIds: [],
          winnerName: null,
          matchRewardGranted: false,
          players: new Map([[playerId, player]]),
        };
        rooms.set(code, room);

        socket.data.roomCode = code;
        socket.data.playerId = playerId;
        void socket.leave(LOBBY_SERVERS_ROOM);
        void socket.join(code);

        ack?.({
          ok: true,
          playerId,
          reconnectToken,
          room: buildRoomSnapshot(room, now),
        });
        socket.emit('combat:vitals', buildVitalsEvent(player, now));
        socket.emit('npc:sync', {
          mapId: player.mapId,
          removed: room.npcsRemoved,
          npcs: serializeRoomNpcs(initialNpcRuntime),
          serverTimeMs: now,
        } satisfies NpcSyncPacket);
        broadcastServerList(io);
      },
    );

    socket.on(
      'room:join',
      (
        payload: {
          roomId?: string;
          code?: string;
          playerName?: string;
          characterId?: string;
          skinId?: string | null;
          mapId?: MapId;
          sessionId?: string;
        },
        ack?: (res: RoomAckResult) => void,
      ) => {
        if (!checkSocketActionRate(socket.id, 15, 10_000)) {
          ack?.({
            ok: false,
            code: 'RATE_LIMITED',
            message: 'Too many join attempts. Please wait a second.',
          });
          return;
        }

        const playerName = sanitizePlayerName(payload?.playerName);
        if (!playerName) {
          ack?.({
            ok: false,
            code: 'INVALID_NAME',
            message: 'Enter a name before joining a server.',
          });
          return;
        }

        const requestedRoomId =
          typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
        const normalizedCode =
          typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : '';

        let room: ServerRoom | undefined;
        if (requestedRoomId) {
          room = findRoomById(requestedRoomId);
          if (!room) {
            ack?.({
              ok: false,
              code: 'ROOM_NOT_FOUND',
              message: 'Server no longer exists.',
            });
            return;
          }
          if (room.isPrivate) {
            if (!ROOM_CODE_REGEX.test(normalizedCode)) {
              ack?.({
                ok: false,
                code: 'INVALID_CODE',
                message: 'Enter a valid 6-character server code.',
              });
              return;
            }
            if (room.code !== normalizedCode) {
              ack?.({
                ok: false,
                code: 'INVALID_CODE',
                message: 'Incorrect server code.',
              });
              return;
            }
          }
        } else {
          if (!ROOM_CODE_REGEX.test(normalizedCode)) {
            ack?.({
              ok: false,
              code: 'INVALID_CODE',
              message: 'Enter a valid 6-character server code.',
            });
            return;
          }
          room = rooms.get(normalizedCode);
          if (!room) {
            ack?.({
              ok: false,
              code: 'ROOM_NOT_FOUND',
              message: 'Server code not found or no longer active.',
            });
            return;
          }
        }

        const existingRoomCode = socket.data.roomCode as string | undefined;
        if (existingRoomCode === room.code) {
          const existingPlayerId = socket.data.playerId as string | undefined;
          const existingPlayer = existingPlayerId ? room.players.get(existingPlayerId) : undefined;
          if (existingPlayer) {
            ack?.({
              ok: true,
              playerId: existingPlayer.playerId,
              reconnectToken: existingPlayer.reconnectToken,
              room: buildRoomSnapshot(room),
            });
            return;
          }
        }

        if (room.players.size >= room.maxPlayers) {
          ack?.({
            ok: false,
            code: 'ROOM_FULL',
            message: `This server is full (${room.maxPlayers}/${room.maxPlayers} players).`,
          });
          return;
        }

        if (existingRoomCode) {
          removePlayerFromCurrentRoom(io, socket);
        }

        const playerId = crypto.randomUUID();
        const reconnectToken = crypto.randomBytes(24).toString('hex');
        const characterId = resolveValidCharacterId(payload?.characterId);
        const skinId = resolveValidSkinId(characterId, payload?.skinId);
        const maxHp = CHARACTER_MAX_HP[characterId] ?? 250;
        const now = Date.now();
        const playerSessionId =
          typeof payload?.sessionId === 'string' && SESSION_ID_PATTERN.test(payload.sessionId)
            ? payload.sessionId
            : undefined;
        if (playerSessionId) {
          getOrCreateSession(playerSessionId);
        }

        const assignedTeam = assignTeamForPlayer(room);
        const joinedMapId: MapId =
          room.mapsLocked || room.isOfficial
            ? room.mapId
            : room.mode !== 'classic'
              ? 'pvp'
              : payload?.mapId
                ? resolveValidMapId(payload.mapId)
                : room.mapId;
        const player: ServerPlayer = {
          playerId,
          sessionId: playerSessionId,
          reconnectToken,
          socketId: socket.id,
          name: playerName,
          joinedAtMs: now,
          team: assignedTeam,
          mapId: joinedMapId,
          kills: 0,
          roundKills: 0,
          deaths: 0,
          characterId,
          skinId,
          hp: maxHp,
          maxHp,
          alive: false,
          inSelector: true,
          spawnProtected: true,
          spawnProtectedUntilMs: now + SPAWN_PROTECTION_MS,
          invulnerable: true,
          phaseImmuneUntilMs: 0,
          phaseImmuneCooldownUntilMs: 0,
          lastRespawnAtMs: 0,
          lastPhoenixReviveAtMs: 0,
          lastDesyncSyncAtMs: 0,
          ccLockedUntilMs: 0,
          ccImmuneUntilMs: 0,
          damageWindowStartMs: now,
          damageWindowTotal: 0,
          lastPotionHealAtMs: 0,
          shieldKind: null,
          shieldRemaining: 0,
          shieldExpiresAtMs: 0,
          silverAbsorbEnergy: 0,
          stolenAbilities: [],
          pendingAbsorbTargetId: null,
          activeCcEntries: new Map<string, ActiveCcEntry>(),
          lastHitByTarget: new Map<string, number>(),
          lastSeq: 0,
          serverSeq: 0,
          x: 0,
          y: 0.4,
          z: 0,
          yaw: 0,
          lastStateAtMs: 0,
          lastVfxAtMs: 0,
          lastCombatHitAtMs: 0,
          lastHealAtMs: 0,
          lastAttackerId: null,
          lastAttackedAtMs: 0,
          lastMotion: buildDefaultMotion(characterId, skinId),
        };
        room.players.set(playerId, player);

        if (room.mode !== 'classic' && room.phase === 'waiting' && room.players.size >= room.maxPlayers) {
          room.phase = 'selecting';
          for (const p of room.players.values()) {
            p.inSelector = true;
            p.alive = false;
          }
        }

        socket.data.roomCode = room.code;
        socket.data.playerId = playerId;
        void socket.leave(LOBBY_SERVERS_ROOM);
        void socket.join(room.code);

        const snapshot = buildRoomSnapshot(room, now);
        ack?.({
          ok: true,
          playerId,
          reconnectToken,
          room: snapshot,
        });

        socket.to(room.code).emit('room:playerJoined', {
          playerId,
          playerName: player.name,
          room: snapshot,
        });
        io.to(room.code).emit('room:update', snapshot);
        socket.emit('combat:vitals', buildVitalsEvent(player, now));
        const joinNpcRuntime = getOrCreateNpcRuntime(room, player.mapId);
        socket.emit('npc:sync', {
          mapId: player.mapId,
          removed: room.npcsRemoved,
          npcs: serializeRoomNpcs(joinNpcRuntime),
          serverTimeMs: now,
        } satisfies NpcSyncPacket);
        broadcastServerList(io);

        for (const existingPlayer of room.players.values()) {
          if (existingPlayer.playerId === playerId || existingPlayer.mapId !== player.mapId) {
            continue;
          }
          existingPlayer.serverSeq += 1;
          const stateMsg: RemotePlayerStateUpdate = {
            ...existingPlayer.lastMotion,
            justJumped: false,
            landImpactSpeed: 0,
            hp: existingPlayer.hp,
            maxHp: existingPlayer.maxHp,
            dead: !existingPlayer.inSelector && !existingPlayer.alive,
            ragdoll: !existingPlayer.inSelector && existingPlayer.lastMotion.ragdoll,
            inSelector: existingPlayer.inSelector,
            spawnProtected: now < existingPlayer.spawnProtectedUntilMs,
            shieldKind: existingPlayer.shieldKind,
            stolenAbilityId: getActiveStolenAbilityIds(existingPlayer, now)[0] ?? null,
            stolenAbilityIds: getActiveStolenAbilityIds(existingPlayer, now),
            seq: existingPlayer.serverSeq,
            playerId: existingPlayer.playerId,
            mapId: existingPlayer.mapId,
            serverTimeMs: now,
          };
          socket.emit('player:state', stateMsg);
          socket.emit('combat:vitals', buildVitalsEvent(existingPlayer, now));
          for (const entry of existingPlayer.activeCcEntries.values()) {
            if (entry.expiresAtMs > now) {
              socket.emit('combat:cc', entry.packet);
            }
          }
        }
      },
    );

    socket.on(
      'room:rejoin',
      (
        payload: { code?: string; playerId?: string; reconnectToken?: string },
        ack?: (res: RoomAckResult) => void,
      ) => {
        const normalizedCode =
          typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : '';
        const playerId = typeof payload?.playerId === 'string' ? payload.playerId : '';
        const reconnectToken =
          typeof payload?.reconnectToken === 'string' ? payload.reconnectToken : '';
        if (!ROOM_CODE_REGEX.test(normalizedCode) || !playerId || !reconnectToken) {
          ack?.({
            ok: false,
            code: 'INVALID_CODE',
            message: 'Missing reconnect credentials.',
          });
          return;
        }
        const room = rooms.get(normalizedCode);
        const existing = room?.players.get(playerId);
        if (!room || !existing || existing.reconnectToken !== reconnectToken) {
          ack?.({
            ok: false,
            code: 'ROOM_NOT_FOUND',
            message: 'Session expired. Rejoin with the server code.',
          });
          return;
        }

        if (existing.disconnectGraceTimer) {
          clearTimeout(existing.disconnectGraceTimer);
          existing.disconnectGraceTimer = undefined;
        }
        existing.socketId = socket.id;
        existing.lastSeq = 0;
        socket.data.roomCode = room.code;
        socket.data.playerId = existing.playerId;
        void socket.join(room.code);

        const now = Date.now();
        const snapshot = buildRoomSnapshot(room);
        ack?.({
          ok: true,
          playerId: existing.playerId,
          reconnectToken: existing.reconnectToken,
          room: snapshot,
        });
        io.to(room.code).emit('room:update', snapshot);
        socket.emit('combat:vitals', buildVitalsEvent(existing, now));
        const rejoinNpcRuntime = getOrCreateNpcRuntime(room, existing.mapId);
        socket.emit('npc:sync', {
          mapId: existing.mapId,
          removed: room.npcsRemoved,
          npcs: serializeRoomNpcs(rejoinNpcRuntime),
          serverTimeMs: now,
        } satisfies NpcSyncPacket);
        for (const other of room.players.values()) {
          if (other.playerId === existing.playerId || other.mapId !== existing.mapId) continue;
          other.serverSeq += 1;
          socket.emit('player:state', {
            ...other.lastMotion,
            justJumped: false,
            landImpactSpeed: 0,
            hp: other.hp,
            maxHp: other.maxHp,
            dead: !other.inSelector && !other.alive,
            ragdoll: !other.inSelector && other.lastMotion.ragdoll,
            inSelector: other.inSelector,
            spawnProtected: now < other.spawnProtectedUntilMs,
            shieldKind: other.shieldKind,
            stolenAbilityId: getActiveStolenAbilityIds(other, now)[0] ?? null,
            stolenAbilityIds: getActiveStolenAbilityIds(other, now),
            seq: other.serverSeq,
            playerId: other.playerId,
            mapId: other.mapId,
            serverTimeMs: now,
          });
          socket.emit('combat:vitals', buildVitalsEvent(other, now));
          for (const entry of other.activeCcEntries.values()) {
            if (entry.expiresAtMs > now) {
              socket.emit('combat:cc', entry.packet);
            }
          }
        }
      },
    );

    socket.on('room:leave', (ack?: (res: GenericAckResult) => void) => {
      removePlayerFromCurrentRoom(io, socket);
      ack?.({ ok: true });
    });

    socket.on(
      'room:reenter',
      (
        ack?: (res: { ok: true; room: RoomSnapshot } | { ok: false; message: string }) => void,
      ) => {
        const roomCode = socket.data.roomCode as string | undefined;
        const playerId = socket.data.playerId as string | undefined;
        if (!roomCode || !playerId) {
          ack?.({ ok: false, message: 'Not in a server room.' });
          return;
        }
        const room = rooms.get(roomCode);
        const player = room?.players.get(playerId);
        if (!room || !player || player.socketId !== socket.id) {
          ack?.({ ok: false, message: 'Server session not found.' });
          return;
        }

        const now = Date.now();
        clearCasterCrowdControls(io, room, player);
        clearTargetCrowdControls(io, room, player.playerId);
        clearVampireAbsorbForPlayer(io, room, player.playerId);

        player.inSelector = true;
        player.alive = false;
        player.ccLockedUntilMs = 0;
        player.ccImmuneUntilMs = 0;
        player.kills = 0;
        player.hp = player.maxHp;
        player.spawnProtected = true;
        player.spawnProtectedUntilMs = now + SPAWN_PROTECTION_MS;
        player.invulnerable = true;
        player.phaseImmuneUntilMs = 0;
        player.phaseImmuneCooldownUntilMs = 0;
        player.shieldKind = null;
        player.shieldRemaining = 0;
        player.shieldExpiresAtMs = 0;
        player.silverAbsorbEnergy = 0;
        clearPlayerStolenAbilities(player);
        player.pendingAbsorbTargetId = null;
        player.lastAttackerId = null;
        player.lastSeq = 0;
        player.serverSeq += 1;
        player.lastMotion = {
          ...buildDefaultMotion(player.characterId, player.skinId),
          seq: player.serverSeq,
        };

        emitToMap(
          io,
          room,
          player.mapId,
          'player:state',
          {
            ...player.lastMotion,
            justJumped: false,
            landImpactSpeed: 0,
            playerId: player.playerId,
            mapId: player.mapId,
            serverTimeMs: now,
          },
          socket.id,
        );
        emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));

        const snapshot = buildRoomSnapshot(room);
        io.to(room.code).emit('room:update', snapshot);
        ack?.({ ok: true, room: snapshot });
      },
    );

    socket.on(
      'room:kick',
      (
        rawPayload: unknown,
        ack?: (res: GenericAckResult) => void,
      ) => {
        const roomCode = socket.data.roomCode as string | undefined;
        const playerId = socket.data.playerId as string | undefined;
        if (!roomCode || !playerId) {
          ack?.({ ok: false, code: 'UNAUTHORIZED', message: 'Not in a server room.' });
          return;
        }
        const room = rooms.get(roomCode);
        if (!room) {
          ack?.({ ok: false, code: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (room.ownerPlayerId !== playerId) {
          ack?.({
            ok: false,
            code: 'UNAUTHORIZED',
            message: 'Only the server owner can kick players.',
          });
          return;
        }

        const targetPlayerId =
          rawPayload &&
          typeof rawPayload === 'object' &&
          !Array.isArray(rawPayload) &&
          typeof (rawPayload as { targetPlayerId?: unknown }).targetPlayerId === 'string'
            ? (rawPayload as { targetPlayerId: string }).targetPlayerId.trim()
            : '';

        if (!targetPlayerId || targetPlayerId === playerId) {
          ack?.({ ok: false, code: 'INVALID_TARGET', message: 'Invalid player to kick.' });
          return;
        }

        const target = room.players.get(targetPlayerId);
        if (!target) {
          ack?.({ ok: false, code: 'NOT_FOUND', message: 'Player is no longer in the server.' });
          return;
        }

        clearCasterCrowdControls(io, room, target);
        clearTargetCrowdControls(io, room, target.playerId);
        clearVampireAbsorbForPlayer(io, room, target.playerId);

        const targetSocket = io.sockets.sockets.get(target.socketId);
        room.players.delete(targetPlayerId);

        if (targetSocket) {
          targetSocket.data.roomCode = undefined;
          targetSocket.data.playerId = undefined;
          void targetSocket.leave(room.code);
          targetSocket.emit('room:kicked', {
            roomId: room.roomId,
            reason: 'You were kicked by the server owner.',
          });
        }

        const snapshot = buildRoomSnapshot(room);
        io.to(room.code).emit('room:playerLeft', {
          playerId: target.playerId,
          playerName: target.name,
          newOwnerPlayerId: null,
          kicked: true,
          room: snapshot,
        });
        io.to(room.code).emit('room:update', snapshot);
        broadcastServerList(io);
        ack?.({ ok: true });
      },
    );

    const handleSetNpcsRemoved = (
      desiredRemoved: boolean,
      ack?: (res: GenericAckResult) => void,
    ) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) {
        ack?.({ ok: false, code: 'UNAUTHORIZED', message: 'Not in a server room.' });
        return;
      }
      const room = rooms.get(roomCode);
      if (!room) {
        ack?.({ ok: false, code: 'ROOM_NOT_FOUND', message: 'Room not found.' });
        return;
      }
      if (room.ownerPlayerId !== playerId) {
        ack?.({
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Only the server owner can manage NPCs.',
        });
        return;
      }

      room.npcsRemoved = desiredRemoved;
      const now = Date.now();
      const snapshot = buildRoomSnapshot(room, now);
      io.to(room.code).emit('room:npcsRemoved', {
        removed: room.npcsRemoved,
        byPlayerId: playerId,
        room: snapshot,
      });
      for (const p of room.players.values()) {
        const rt = getOrCreateNpcRuntime(room, p.mapId);
        io.to(p.socketId).emit('npc:sync', {
          mapId: p.mapId,
          removed: room.npcsRemoved,
          npcs: serializeRoomNpcs(rt),
          serverTimeMs: now,
        } satisfies NpcSyncPacket);
      }
      io.to(room.code).emit('room:update', snapshot);
      ack?.({ ok: true });
    };

    socket.on('room:removeNpcs', (ack?: (res: GenericAckResult) => void) => {
      handleSetNpcsRemoved(true, ack);
    });

    socket.on(
      'room:toggleNpcs',
      (rawPayload: unknown, ack?: (res: GenericAckResult) => void) => {
        const roomCode = socket.data.roomCode as string | undefined;
        const room = roomCode ? rooms.get(roomCode) : undefined;
        const explicit =
          rawPayload &&
          typeof rawPayload === 'object' &&
          !Array.isArray(rawPayload) &&
          typeof (rawPayload as { removed?: unknown }).removed === 'boolean'
            ? (rawPayload as { removed: boolean }).removed
            : room
              ? !room.npcsRemoved
              : true;
        handleSetNpcsRemoved(explicit, ack);
      },
    );

    socket.on('player:setMap', (rawPayload: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player || player.socketId !== socket.id) return;
      if (room.mode !== 'classic' || room.mapsLocked || room.isOfficial) return;
      // Dead players cannot switch maps to bypass death/respawn
      if (!player.inSelector && !player.alive) return;

      const rawMap =
        rawPayload &&
        typeof rawPayload === 'object' &&
        !Array.isArray(rawPayload)
          ? (rawPayload as { mapId?: unknown }).mapId
          : undefined;
      const nextMapId = resolveValidMapId(rawMap);
      if (nextMapId === player.mapId) return;

      const now = Date.now();
      clearCasterCrowdControls(io, room, player);
      clearTargetCrowdControls(io, room, player.playerId);
      clearVampireAbsorbForPlayer(io, room, player.playerId);

      player.mapId = nextMapId;
      player.ccLockedUntilMs = 0;
      player.ccImmuneUntilMs = 0;
      player.lastSeq = 0;
      player.serverSeq += 1;
      if (player.inSelector) {
        player.hp = player.maxHp;
        player.alive = false;
        player.spawnProtected = true;
        player.spawnProtectedUntilMs = now + SPAWN_PROTECTION_MS;
        player.invulnerable = true;
      } else {
        // Preserve mid-combat HP & avoid granting free full-heal / fresh spawn protection
        player.hp = Math.max(1, Math.min(player.maxHp, player.hp));
        player.alive = true;
        player.spawnProtected = now < player.spawnProtectedUntilMs;
        player.invulnerable = false;
      }
      player.phaseImmuneUntilMs = 0;
      player.phaseImmuneCooldownUntilMs = 0;
      player.shieldKind = null;
      player.shieldRemaining = 0;
      player.shieldExpiresAtMs = 0;
      player.silverAbsorbEnergy = 0;
      player.pendingAbsorbTargetId = null;
      player.lastAttackerId = null;
      player.lastMotion = {
        ...buildDefaultMotion(player.characterId, player.skinId),
        hp: player.hp,
        inSelector: player.inSelector,
        dead: !player.inSelector && !player.alive,
        spawnProtected: player.spawnProtected,
        seq: player.serverSeq,
      };

      const snapshot = buildRoomSnapshot(room, now);
      io.to(room.code).emit('room:update', snapshot);
      socket.emit('combat:vitals', buildVitalsEvent(player, now));

      const mapNpcRuntime = getOrCreateNpcRuntime(room, nextMapId);
      socket.emit('npc:sync', {
        mapId: nextMapId,
        removed: room.npcsRemoved,
        npcs: serializeRoomNpcs(mapNpcRuntime),
        serverTimeMs: now,
      } satisfies NpcSyncPacket);

      emitToMap(
        io,
        room,
        nextMapId,
        'player:state',
        {
          ...player.lastMotion,
          justJumped: false,
          landImpactSpeed: 0,
          playerId: player.playerId,
          mapId: nextMapId,
          serverTimeMs: now,
        },
        socket.id,
      );
      emitToMap(io, room, nextMapId, 'combat:vitals', buildVitalsEvent(player, now), socket.id);

      for (const other of room.players.values()) {
        if (other.playerId === player.playerId || other.mapId !== nextMapId) continue;
        other.serverSeq += 1;
        socket.emit('player:state', {
          ...other.lastMotion,
          justJumped: false,
          landImpactSpeed: 0,
          hp: other.hp,
          maxHp: other.maxHp,
          dead: !other.inSelector && !other.alive,
          ragdoll: !other.inSelector && other.lastMotion.ragdoll,
          inSelector: other.inSelector,
          spawnProtected: now < other.spawnProtectedUntilMs,
          shieldKind: other.shieldKind,
          stolenAbilityId: getActiveStolenAbilityIds(other, now)[0] ?? null,
          stolenAbilityIds: getActiveStolenAbilityIds(other, now),
          seq: other.serverSeq,
          playerId: other.playerId,
          mapId: other.mapId,
          serverTimeMs: now,
        });
        socket.emit('combat:vitals', buildVitalsEvent(other, now));
        for (const entry of other.activeCcEntries.values()) {
          if (entry.expiresAtMs > now) {
            socket.emit('combat:cc', entry.packet);
          }
        }
      }
    });

    socket.on('player:selecting', (rawPayload: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player || player.socketId !== socket.id) return;

      const selecting = Boolean(
        rawPayload &&
          typeof rawPayload === 'object' &&
          !Array.isArray(rawPayload) &&
          (rawPayload as { selecting?: unknown }).selecting,
      );
      const now = Date.now();

      clearCasterCrowdControls(io, room, player);
      clearTargetCrowdControls(io, room, player.playerId);
      clearVampireAbsorbForPlayer(io, room, player.playerId);

      if (selecting) {
        player.inSelector = true;
        player.alive = false;
        player.invulnerable = true;
        player.phaseImmuneUntilMs = 0;
        player.phaseImmuneCooldownUntilMs = 0;
        player.shieldKind = null;
        player.shieldRemaining = 0;
        player.shieldExpiresAtMs = 0;
        player.silverAbsorbEnergy = 0;
        clearPlayerStolenAbilities(player);
        player.pendingAbsorbTargetId = null;
        player.lastAttackerId = null;
        player.serverSeq += 1;
        player.lastMotion = {
          ...player.lastMotion,
          dead: false,
          ragdoll: false,
          inSelector: true,
          shieldKind: null,
          sustainedFlags: 0,
          stolenAbilityId: null,
          stolenAbilityIds: [],
          seq: player.serverSeq,
        };
        emitToMap(
          io,
          room,
          player.mapId,
          'player:state',
          {
            ...player.lastMotion,
            justJumped: false,
            landImpactSpeed: 0,
            playerId: player.playerId,
            mapId: player.mapId,
            serverTimeMs: now,
          },
          socket.id,
        );
      } else {
        player.inSelector = false;
        player.alive = true;
        player.hp = player.maxHp;
        player.spawnProtected = true;
        player.spawnProtectedUntilMs = now + SPAWN_PROTECTION_MS;
        player.invulnerable = false;
        player.phaseImmuneUntilMs = 0;
        player.phaseImmuneCooldownUntilMs = 0;
        player.shieldKind = null;
        player.shieldRemaining = 0;
        player.shieldExpiresAtMs = 0;
        player.silverAbsorbEnergy = 0;
        clearPlayerStolenAbilities(player);
        player.pendingAbsorbTargetId = null;
        player.lastAttackerId = null;
        player.lastSeq = 0;
        player.serverSeq += 1;
        player.lastMotion = {
          ...player.lastMotion,
          hp: player.maxHp,
          dead: false,
          ragdoll: false,
          inSelector: false,
          spawnProtected: true,
          shieldKind: null,
          sustainedFlags: 0,
          stolenAbilityId: null,
          stolenAbilityIds: [],
          seq: player.serverSeq,
        };
        emitToMap(
          io,
          room,
          player.mapId,
          'player:state',
          {
            ...player.lastMotion,
            justJumped: false,
            landImpactSpeed: 0,
            playerId: player.playerId,
            mapId: player.mapId,
            serverTimeMs: now,
          },
          socket.id,
        );
        if (room.mode !== 'classic' && room.phase === 'selecting') {
          const allReady = Array.from(room.players.values()).every((p) => !p.inSelector);
          if (allReady) {
            room.phase = 'playing';
            if (room.mode === 'duel-1v1') {
              room.roundEndsAtMs = now + DUEL_ROUND_DURATION_MS;
            }
            io.to(room.code).emit('match:roundStart', {
              round: room.currentRound,
              match: buildMatchStateSnapshot(room, now),
            });
          }
        }
      }

      emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
      io.to(room.code).emit('room:update', buildRoomSnapshot(room, now));
    });

    socket.on('player:state', (rawPacket: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player || player.socketId !== socket.id) return;
      const rawInSelector =
        rawPacket &&
        typeof rawPacket === 'object' &&
        !Array.isArray(rawPacket)
          ? (rawPacket as { inSelector?: unknown }).inSelector
          : undefined;
      if (player.inSelector && rawInSelector !== false) return;

      const now = Date.now();
      const sanitized = sanitizeMotionPacket(player, rawPacket);
      if (!sanitized) return;

      const nextInSelector = Boolean(sanitized.inSelector);
      const isUrgentEdge =
        Boolean(sanitized.justJumped) ||
        (sanitized.landImpactSpeed ?? 0) > 0 ||
        sanitized.grounded !== player.lastMotion.grounded ||
        sanitized.flying !== player.lastMotion.flying ||
        sanitized.sprinting !== player.lastMotion.sprinting ||
        sanitized.superSpeed !== player.lastMotion.superSpeed ||
        sanitized.dead !== player.lastMotion.dead ||
        sanitized.ragdoll !== player.lastMotion.ragdoll ||
        nextInSelector !== player.inSelector ||
        sanitized.shieldKind !== player.shieldKind;

      if (!isUrgentEdge && now - player.lastStateAtMs < 12) return;

      // Drop out-of-order stale packets while allowing respawn/remount/time-advance resets
      const clientAdvancedReset =
        sanitized.clientTimeMs > player.lastMotion.clientTimeMs + 1200;
      if (
        !clientAdvancedReset &&
        sanitized.seq > 2 &&
        player.lastSeq > 0 &&
        sanitized.seq <= player.lastSeq &&
        player.lastSeq - sanitized.seq < 1000
      ) {
        return;
      }
      player.lastSeq = sanitized.seq;

      const characterChanged =
        player.characterId !== sanitized.characterId ||
        player.skinId !== sanitized.skinId;
      const returnedFromSelector = player.inSelector && !nextInSelector;
      const enteredSelector = !player.inSelector && nextInSelector;

      if (enteredSelector) {
        clearCasterCrowdControls(io, room, player);
        clearTargetCrowdControls(io, room, player.playerId);
        clearVampireAbsorbForPlayer(io, room, player.playerId);
        player.inSelector = true;
        player.alive = false;
        player.invulnerable = true;
        player.phaseImmuneUntilMs = 0;
        player.phaseImmuneCooldownUntilMs = 0;
        player.shieldKind = null;
        player.shieldRemaining = 0;
        player.shieldExpiresAtMs = 0;
        player.silverAbsorbEnergy = 0;
        clearPlayerStolenAbilities(player);
        player.pendingAbsorbTargetId = null;
        player.lastAttackerId = null;
        emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
      } else if (returnedFromSelector) {
        clearCasterCrowdControls(io, room, player);
        clearTargetCrowdControls(io, room, player.playerId);
        clearVampireAbsorbForPlayer(io, room, player.playerId);
        player.inSelector = false;
        player.characterId = sanitized.characterId;
        player.skinId = sanitized.skinId;
        player.maxHp = sanitized.maxHp;
        player.hp = sanitized.maxHp;
        player.alive = true;
        player.spawnProtectedUntilMs = now + SPAWN_PROTECTION_MS;
        player.invulnerable = false;
        player.phaseImmuneUntilMs = 0;
        player.phaseImmuneCooldownUntilMs = 0;
        player.shieldKind = null;
        player.shieldRemaining = 0;
        player.shieldExpiresAtMs = 0;
        player.silverAbsorbEnergy = 0;
        clearPlayerStolenAbilities(player);
        player.pendingAbsorbTargetId = null;
        player.lastAttackerId = null;
        emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
      } else {
        if (characterChanged) {
          // Appearance changes outside selector cannot revive dead players or grant free full-heal/spawn-protect
          player.characterId = sanitized.characterId;
          player.skinId = sanitized.skinId;
          player.maxHp = sanitized.maxHp;
          player.hp = player.alive ? Math.min(player.hp, sanitized.maxHp) : 0;
          emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
        }

        // Server tracks shield activation/deactivation only while alive
        const desiredShield = player.alive ? sanitized.shieldKind : null;
        if (desiredShield !== player.shieldKind) {
          if (desiredShield) {
            player.shieldKind = desiredShield;
            player.shieldRemaining = SHIELD_CAPACITIES[desiredShield] ?? 100;
            player.shieldExpiresAtMs =
              now + (SHIELD_DURATIONS_MS[desiredShield] ?? 12_000);
            if (desiredShield === 'silver-absorb') {
              player.silverAbsorbEnergy = 0;
            }
          } else {
            player.shieldKind = null;
            player.shieldRemaining = 0;
            player.shieldExpiresAtMs = 0;
            if (player.silverAbsorbEnergy > 0) {
              player.silverAbsorbEnergy = 0;
            }
          }
          emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
        } else if (
          player.shieldKind &&
          player.shieldExpiresAtMs > 0 &&
          now > player.shieldExpiresAtMs
        ) {
          player.shieldKind = null;
          player.shieldRemaining = 0;
          player.shieldExpiresAtMs = 0;
          emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
        }
      }

      // Bounded server-enforced phase immunity (prevents permanent godmode client tampering)
      if (!player.inSelector && player.alive && sanitized.phaseImmune) {
        if (player.phaseImmuneUntilMs === 0 && now >= player.phaseImmuneCooldownUntilMs) {
          player.phaseImmuneUntilMs = now + PHASE_IMMUNE_MAX_MS;
        }
        if (player.phaseImmuneUntilMs > 0 && now >= player.phaseImmuneUntilMs) {
          player.phaseImmuneCooldownUntilMs = now + PHASE_IMMUNE_COOLDOWN_MS;
          player.phaseImmuneUntilMs = 0;
        }
      } else if (player.phaseImmuneUntilMs > 0) {
        player.phaseImmuneCooldownUntilMs = now + PHASE_IMMUNE_COOLDOWN_MS;
        player.phaseImmuneUntilMs = 0;
      }

      const activeStolenIds = getActiveStolenAbilityIds(player, now);
      const isDeadState = !player.inSelector && !player.alive;

      // Never let a dead player's client overwrite authoritative death coordinates/yaw
      if (!isDeadState) {
        player.x = sanitized.x;
        player.y = sanitized.y;
        player.z = sanitized.z;
        player.yaw = sanitized.yaw;
      } else {
        if (!sanitized.dead && now - player.lastDesyncSyncAtMs >= 200) {
          player.lastDesyncSyncAtMs = now;
          socket.emit('combat:vitals', buildVitalsEvent(player, now));
        }
      }
      if (!player.inSelector && player.alive && sanitized.dead && now - player.lastRespawnAtMs < 1800) {
        if (now - player.lastDesyncSyncAtMs >= 200) {
          player.lastDesyncSyncAtMs = now;
          socket.emit('combat:vitals', buildVitalsEvent(player, now));
        }
      }

      player.lastStateAtMs = now;
      player.invulnerable =
        player.inSelector || (player.alive && player.phaseImmuneUntilMs > now);
      player.spawnProtected = now < player.spawnProtectedUntilMs;

      // Authoritative fields override client values before storing/relaying
      player.serverSeq += 1;
      const authoritativeMotion: PlayerMotionPacket = {
        ...sanitized,
        x: isDeadState ? player.x : sanitized.x,
        y: isDeadState ? player.y : sanitized.y,
        z: isDeadState ? player.z : sanitized.z,
        yaw: isDeadState ? player.yaw : sanitized.yaw,
        justJumped: false,
        landImpactSpeed: 0,
        vx: isDeadState ? 0 : sanitized.vx,
        vy: isDeadState ? 0 : sanitized.vy,
        vz: isDeadState ? 0 : sanitized.vz,
        localForward: isDeadState ? 0 : sanitized.localForward,
        localRight: isDeadState ? 0 : sanitized.localRight,
        turnVelocity: isDeadState ? 0 : sanitized.turnVelocity,
        sprinting: isDeadState ? false : sanitized.sprinting,
        flying: isDeadState ? false : sanitized.flying,
        superSpeed: isDeadState ? false : sanitized.superSpeed,
        invisible: isDeadState ? false : sanitized.invisible,
        darkholdOpen: isDeadState ? false : sanitized.darkholdOpen,
        crownMode: isDeadState ? false : sanitized.crownMode,
        wingsVisible: isDeadState ? false : sanitized.wingsVisible,
        swordHeld: isDeadState ? false : sanitized.swordHeld,
        ritualPhase: isDeadState ? 'idle' : sanitized.ritualPhase,
        sustainedFlags: isDeadState || player.inSelector ? 0 : sanitized.sustainedFlags,
        hp: player.hp,
        maxHp: player.maxHp,
        dead: isDeadState,
        ragdoll: !player.inSelector && (sanitized.ragdoll || isDeadState),
        inSelector: player.inSelector,
        spawnProtected: player.spawnProtected,
        phaseImmune: !isDeadState && !player.inSelector && player.invulnerable,
        shieldKind: isDeadState ? null : player.shieldKind,
        stolenAbilityId: activeStolenIds[0] ?? null,
        stolenAbilityIds: activeStolenIds,
        seq: player.serverSeq,
      };
      player.lastMotion = authoritativeMotion;

      const relay: RemotePlayerStateUpdate = {
        ...authoritativeMotion,
        justJumped: isDeadState ? false : Boolean(sanitized.justJumped),
        landImpactSpeed: isDeadState ? 0 : (sanitized.landImpactSpeed ?? 0),
        playerId,
        mapId: player.mapId,
        serverTimeMs: now,
      };
      emitToMap(io, room, player.mapId, 'player:state', relay, socket.id);

      if (characterChanged || returnedFromSelector || enteredSelector) {
        io.to(room.code).emit('room:update', buildRoomSnapshot(room));
      }
    });

    socket.on('player:abilityVfx', (rawVfx: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player) return;

      const now = Date.now();
      if (!checkSocketActionRate(`vfx:${socket.id}`, 240, 1000)) return;
      if (!rawVfx || typeof rawVfx !== 'object' || Array.isArray(rawVfx)) return;
      const v = rawVfx as Partial<AbilityVfxPacket>;
      const isPhoenixReviveVfx = v.abilityId === 'phoenix-revive';
      if (player.inSelector && v.kind !== 'respawn') return;
      if (
        !player.alive &&
        v.kind !== 'death' &&
        v.kind !== 'respawn' &&
        !(isPhoenixReviveVfx && now - player.lastRespawnAtMs < 1500)
      ) {
        return;
      }
      if (
        now < player.ccLockedUntilMs &&
        v.kind !== 'death' &&
        v.kind !== 'respawn' &&
        v.stage !== 'stop'
      ) {
        return;
      }

      if (
        typeof v.originX !== 'number' ||
        !Number.isFinite(v.originX) ||
        typeof v.originY !== 'number' ||
        !Number.isFinite(v.originY) ||
        typeof v.originZ !== 'number' ||
        !Number.isFinite(v.originZ)
      ) {
        return;
      }

      if (typeof v.kind !== 'string' || !VALID_VFX_KINDS.has(v.kind)) return;

      let originX = clampFinite(v.originX, -WORLD_POS_BOUND, WORLD_POS_BOUND, player.x);
      let originY = clampFinite(v.originY, -20, 180, player.y);
      let originZ = clampFinite(v.originZ, -WORLD_POS_BOUND, WORLD_POS_BOUND, player.z);
      if (v.kind !== 'teleport' && v.kind !== 'respawn' && !isPhoenixReviveVfx) {
        const dx = originX - player.x;
        const dy = originY - player.y;
        const dz = originZ - player.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 42 && dist > 0) {
          const s = 42 / dist;
          originX = player.x + dx * s;
          originY = player.y + dy * s;
          originZ = player.z + dz * s;
        }
      }

      player.lastVfxAtMs = now;
      const packet: AbilityVfxPacket = {
        playerId,
        mapId: player.mapId,
        kind: v.kind,
        abilityId: typeof v.abilityId === 'string' ? v.abilityId.slice(0, 40) : undefined,
        characterId:
          typeof v.characterId === 'string'
            ? resolveValidCharacterId(v.characterId)
            : player.characterId,
        skinId:
          v.skinId === null
            ? null
            : typeof v.skinId === 'string' && ALL_VALID_SKIN_IDS.has(v.skinId)
              ? v.skinId
              : player.skinId,
        stage: typeof v.stage === 'string' ? v.stage.slice(0, 32) : undefined,
        hand:
          v.hand === 'left' || v.hand === 'right' || v.hand === 'both'
            ? v.hand
            : undefined,
        targetPlayerId:
          typeof v.targetPlayerId === 'string' ? v.targetPlayerId.slice(0, 64) : undefined,
        targetId:
          typeof v.targetId === 'string' ? v.targetId.slice(0, 64) : undefined,
        castName: typeof v.castName === 'string' ? v.castName.slice(0, 40) : undefined,
        castDuration:
          typeof v.castDuration === 'number' && Number.isFinite(v.castDuration)
            ? clampFinite(v.castDuration, 0.05, 5.0, 0.35)
            : undefined,
        duration:
          typeof v.duration === 'number' && Number.isFinite(v.duration)
            ? clampFinite(v.duration, 0.05, 16.0, 1.0)
            : undefined,
        scale:
          typeof v.scale === 'number' && Number.isFinite(v.scale)
            ? clampFinite(v.scale, 0.2, 5.0, 1.0)
            : undefined,
        originX,
        originY,
        originZ,
        targetX:
          typeof v.targetX === 'number' && Number.isFinite(v.targetX)
            ? clampFinite(v.targetX, -WORLD_POS_BOUND, WORLD_POS_BOUND, player.x)
            : undefined,
        targetY:
          typeof v.targetY === 'number' && Number.isFinite(v.targetY)
            ? clampFinite(v.targetY, -20, 180, player.y)
            : undefined,
        targetZ:
          typeof v.targetZ === 'number' && Number.isFinite(v.targetZ)
            ? clampFinite(v.targetZ, -WORLD_POS_BOUND, WORLD_POS_BOUND, player.z)
            : undefined,
        colorHex:
          typeof v.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.colorHex)
            ? v.colorHex
            : undefined,
        radius:
          typeof v.radius === 'number' && Number.isFinite(v.radius)
            ? clampFinite(v.radius, 0.4, 28, 3.5)
            : undefined,
      };
      emitToMap(io, room, player.mapId, 'player:abilityVfx', packet, socket.id);
    });

    socket.on('combat:hit', (rawHit: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const attacker = room.players.get(playerId);
      if (!attacker || !attacker.alive || attacker.inSelector) return;

      const now = Date.now();
      if (now < attacker.ccLockedUntilMs) return;
      if (!checkSocketActionRate(`hit:${socket.id}`, 120, 1000)) return;
      if (!rawHit || typeof rawHit !== 'object' || Array.isArray(rawHit)) return;
      const hit = rawHit as Partial<CombatHitRequest>;

      if (typeof hit.targetPlayerId !== 'string' || hit.targetPlayerId === playerId) {
        return;
      }
      const target = room.players.get(hit.targetPlayerId);
      if (
        !target ||
        !target.alive ||
        target.inSelector ||
        target.mapId !== attacker.mapId ||
        now < target.spawnProtectedUntilMs ||
        target.invulnerable ||
        target.shieldKind === 'magneto-shield'
      ) {
        return;
      }
      if (areTeammates(room, attacker, target)) return;

      const hitDist = Math.hypot(
        target.x - attacker.x,
        target.y - attacker.y,
        target.z - attacker.z,
      );
      const maxHitDist = hit.kind === 'punch' ? 6.5 : 74;
      if (hitDist > maxHitDist) return;
      if (hit.kind === 'punch' && Math.abs(target.y - attacker.y) > 4.2) return;
      if (Math.abs(target.y - attacker.y) > 48) return;

      const numericCheck = [hit.damage, hit.hitDirX, hit.hitDirY, hit.hitDirZ];
      for (const val of numericCheck) {
        if (typeof val !== 'number' || !Number.isFinite(val)) return;
      }

      const rawDamageInput = clampFinite(hit.damage, 0, 110, 0);
      const agathaShieldActive =
        target.shieldKind === 'agatha-shield' && now <= target.shieldExpiresAtMs;
      const ccBlocked = now < target.ccImmuneUntilMs || agathaShieldActive;
      const ragdollSec = ccBlocked ? 0 : clampFinite(hit.ragdollSec, 0, 2.2, 0);
      const knockX = agathaShieldActive ? 0 : clampFinite(hit.knockX, -28, 28, 0);
      const knockY = agathaShieldActive ? 0 : clampFinite(hit.knockY, -28, 28, 0);
      const knockZ = agathaShieldActive ? 0 : clampFinite(hit.knockZ, -28, 28, 0);
      const burnSec = agathaShieldActive ? 0 : clampFinite(hit.burnSec, 0, 6, 0);
      const burnDps = agathaShieldActive ? 0 : clampFinite(hit.burnDps, 0, 15, 0);
      const paralyzeSec = ccBlocked ? 0 : clampFinite(hit.paralyzeSec, 0, 2.2, 0);
      const headacheSec = agathaShieldActive ? 0 : clampFinite(hit.headacheSec, 0, 4.0, 0);
      const pushOnly = Boolean(hit.pushOnly);
      const isBeam = Boolean(hit.isBeam);

      if (
        rawDamageInput <= 0 &&
        ragdollSec <= 0 &&
        paralyzeSec <= 0 &&
        headacheSec <= 0 &&
        burnSec <= 0 &&
        Math.hypot(knockX, knockY, knockZ) <= 0.05
      ) {
        return;
      }

      const lastTargetHit = attacker.lastHitByTarget.get(target.playerId) ?? 0;
      const minTargetGapMs = isBeam ? 20 : 55;
      if (rawDamageInput > 0 && now - lastTargetHit < minTargetGapMs) return;

      let rawDamage = rawDamageInput;
      if (rawDamage > 0) {
        if (now - attacker.damageWindowStartMs >= 1000) {
          attacker.damageWindowStartMs = now;
          attacker.damageWindowTotal = 0;
        }
        if (attacker.damageWindowTotal >= 260) return;
        rawDamage = Math.min(rawDamage, 260 - attacker.damageWindowTotal);
        attacker.damageWindowTotal += rawDamage;
      }

      attacker.lastCombatHitAtMs = now;
      if (rawDamage > 0) {
        attacker.lastHitByTarget.set(target.playerId, now);
      }
      target.lastAttackerId = attacker.playerId;
      target.lastAttackedAtMs = now;

      let serverAppliedDamage = 0;
      if (rawDamage > 0) {
        const res = applyServerDamage(
          io,
          room,
          target,
          rawDamage,
          attacker,
          isBeam,
          now,
        );
        serverAppliedDamage = res.appliedHpDamage;
      }

      if (!agathaShieldActive && (ragdollSec > 0.15 || paralyzeSec >= 0.4)) {
        target.ccImmuneUntilMs = Math.max(
          target.ccImmuneUntilMs,
          now + Math.round(Math.max(ragdollSec, paralyzeSec) * 1000) + 1400,
        );
      }

      const dirLen = Math.hypot(hit.hitDirX!, hit.hitDirY!, hit.hitDirZ!) || 1;
      const requestedIntensity: ImpactIntensity | undefined =
        hit.intensity === 'light' ||
        hit.intensity === 'medium' ||
        hit.intensity === 'heavy' ||
        hit.intensity === 'extreme' ||
        hit.intensity === 'custom'
          ? hit.intensity
          : undefined;
      const hasKnock = Math.hypot(knockX, knockY, knockZ) > 0.05 || ragdollSec > 0.15;
      const resolvedBallistic = hasKnock
        ? resolveBallisticImpulse(knockX, knockY, knockZ, {
            intensity: requestedIntensity,
            wasGrounded: !target.lastMotion.flying && target.lastMotion.grounded,
          })
        : { vx: knockX, vy: knockY, vz: knockZ, horizSpeed: 0, intensity: 'light' as ImpactIntensity, shouldLaunchAirborne: false };

      const finalKnockX = Math.round(resolvedBallistic.vx * 1000) / 1000;
      const finalKnockY = Math.round(resolvedBallistic.vy * 1000) / 1000;
      const finalKnockZ = Math.round(resolvedBallistic.vz * 1000) / 1000;
      const impactSeq = room.nextImpactSeq++;
      const impactId = `imp-${impactSeq}`;
      const seed = hashSeed(`${room.code}:${impactId}:${attacker.playerId}:${target.playerId}:${now}`);
      const intensity: ImpactIntensity =
        requestedIntensity ??
        inferImpactIntensity(
          Math.hypot(finalKnockX, finalKnockZ),
          finalKnockY,
          ragdollSec,
        );

      const effect: CombatEffectEvent = {
        impactId,
        clientImpactId:
          typeof hit.clientImpactId === 'string'
            ? hit.clientImpactId.slice(0, 64)
            : undefined,
        seed,
        serverTimeMs: now,
        ragdollUntilServerTimeMs:
          ragdollSec > 0.15 ? now + Math.round(ragdollSec * 1000) : 0,
        intensity,
        attackerPlayerId: attacker.playerId,
        targetPlayerId: target.playerId,
        damage: Math.round(rawDamage * 10) / 10,
        serverAppliedDamage: Math.round(serverAppliedDamage * 10) / 10,
        remainingHp: Math.round(target.hp * 10) / 10,
        hitDirX: hit.hitDirX! / dirLen,
        hitDirY: hit.hitDirY! / dirLen,
        hitDirZ: hit.hitDirZ! / dirLen,
        ragdollSec,
        knockX: finalKnockX,
        knockY: finalKnockY,
        knockZ: finalKnockZ,
        kind:
          hit.kind === 'weapon' ||
          hit.kind === 'punch' ||
          hit.kind === 'pistol' ||
          hit.kind === 'ai-ability'
            ? hit.kind
            : 'ai-ability',
        isBeam,
        burnSec,
        burnDps,
        paralyzeSec,
        headacheSec,
        pushOnly,
      };

      emitToMap(io, room, target.mapId, 'combat:effect', effect);
    });

    socket.on('combat:heal', (rawHeal: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player || !player.alive || player.inSelector) return;
      const now = Date.now();
      if (now < player.ccLockedUntilMs) return;
      if (now - player.lastHealAtMs < 250) return;
      if (!rawHeal || typeof rawHeal !== 'object' || Array.isArray(rawHeal)) return;
      const req = rawHeal as Partial<CombatHealRequest>;
      const source = typeof req.source === 'string' ? req.source.trim() : '';
      if (!VALID_HEAL_SOURCES.has(source)) return;

      const isOtherTarget =
        typeof req.targetPlayerId === 'string' && req.targetPlayerId !== playerId;
      if (isOtherTarget && source !== 'forcefield-protection') return;

      const target = isOtherTarget
        ? room.players.get(req.targetPlayerId!)
        : player;
      if (!target || !target.alive || target.inSelector || target.mapId !== player.mapId) return;

      let maxAllowedHeal = 0;
      if (source === 'potion') {
        if (now - player.lastPotionHealAtMs < 2500) return;
        maxAllowedHeal = 60;
      } else if (source === 'forcefield-protection') {
        if (player.characterId !== 'invisible-woman') return;
        if (
          isOtherTarget &&
          Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z) > 32
        ) {
          return;
        }
        maxAllowedHeal = 25;
      } else if (source === 'agatha-shield-hit') {
        maxAllowedHeal = 5;
      } else if (source === 'agatha-drain' || source === 'supreme-drain') {
        maxAllowedHeal = 25;
      } else {
        maxAllowedHeal = 35;
      }

      const amount = clampFinite(req.amount, 0, Math.min(maxAllowedHeal, target.maxHp), 0);
      if (amount <= 0) return;
      player.lastHealAtMs = now;
      if (source === 'potion') {
        player.lastPotionHealAtMs = now;
      }
      target.hp = Math.min(target.maxHp, target.hp + amount);
      target.lastMotion = { ...target.lastMotion, hp: target.hp };
      emitToMap(io, room, target.mapId, 'combat:vitals', buildVitalsEvent(target, now));
    });

    socket.on('combat:npcDamage', (_rawDmg: unknown) => {
      // Authoritative server NPC simulation (serverNpcSim) owns all NPC -> player damage.
      return;
    });

    socket.on('combat:cc', (rawCc: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const caster = room?.players.get(playerId);
      if (!room || !caster) return;
      if (!rawCc || typeof rawCc !== 'object' || Array.isArray(rawCc)) return;
      const cc = rawCc as Partial<CombatCrowdControlPacket>;
      if (
        typeof cc.targetPlayerId !== 'string' ||
        cc.targetPlayerId === playerId ||
        typeof cc.kind !== 'string' ||
        !VALID_CC_KINDS.has(cc.kind)
      ) {
        return;
      }
      const target = room.players.get(cc.targetPlayerId);
      if (!target || target.mapId !== caster.mapId) return;
      if (areTeammates(room, caster, target)) return;
      const now = Date.now();
      const active = Boolean(cc.active) && cc.kind !== 'clear';
      const isHardCc =
        HARD_CC_KINDS.has(cc.kind) ||
        (cc.kind === 'forcefield' &&
          (cc.forcefieldMode === 'locked' || cc.forcefieldMode === 'suffocation'));
      const ccKeyCheck = `${target.playerId}:${cc.kind}`;
      const isRefreshingExistingChannel = caster.activeCcEntries.has(ccKeyCheck);
      if (
        active &&
        (!caster.alive ||
          caster.inSelector ||
          now < caster.ccLockedUntilMs ||
          !target.alive ||
          target.inSelector ||
          now < target.spawnProtectedUntilMs ||
          (isHardCc && !isRefreshingExistingChannel && now < target.ccImmuneUntilMs) ||
          target.invulnerable ||
          target.shieldKind === 'magneto-shield' ||
          Math.hypot(target.x - caster.x, target.y - caster.y, target.z - caster.z) > 45)
      ) {
        return;
      }

      const maxDurationMs =
        cc.kind === 'paralyze'
          ? 2400
          : cc.kind === 'clones'
            ? 3200
            : cc.kind === 'agatha-drain'
              ? 4500
              : cc.kind === 'forcefield'
                ? 3600
                : cc.kind === 'external-pose'
                  ? 2400
                  : 4000;
      const durationMs =
        typeof cc.durationMs === 'number' && Number.isFinite(cc.durationMs)
          ? clampFinite(cc.durationMs, 0, maxDurationMs, Math.min(3000, maxDurationMs))
          : undefined;

      let ccX =
        typeof cc.x === 'number' && Number.isFinite(cc.x)
          ? clampFinite(cc.x, -WORLD_POS_BOUND, WORLD_POS_BOUND, target.x)
          : undefined;
      let ccY =
        typeof cc.y === 'number' && Number.isFinite(cc.y)
          ? clampFinite(cc.y, -20, 180, target.y)
          : undefined;
      let ccZ =
        typeof cc.z === 'number' && Number.isFinite(cc.z)
          ? clampFinite(cc.z, -WORLD_POS_BOUND, WORLD_POS_BOUND, target.z)
          : undefined;
      if (
        active &&
        (cc.kind === 'external-control' || cc.kind === 'external-pose') &&
        ccX !== undefined &&
        ccY !== undefined &&
        ccZ !== undefined
      ) {
        const dx = ccX - caster.x;
        const dy = ccY - caster.y;
        const dz = ccZ - caster.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 24 && d > 0) {
          const scale = 24 / d;
          ccX = caster.x + dx * scale;
          ccY = caster.y + dy * scale;
          ccZ = caster.z + dz * scale;
        }
      }

      const packet: CombatCrowdControlPacket = {
        attackerPlayerId: caster.playerId,
        targetPlayerId: target.playerId,
        kind: cc.kind as CombatCrowdControlKind,
        active,
        durationMs,
        x: ccX,
        y: ccY,
        z: ccZ,
        attackerX:
          typeof cc.attackerX === 'number' && Number.isFinite(cc.attackerX)
            ? clampFinite(cc.attackerX, -WORLD_POS_BOUND, WORLD_POS_BOUND, caster.x)
            : undefined,
        attackerZ:
          typeof cc.attackerZ === 'number' && Number.isFinite(cc.attackerZ)
            ? clampFinite(cc.attackerZ, -WORLD_POS_BOUND, WORLD_POS_BOUND, caster.z)
            : undefined,
        yaw:
          typeof cc.yaw === 'number' && Number.isFinite(cc.yaw)
            ? wrapYawRadians(cc.yaw)
            : undefined,
        pose:
          cc.pose === 'kneel' || cc.pose === 'hang' || cc.pose === 'grabbed'
            ? cc.pose
            : undefined,
        forcefieldMode:
          cc.forcefieldMode === 'locked' ||
          cc.forcefieldMode === 'protection' ||
          cc.forcefieldMode === 'suffocation' ||
          cc.forcefieldMode === 'none'
            ? cc.forcefieldMode
            : undefined,
        seq:
          typeof cc.seq === 'number' && Number.isFinite(cc.seq) ? cc.seq : undefined,
        serverTimeMs: now,
      };

      const ccKey = `${target.playerId}:${cc.kind}`;
      if (active) {
        const defaultExpiry = cc.kind === 'external-pose' ? 2800 : 5500;
        caster.activeCcEntries.set(ccKey, {
          expiresAtMs: now + Math.max(400, durationMs ?? defaultExpiry),
          packet,
        });
      } else if (cc.kind === 'clear') {
        for (const key of Array.from(caster.activeCcEntries.keys())) {
          if (key.startsWith(`${target.playerId}:`)) {
            caster.activeCcEntries.delete(key);
          }
        }
      } else {
        caster.activeCcEntries.delete(ccKey);
        if (cc.kind === 'external-control') {
          caster.activeCcEntries.delete(`${target.playerId}:external-pose`);
        }
      }
      refreshPlayerCcLock(room, target.playerId, now);

      emitToMap(io, room, target.mapId, 'combat:cc', packet);
    });

    socket.on('vampire:absorb', (rawReq: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const vampire = room?.players.get(playerId);
      if (!room || !vampire || vampire.characterId !== 'vampire') return;
      if (!rawReq || typeof rawReq !== 'object' || Array.isArray(rawReq)) return;
      const req = rawReq as Partial<VampireAbsorbRequest>;
      if (typeof req.targetPlayerId !== 'string' || req.targetPlayerId === playerId) {
        return;
      }
      const target = room.players.get(req.targetPlayerId);
      if (!target || target.mapId !== vampire.mapId) return;
      if (areTeammates(room, vampire, target)) return;
      const now = Date.now();

      if (req.phase === 'start') {
        if (!vampire.alive || !target.alive || now < target.spawnProtectedUntilMs) return;
        const dist = Math.hypot(
          target.x - vampire.x,
          target.y - vampire.y,
          target.z - vampire.z,
        );
        if (dist > 10.5) return;
        vampire.pendingAbsorbTargetId = target.playerId;
        const evt: VampireAbsorbEvent = {
          vampirePlayerId: vampire.playerId,
          targetPlayerId: target.playerId,
          phase: 'start',
          stolenAbilityId: null,
          sourceCharacterId: target.characterId,
          sourceSkinId: target.skinId,
          stolenDurationMs: VAMPIRE_STOLEN_DURATION_MS,
          targetX:
            typeof req.targetX === 'number' && Number.isFinite(req.targetX)
              ? clampFinite(req.targetX, -WORLD_POS_BOUND, WORLD_POS_BOUND, target.x)
              : target.x,
          targetY:
            typeof req.targetY === 'number' && Number.isFinite(req.targetY)
              ? clampFinite(req.targetY, -20, 180, target.y)
              : target.y,
          targetZ:
            typeof req.targetZ === 'number' && Number.isFinite(req.targetZ)
              ? clampFinite(req.targetZ, -WORLD_POS_BOUND, WORLD_POS_BOUND, target.z)
              : target.z,
          targetYaw:
            typeof req.targetYaw === 'number' && Number.isFinite(req.targetYaw)
              ? wrapYawRadians(req.targetYaw)
              : target.yaw,
          serverTimeMs: now,
        };
        emitToMap(io, room, vampire.mapId, 'vampire:absorb', evt);
        return;
      }

      if (req.phase === 'cancel') {
        vampire.pendingAbsorbTargetId = null;
        const evt: VampireAbsorbEvent = {
          vampirePlayerId: vampire.playerId,
          targetPlayerId: target.playerId,
          phase: 'cancel',
          stolenAbilityId: null,
          sourceCharacterId: target.characterId,
          sourceSkinId: target.skinId,
          stolenDurationMs: 0,
          serverTimeMs: now,
        };
        emitToMap(io, room, vampire.mapId, 'vampire:absorb', evt);
        return;
      }

      if (req.phase === 'complete') {
        if (!vampire.alive) return;
        vampire.pendingAbsorbTargetId = null;
        const activeIds = getActiveStolenAbilityIds(vampire, now);
        let pickedAbilityId: string | null = null;
        if (activeIds.length < VAMPIRE_MAX_STOLEN_ABILITIES) {
          const ownedSet = new Set(activeIds);
          const pool = getServerStealablePool(target.characterId, target.skinId).filter(
            (id) => !ownedSet.has(id),
          );
          if (pool.length > 0) {
            pickedAbilityId = pool[crypto.randomInt(0, pool.length)] ?? null;
            if (pickedAbilityId) {
              vampire.stolenAbilities.push({
                id: pickedAbilityId,
                expiresAtMs: now + VAMPIRE_STOLEN_DURATION_MS,
              });
            }
          }
        }
        const nextActiveIds = getActiveStolenAbilityIds(vampire, now);
        vampire.lastMotion = {
          ...vampire.lastMotion,
          stolenAbilityId: nextActiveIds[0] ?? null,
          stolenAbilityIds: nextActiveIds,
        };

        // Heal Rogue +15 HP authoritatively
        vampire.hp = Math.min(vampire.maxHp, vampire.hp + 15);
        vampire.lastMotion.hp = vampire.hp;
        emitToMap(io, room, vampire.mapId, 'combat:vitals', buildVitalsEvent(vampire, now));

        const evt: VampireAbsorbEvent = {
          vampirePlayerId: vampire.playerId,
          targetPlayerId: target.playerId,
          phase: 'complete',
          stolenAbilityId: pickedAbilityId,
          sourceCharacterId: target.characterId,
          sourceSkinId: target.skinId,
          stolenDurationMs: VAMPIRE_STOLEN_DURATION_MS,
          serverTimeMs: now,
        };
        emitToMap(io, room, vampire.mapId, 'vampire:absorb', evt);
        io.to(room.code).emit('room:update', buildRoomSnapshot(room));
      }
    });

    socket.on('vampire:removeStolen', (rawReq: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player || player.characterId !== 'vampire') return;
      if (!rawReq || typeof rawReq !== 'object' || Array.isArray(rawReq)) return;
      const abilityId =
        typeof (rawReq as { abilityId?: unknown }).abilityId === 'string'
          ? (rawReq as { abilityId: string }).abilityId.trim()
          : '';
      if (!abilityId) return;

      const beforeLen = player.stolenAbilities.length;
      player.stolenAbilities = player.stolenAbilities.filter((entry) => entry.id !== abilityId);
      if (player.stolenAbilities.length === beforeLen) return;

      const now = Date.now();
      const nextActiveIds = getActiveStolenAbilityIds(player, now);
      player.lastMotion = {
        ...player.lastMotion,
        stolenAbilityId: nextActiveIds[0] ?? null,
        stolenAbilityIds: nextActiveIds,
      };
      emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
      io.to(room.code).emit('room:update', buildRoomSnapshot(room));
    });

    socket.on('combat:death', () => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const victim = room.players.get(playerId);
      if (!victim) return;

      const wasAlive = victim.alive;
      victim.alive = false;
      victim.hp = 0;
      victim.ccLockedUntilMs = 0;
      victim.invulnerable = false;
      victim.phaseImmuneUntilMs = 0;
      victim.phaseImmuneCooldownUntilMs = 0;
      victim.shieldKind = null;
      victim.shieldRemaining = 0;
      victim.shieldExpiresAtMs = 0;
      clearPlayerStolenAbilities(victim);
      victim.pendingAbsorbTargetId = null;
      victim.serverSeq += 1;
      victim.lastMotion = {
        ...victim.lastMotion,
        vx: 0,
        vy: 0,
        vz: 0,
        localForward: 0,
        localRight: 0,
        turnVelocity: 0,
        sprinting: false,
        flying: false,
        superSpeed: false,
        invisible: false,
        darkholdOpen: false,
        crownMode: false,
        wingsVisible: false,
        swordHeld: false,
        ritualPhase: 'idle',
        dead: true,
        hp: 0,
        ragdoll: true,
        shieldKind: null,
        sustainedFlags: 0,
        phaseImmune: false,
        stolenAbilityId: null,
        stolenAbilityIds: [],
        seq: victim.serverSeq,
      };
      clearCasterCrowdControls(io, room, victim);
      clearTargetCrowdControls(io, room, victim.playerId);
      clearVampireAbsorbForPlayer(io, room, victim.playerId);

      const now = Date.now();
      if (
        wasAlive &&
        victim.lastAttackerId &&
        now - victim.lastAttackedAtMs <= 8000
      ) {
        const killer = room.players.get(victim.lastAttackerId);
        if (killer && killer.playerId !== victim.playerId) {
          killer.kills += 1;
          recordMatchElimination(io, room, killer, victim, now);
          creditSessionCoins(killer.sessionId, 25);
          if (killer.alive && killer.hp < killer.maxHp) {
            killer.hp = Math.min(killer.maxHp, killer.hp + 60);
            killer.lastMotion = { ...killer.lastMotion, hp: killer.hp };
            emitToMap(io, room, killer.mapId, 'combat:vitals', buildVitalsEvent(killer, now));
          }
          io.to(killer.socketId).emit('combat:elimination', {
            victimPlayerId: victim.playerId,
            victimName: victim.name,
            rewardCoins: 25,
          });
        }
      } else if (wasAlive) {
        victim.deaths += 1;
      }
      victim.lastAttackerId = null;

      emitToMap(
        io,
        room,
        victim.mapId,
        'player:state',
        {
          ...victim.lastMotion,
          justJumped: false,
          landImpactSpeed: 0,
          playerId: victim.playerId,
          mapId: victim.mapId,
          serverTimeMs: now,
        },
        socket.id,
      );
      emitToMap(io, room, victim.mapId, 'combat:vitals', buildVitalsEvent(victim, now));
      io.to(room.code).emit('room:update', buildRoomSnapshot(room, now));
    });

    socket.on('combat:respawn', (rawPayload?: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player || player.inSelector) return;

      const now = Date.now();
      // Never silently drop a genuine dead -> alive respawn; only guard rapid spam or mid-fight heal exploits
      if (!player.alive && now - player.lastRespawnAtMs < 150) return;
      if (player.alive && (player.mapId !== 'test' || now - player.lastRespawnAtMs < 600)) return;

      const wantsPhoenix = Boolean(
        rawPayload &&
          typeof rawPayload === 'object' &&
          !Array.isArray(rawPayload) &&
          (rawPayload as { phoenixRevive?: unknown }).phoenixRevive,
      );
      const isPhoenixRevive =
        wantsPhoenix &&
        player.characterId === 'phoenix-force' &&
        player.mapId !== 'pvp' &&
        now - player.lastPhoenixReviveAtMs >= 58_000;
      if (isPhoenixRevive) {
        player.lastPhoenixReviveAtMs = now;
      }

      player.lastRespawnAtMs = now;
      player.ccLockedUntilMs = 0;
      player.ccImmuneUntilMs = 0;
      clearCasterCrowdControls(io, room, player);
      clearTargetCrowdControls(io, room, player.playerId);
      clearVampireAbsorbForPlayer(io, room, player.playerId);

      player.inSelector = false;
      player.alive = true;
      player.hp = player.maxHp;
      player.spawnProtected = true;
      player.spawnProtectedUntilMs = now + (isPhoenixRevive ? 5200 : SPAWN_PROTECTION_MS);
      player.invulnerable = false;
      player.phaseImmuneUntilMs = 0;
      player.phaseImmuneCooldownUntilMs = 0;
      player.shieldKind = null;
      player.shieldRemaining = 0;
      player.shieldExpiresAtMs = 0;
      player.silverAbsorbEnergy = 0;
      clearPlayerStolenAbilities(player);
      player.pendingAbsorbTargetId = null;
      player.lastSeq = 0;
      player.serverSeq += 1;
      player.lastAttackerId = null;
      player.lastMotion = {
        ...player.lastMotion,
        dead: false,
        hp: player.maxHp,
        ragdoll: false,
        inSelector: false,
        spawnProtected: true,
        shieldKind: null,
        sustainedFlags: 0,
        phaseImmune: false,
        stolenAbilityId: null,
        stolenAbilityIds: [],
        seq: player.serverSeq,
      };
      emitToMap(
        io,
        room,
        player.mapId,
        'player:state',
        {
          ...player.lastMotion,
          justJumped: false,
          landImpactSpeed: 0,
          playerId: player.playerId,
          mapId: player.mapId,
          serverTimeMs: now,
        },
        socket.id,
      );
      emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
      io.to(room.code).emit('room:update', buildRoomSnapshot(room, now));
    });

    socket.on('npc:hit', (rawHit: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const attacker = room?.players.get(playerId);
      if (!room || !attacker || !attacker.alive || attacker.inSelector || room.npcsRemoved) return;
      const now = Date.now();
      if (now < attacker.ccLockedUntilMs) return;
      if (!checkSocketActionRate(`npchit:${socket.id}`, 120, 1000)) return;
      if (!rawHit || typeof rawHit !== 'object' || Array.isArray(rawHit)) return;
      const hit = rawHit as Partial<NpcHitRequest>;
      if (typeof hit.npcId !== 'string' || hit.npcId.length === 0 || hit.npcId.length > 64) return;
      const attackerMapId = attacker.mapId;
      const npcRuntime = getOrCreateNpcRuntime(room, attackerMapId);
      const targetNpc = npcRuntime.npcs.get(hit.npcId);
      if (!targetNpc || !targetNpc.alive) return;
      if (
        Math.hypot(targetNpc.x - attacker.x, targetNpc.y - attacker.y, targetNpc.z - attacker.z) >
        78
      ) {
        return;
      }

      applyServerNpcHit(
        npcRuntime,
        playerId,
        {
          npcId: hit.npcId,
          damage: clampFinite(hit.damage, 0, 180, 0),
          hitDirX: clampFinite(hit.hitDirX, -1, 1, 0),
          hitDirY: clampFinite(hit.hitDirY, -1, 1, 0),
          hitDirZ: clampFinite(hit.hitDirZ, -1, 1, -1),
          ragdollSec: clampFinite(hit.ragdollSec, 0, 5, 0),
          knockX: clampFinite(hit.knockX, -32, 32, 0),
          knockY: clampFinite(hit.knockY, -24, 24, 0),
          knockZ: clampFinite(hit.knockZ, -32, 32, 0),
          burnSec: clampFinite(hit.burnSec, 0, 8, 0),
          burnDps: clampFinite(hit.burnDps, 0, 20, 2),
          headacheSec: clampFinite(hit.headacheSec, 0, 5, 0),
          paralyzeSec: clampFinite(hit.paralyzeSec, 0, 5, 0),
          pushOnly: Boolean(hit.pushOnly),
          bypassShield: Boolean(hit.bypassShield),
        },
        (elim) => {
          const killer = room.players.get(elim.killerPlayerId);
          creditSessionCoins(killer?.sessionId, elim.coins);
          if (killer && killer.alive && killer.mapId === attackerMapId && elim.healAmount > 0) {
            killer.hp = Math.min(killer.maxHp, killer.hp + elim.healAmount);
            killer.lastMotion = { ...killer.lastMotion, hp: killer.hp };
            emitToMap(io, room, attackerMapId, 'combat:vitals', buildVitalsEvent(killer, now));
          }
          emitToMap(io, room, attackerMapId, 'npc:eliminated', {
            ...elim,
            mapId: attackerMapId,
          } satisfies NpcEliminatedEvent);
        },
      );
    });

    socket.on('npc:cc', (rawCc: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const caster = room?.players.get(playerId);
      if (!room || !caster || caster.inSelector || !caster.alive || room.npcsRemoved) return;
      const now = Date.now();
      if (!checkSocketActionRate(`npccc:${socket.id}`, 120, 1000)) return;
      if (!rawCc || typeof rawCc !== 'object' || Array.isArray(rawCc)) return;
      const cc = rawCc as Partial<NpcCrowdControlPacket>;
      if (typeof cc.npcId !== 'string' || typeof cc.kind !== 'string') return;
      const npcId = cc.npcId.slice(0, 64);
      const npcRuntime = getOrCreateNpcRuntime(room, caster.mapId);
      const targetNpc = npcRuntime.npcs.get(npcId);
      if (!targetNpc) return;
      if (Boolean(cc.active)) {
        if (now < caster.ccLockedUntilMs) return;
        if (
          !targetNpc.alive ||
          Math.hypot(targetNpc.x - caster.x, targetNpc.y - caster.y, targetNpc.z - caster.z) > 78
        ) {
          return;
        }
      }
      applyServerNpcCc(npcRuntime, {
        npcId,
        kind: cc.kind as NpcCrowdControlPacket['kind'],
        active: Boolean(cc.active),
        durationSec: typeof cc.durationSec === 'number' ? clampFinite(cc.durationSec, 0, 12, 4) : undefined,
        dps: typeof cc.dps === 'number' ? clampFinite(cc.dps, 0, 20, 2) : undefined,
        x: typeof cc.x === 'number' ? clampFinite(cc.x, -WORLD_POS_BOUND, WORLD_POS_BOUND, 0) : undefined,
        y: typeof cc.y === 'number' ? clampFinite(cc.y, -5, 80, 0) : undefined,
        z: typeof cc.z === 'number' ? clampFinite(cc.z, -WORLD_POS_BOUND, WORLD_POS_BOUND, 0) : undefined,
        yaw: typeof cc.yaw === 'number' ? wrapYawRadians(cc.yaw) : undefined,
        pose: cc.pose,
        headache: cc.headache,
        limp: cc.limp,
        vampireVictim: cc.vampireVictim,
        pitchX: typeof cc.pitchX === 'number' ? clampFinite(cc.pitchX, -Math.PI, Math.PI, 0) : undefined,
        moving: cc.moving,
        sprinting: cc.sprinting,
        grounded: cc.grounded,
        verticalVelocity:
          typeof cc.verticalVelocity === 'number'
            ? clampFinite(cc.verticalVelocity, -30, 30, 0)
            : undefined,
        forcefieldTrapped: cc.forcefieldTrapped,
        forcefieldAbilitiesLocked: cc.forcefieldAbilitiesLocked,
        forcefieldExternalImmune: cc.forcefieldExternalImmune,
        forcefieldShieldHp:
          typeof cc.forcefieldShieldHp === 'number'
            ? clampFinite(cc.forcefieldShieldHp, 0, 300, 0)
            : undefined,
        forcefieldShieldMaxHp:
          typeof cc.forcefieldShieldMaxHp === 'number'
            ? clampFinite(cc.forcefieldShieldMaxHp, 0, 300, 0)
            : undefined,
      });
    });

    socket.on('npc:heal', (rawHeal: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const caster = room?.players.get(playerId);
      if (!room || !caster || !caster.alive || caster.inSelector || room.npcsRemoved) return;
      const now = Date.now();
      if (now < caster.ccLockedUntilMs || now - caster.lastHealAtMs < 250) return;
      if (!rawHeal || typeof rawHeal !== 'object' || Array.isArray(rawHeal)) return;
      const heal = rawHeal as Partial<NpcHealRequest>;
      if (typeof heal.npcId !== 'string') return;
      const npcId = heal.npcId.slice(0, 64);
      const npcRuntime = getOrCreateNpcRuntime(room, caster.mapId);
      const targetNpc = npcRuntime.npcs.get(npcId);
      if (
        !targetNpc ||
        !targetNpc.alive ||
        Math.hypot(targetNpc.x - caster.x, targetNpc.y - caster.y, targetNpc.z - caster.z) > 45
      ) {
        return;
      }
      const amount = clampFinite(heal.amount, 0, 35, 0);
      if (amount <= 0) return;
      caster.lastHealAtMs = now;
      applyServerNpcHeal(npcRuntime, {
        npcId,
        amount,
      });
    });

    socket.on('npc:testAction', (rawReq: unknown) => {
      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      const requester = room?.players.get(playerId);
      if (!room || !requester || requester.mapId !== 'test') return;
      if (!rawReq || typeof rawReq !== 'object' || Array.isArray(rawReq)) return;
      const req = rawReq as Partial<NpcTestActionRequest>;
      if (
        req.action !== 'spawn-bot' &&
        req.action !== 'toggle-bot' &&
        req.action !== 'toggle-ai'
      ) {
        return;
      }
      const npcRuntime = getOrCreateNpcRuntime(room, 'test');
      applyServerNpcTestAction(npcRuntime, {
        action: req.action,
        enabled: req.enabled,
        x: typeof req.x === 'number' ? clampFinite(req.x, -36, 36, 0) : undefined,
        y: typeof req.y === 'number' ? clampFinite(req.y, 0, 20, 0) : undefined,
        z: typeof req.z === 'number' ? clampFinite(req.z, -36, 36, 0) : undefined,
        yaw: typeof req.yaw === 'number' ? wrapYawRadians(req.yaw) : undefined,
      });
      emitToMap(io, room, 'test', 'npc:sync', {
        mapId: 'test',
        removed: room.npcsRemoved,
        npcs: serializeRoomNpcs(npcRuntime),
        serverTimeMs: Date.now(),
      } satisfies NpcSyncPacket);
    });

    socket.on('disconnect', (reason) => {
      queueMicrotask(() => {
        broadcastOnlineCount();
      });

      socketActionWindows.delete(socket.id);
      socketActionWindows.delete(`vfx:${socket.id}`);
      socketActionWindows.delete(`hit:${socket.id}`);
      socketActionWindows.delete(`npchit:${socket.id}`);
      socketActionWindows.delete(`npccc:${socket.id}`);

      const roomCode = socket.data.roomCode as string | undefined;
      const playerId = socket.data.playerId as string | undefined;
      if (!roomCode || !playerId) return;

      socket.data.roomCode = undefined;
      socket.data.playerId = undefined;

      if (
        reason === 'client namespace disconnect' ||
        reason === 'server namespace disconnect'
      ) {
        removePlayerFromRoomById(io, roomCode, playerId);
        return;
      }

      const room = rooms.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player) return;

      clearCasterCrowdControls(io, room, player);
      clearTargetCrowdControls(io, room, playerId);
      clearVampireAbsorbForPlayer(io, room, playerId);

      if (player.disconnectGraceTimer) {
        clearTimeout(player.disconnectGraceTimer);
      }
      const disconnectedSocketId = socket.id;
      player.disconnectGraceTimer = setTimeout(() => {
        const currentRoom = rooms.get(roomCode);
        const currentPlayer = currentRoom?.players.get(playerId);
        if (currentRoom && currentPlayer && currentPlayer.socketId === disconnectedSocketId) {
          removePlayerFromRoomById(io, roomCode, playerId);
        }
      }, 45_000);
    });
  });

  let lastNpcSimMs = Date.now();
  const npcTickInterval = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.01, (now - lastNpcSimMs) / 1000));
    lastNpcSimMs = now;

    for (const room of rooms.values()) {
      if (room.players.size === 0) continue;
      cleanupExpiredAndBrokenCrowdControls(io, room, now);
      if (room.npcsRemoved) continue;

      const targetsByMap = new Map<MapId, SimPlayerTarget[]>();
      for (const p of room.players.values()) {
        let list = targetsByMap.get(p.mapId);
        if (!list) {
          list = [];
          targetsByMap.set(p.mapId, list);
        }
        list.push({
          playerId: p.playerId,
          x: p.x,
          y: p.y,
          z: p.z,
          vx: p.lastMotion.vx,
          vz: p.lastMotion.vz,
          alive: p.alive,
          inSelector: p.inSelector,
          invisible: Boolean(p.lastMotion.invisible),
          spawnProtected: now < p.spawnProtectedUntilMs,
        });
      }

      for (const [mapId, targets] of targetsByMap.entries()) {
        const npcRuntime = getOrCreateNpcRuntime(room, mapId);
        stepRoomNpcs(
          npcRuntime,
          dt,
          targets,
          room.npcsRemoved,
          (vfx) => {
            emitToMap(io, room, mapId, 'npc:vfx', {
              ...vfx,
              mapId,
            } satisfies NpcVfxEvent);
          },
          (dmgArg) => {
            const target = room.players.get(dmgArg.targetPlayerId);
            if (
              !target ||
              target.mapId !== mapId ||
              !target.alive ||
              target.inSelector ||
              now < target.spawnProtectedUntilMs
            ) {
              return;
            }
            target.lastAttackedAtMs = now;
            const res = applyServerDamage(
              io,
              room,
              target,
              dmgArg.damage,
              null,
              dmgArg.isBeam,
              now,
            );
            const ccBlocked = now < target.ccImmuneUntilMs;
            const npcRagdollSec = ccBlocked ? 0 : Math.min(1.6, dmgArg.ragdollSec);
            const npcParalyzeSec = ccBlocked ? 0 : Math.min(1.2, dmgArg.paralyzeSec);
            if (npcRagdollSec > 0.15 || npcParalyzeSec >= 0.35) {
              target.ccImmuneUntilMs = Math.max(
                target.ccImmuneUntilMs,
                now + Math.round(Math.max(npcRagdollSec, npcParalyzeSec) * 1000) + 1400,
              );
            }
            const npcKnock = resolveBallisticImpulse(
              dmgArg.knockX,
              dmgArg.knockY,
              dmgArg.knockZ,
              { wasGrounded: !target.lastMotion.flying && target.lastMotion.grounded },
            );
            const npcImpactId = `imp-${room.nextImpactSeq++}`;
            const npcSeed = hashSeed(
              `${room.code}:${npcImpactId}:${dmgArg.attackerNpcId}:${target.playerId}:${now}`,
            );
            emitToMap(io, room, mapId, 'combat:effect', {
              impactId: npcImpactId,
              seed: npcSeed,
              serverTimeMs: now,
              ragdollUntilServerTimeMs:
                npcRagdollSec > 0.15
                  ? now + Math.round(npcRagdollSec * 1000)
                  : 0,
              intensity: inferImpactIntensity(
                npcKnock.horizSpeed,
                npcKnock.vy,
                npcRagdollSec,
              ),
              attackerPlayerId: dmgArg.attackerNpcId,
              targetPlayerId: target.playerId,
              damage: dmgArg.damage,
              serverAppliedDamage: Math.round(res.appliedHpDamage * 10) / 10,
              remainingHp: Math.round(target.hp * 10) / 10,
              hitDirX: dmgArg.hitDirX,
              hitDirY: dmgArg.hitDirY,
              hitDirZ: dmgArg.hitDirZ,
              ragdollSec: npcRagdollSec,
              knockX: Math.round(npcKnock.vx * 1000) / 1000,
              knockY: Math.round(npcKnock.vy * 1000) / 1000,
              knockZ: Math.round(npcKnock.vz * 1000) / 1000,
              kind: dmgArg.kind,
              isBeam: dmgArg.isBeam,
              burnSec: 0,
              burnDps: 0,
              paralyzeSec: npcParalyzeSec,
              headacheSec: 0,
              pushOnly: false,
            } satisfies CombatEffectEvent);
          },
          (elim) => {
            const killer = room.players.get(elim.killerPlayerId);
            creditSessionCoins(killer?.sessionId, elim.coins);
            if (killer && killer.alive && killer.mapId === mapId && elim.healAmount > 0) {
              killer.hp = Math.min(killer.maxHp, killer.hp + elim.healAmount);
              killer.lastMotion = { ...killer.lastMotion, hp: killer.hp };
              emitToMap(io, room, mapId, 'combat:vitals', buildVitalsEvent(killer, now));
            }
            emitToMap(io, room, mapId, 'npc:eliminated', {
              ...elim,
              mapId,
            } satisfies NpcEliminatedEvent);
          },
        );

        emitToMap(io, room, mapId, 'npc:sync', {
          mapId,
          removed: room.npcsRemoved,
          npcs: serializeRoomNpcs(npcRuntime),
          serverTimeMs: now,
        } satisfies NpcSyncPacket);
      }
    }
  }, 50);

  const matchTickInterval = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.mode !== 'duel-1v1') continue;

      if (room.phase === 'playing' && room.roundEndsAtMs > 0 && now >= room.roundEndsAtMs) {
        if (room.roundKillsA > room.roundKillsB) {
          room.roundsWonA += 1;
        } else if (room.roundKillsB > room.roundKillsA) {
          room.roundsWonB += 1;
        } else if (room.currentRound >= room.totalRounds) {
          // Final tie-breaker by total kills
          if (room.killsA > room.killsB) room.roundsWonA += 1;
          else if (room.killsB > room.killsA) room.roundsWonB += 1;
        }

        const winThreshold = 2;
        if (
          room.roundsWonA >= winThreshold ||
          room.roundsWonB >= winThreshold ||
          room.currentRound >= room.totalRounds
        ) {
          let winTeam: TeamId | null = null;
          if (room.roundsWonA > room.roundsWonB) winTeam = 'A';
          else if (room.roundsWonB > room.roundsWonA) winTeam = 'B';
          else if (room.killsA >= room.killsB) winTeam = 'A';
          else winTeam = 'B';

          const winners = Array.from(room.players.values()).filter((p) => p.team === winTeam);
          finishMatch(
            io,
            room,
            winTeam,
            winners.map((p) => p.playerId),
            winners[0]?.name ?? (winTeam === 'A' ? 'Blue Player' : 'Red Player'),
            now,
          );
        } else {
          room.phase = 'round-end';
          room.roundResetAtMs = now + DUEL_ROUND_BREAK_MS;
          io.to(room.code).emit('room:update', buildRoomSnapshot(room, now));
        }
      } else if (
        room.phase === 'round-end' &&
        room.roundResetAtMs > 0 &&
        now >= room.roundResetAtMs
      ) {
        room.currentRound += 1;
        room.roundKillsA = 0;
        room.roundKillsB = 0;
        room.phase = 'playing';
        room.roundEndsAtMs = now + DUEL_ROUND_DURATION_MS;
        for (const p of room.players.values()) {
          p.roundKills = 0;
          p.alive = true;
          p.inSelector = false;
          p.hp = p.maxHp;
          p.spawnProtected = true;
          p.spawnProtectedUntilMs = now + SPAWN_PROTECTION_MS;
          p.invulnerable = false;
          p.phaseImmuneUntilMs = 0;
          p.phaseImmuneCooldownUntilMs = 0;
          p.shieldKind = null;
          p.shieldRemaining = 0;
          p.shieldExpiresAtMs = 0;
          p.silverAbsorbEnergy = 0;
          clearPlayerStolenAbilities(p);
          p.pendingAbsorbTargetId = null;
          clearCasterCrowdControls(io, room, p);
          clearTargetCrowdControls(io, room, p.playerId);
          clearVampireAbsorbForPlayer(io, room, p.playerId);
          p.ccImmuneUntilMs = 0;
          p.lastAttackerId = null;
          p.serverSeq += 1;
          p.lastMotion = {
            ...p.lastMotion,
            dead: false,
            hp: p.maxHp,
            ragdoll: false,
            inSelector: false,
            spawnProtected: true,
            shieldKind: null,
            sustainedFlags: 0,
            phaseImmune: false,
            stolenAbilityId: null,
            stolenAbilityIds: [],
            seq: p.serverSeq,
          };
          emitToMap(io, room, p.mapId, 'player:state', {
            ...p.lastMotion,
            justJumped: false,
            landImpactSpeed: 0,
            playerId: p.playerId,
            mapId: p.mapId,
            serverTimeMs: now,
          });
          emitToMap(io, room, p.mapId, 'combat:vitals', buildVitalsEvent(p, now));
        }
        const matchSnap = buildMatchStateSnapshot(room, now);
        io.to(room.code).emit('match:roundStart', {
          round: room.currentRound,
          match: matchSnap,
        });
        io.to(room.code).emit('room:update', buildRoomSnapshot(room, now));
      } else if (room.phase === 'playing' && room.roundEndsAtMs > 0) {
        // Sync countdown timer every 1s tick window
        io.to(room.code).emit('room:update', buildRoomSnapshot(room, now));
      }
    }
  }, 1000);

  const maintenanceInterval = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      for (const player of room.players.values()) {
        if (
          player.shieldKind &&
          player.shieldExpiresAtMs > 0 &&
          now >= player.shieldExpiresAtMs
        ) {
          player.shieldKind = null;
          player.shieldRemaining = 0;
          player.shieldExpiresAtMs = 0;
          player.lastMotion = { ...player.lastMotion, shieldKind: null };
          emitToMap(io, room, player.mapId, 'combat:vitals', buildVitalsEvent(player, now));
        }

        if (player.stolenAbilities.length > 0) {
          const prevLen = player.stolenAbilities.length;
          const activeIds = getActiveStolenAbilityIds(player, now);
          if (activeIds.length !== prevLen) {
            player.lastMotion = {
              ...player.lastMotion,
              stolenAbilityId: activeIds[0] ?? null,
              stolenAbilityIds: activeIds,
            };
          }
        }
      }
    }

    for (const [key, entry] of Array.from(socketActionWindows.entries())) {
      if (now - entry.windowStartMs > 30_000) {
        socketActionWindows.delete(key);
      }
    }
  }, 500);

  httpServer.once('close', () => {
    clearInterval(maintenanceInterval);
  });

  return io;
}

async function startServer(): Promise<void> {
  const app = express();
  let io: SocketIOServer | null = null;
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const allowed = parseAllowedOrigins();
    const requestOrigin = req.header('origin')?.replace(/\/+$/, '');
    if (allowed === true) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (requestOrigin && isOriginAllowed(requestOrigin, allowed)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-session-id');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const healthHandler = (_req: Request, res: Response) => {
    res.json({
      ok: true,
      serverTimeMs: Date.now(),
      activeRooms: rooms.size,
    });
  };
  app.get('/api/health', healthHandler);
  app.get('/healthz', healthHandler);

  app.get('/api/servers', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      servers: buildServerList(),
      onlineCount: io ? io.sockets.sockets.size : 0,
      serverTimeMs: Date.now(),
    });
  });

  app.get('/api/tts/character', async (req: Request, res: Response) => {
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    if (!rawName || !CHARACTER_NAME_PATTERN.test(rawName)) {
      res.status(400).json({ ok: false, error: 'Invalid character name' });
      return;
    }
    const wav = await synthesizeCharacterNameWav(rawName);
    if (!wav) {
      res.status(204).end();
      return;
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(wav);
  });

  app.get('/api/session/restore', (req: Request, res: Response) => {
    const sessionId = resolveSessionId(req);
    const record = getOrCreateSession(sessionId);
    res.json({
      ok: true,
      sessionId: record.sessionId,
      state: record.state,
      serverTimeMs: Date.now(),
    });
  });

  app.post('/api/session/validate', (req: Request, res: Response) => {
    const sessionId = resolveSessionId(req);
    const record = getOrCreateSession(sessionId);
    const now = Date.now();
    record.state = validateAndMergeState(record, req.body, now);
    record.lastTouchedMs = now;
    res.json({
      ok: true,
      sessionId: record.sessionId,
      state: record.state,
      serverTimeMs: now,
    });
  });

  app.use('/api/room/leave', express.text({ type: 'text/plain', limit: '4kb' }));
  app.post('/api/room/leave', (req: Request, res: Response) => {
    let payload: { code?: unknown; playerId?: unknown; reconnectToken?: unknown } = {};
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') payload = parsed;
      } catch {
        res.status(400).json({ ok: false });
        return;
      }
    } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      payload = req.body as Record<string, unknown>;
    }

    const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
    const playerId = typeof payload.playerId === 'string' ? payload.playerId.trim() : '';
    const reconnectToken =
      typeof payload.reconnectToken === 'string' ? payload.reconnectToken.trim() : '';

    if (io && ROOM_CODE_REGEX.test(code) && playerId && reconnectToken) {
      const room = rooms.get(code);
      const player = room?.players.get(playerId);
      if (room && player && player.reconnectToken === reconnectToken) {
        const sock = io.sockets.sockets.get(player.socketId);
        if (sock) {
          sock.data.roomCode = undefined;
          sock.data.playerId = undefined;
          void sock.leave(code);
        }
        removePlayerFromRoomById(io, code, playerId);
      }
    }
    res.json({ ok: true });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'Not found' });
  });

  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR, { index: false }));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      const indexPath = path.resolve(DIST_DIR, 'index.html');
      if (!indexPath.startsWith(DIST_DIR + path.sep) || !fs.existsSync(indexPath)) {
        if (req.path === '/') {
          res.json({
            ok: true,
            service: 'multiplayer-server',
            activeRooms: rooms.size,
          });
          return;
        }
        next();
        return;
      }
      res.sendFile(indexPath);
    });
  }

  const httpServer = http.createServer(app);
  io = attachMultiplayerSocketServer(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
