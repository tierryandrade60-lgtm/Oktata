import { resolvePublicAssetUrl } from '../utils/assetUrl.ts';
import type { AabbCollider } from './physics.ts';

export type MapId = 'existing' | 'test' | 'city' | 'pvp';

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  accentColor: string;
  previewImage: string;
  screenshots: ReadonlyArray<string>;
  tags: ReadonlyArray<string>;
}

export const MAP_REGISTRY: ReadonlyArray<MapDefinition> = [
  {
    id: 'existing',
    name: 'Main Map',
    subtitle: 'Open Sky Baseplate',
    description:
      'Classic open-court grid baseplate with architectural pillars, Bandit & Prisoner zones, and rival AI heroes.',
    accentColor: '#3CC6B8',
    previewImage: resolvePublicAssetUrl('assets/maps/main-map.png'),
    screenshots: [
      resolvePublicAssetUrl('assets/maps/main-map.png'),
      resolvePublicAssetUrl('assets/maps/main-map-2.jpg'),
    ],
    tags: ['Open Arena', 'AI Heroes', 'NPC Zones'],
  },
  {
    id: 'test',
    name: 'Map Testing',
    subtitle: 'Ultron Combat Lab',
    description:
      'Enclosed training arena with perimeter walls, ramps, elevated platforms, decorative blocks, and 3 Ultron combat bots.',
    accentColor: '#FF3B4E',
    previewImage: resolvePublicAssetUrl('assets/maps/map-testing.png'),
    screenshots: [
      resolvePublicAssetUrl('assets/maps/map-testing.png'),
      resolvePublicAssetUrl('assets/maps/map-testing-2.jpg'),
    ],
    tags: ['Walled Arena', 'Ramps & Platforms', 'Bot & IA Controls'],
  },
  {
    id: 'city',
    name: 'City Plaza',
    subtitle: 'Open Island PvP',
    description:
      'Clean open city island with a building-free central square, wide avenues, simple outer buildings, and surrounding water.',
    accentColor: '#35C8FF',
    previewImage: '',
    screenshots: [],
    tags: ['Open City', 'Central Plaza', 'PvP Arena'],
  },
  {
    id: 'pvp',
    name: 'PvP Coliseum',
    subtitle: 'Tactical Team & Duel Arena',
    description:
      'Large competitive battleground with opposing Blue & Red bases, tiered center citadel, flanking ramps, cover blocks, and multi-point FFA spawns.',
    accentColor: '#3B82F6',
    previewImage: '',
    screenshots: [],
    tags: ['Duel 1v1', 'Team Battle', 'FFA Arena'],
  },
];

export function getMapById(id: string | null | undefined): MapDefinition {
  return MAP_REGISTRY.find((m) => m.id === id) ?? MAP_REGISTRY[0];
}

export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  /** Direction along which elevation climbs from baseY to topY */
  slopeAxis: 'x+' | 'x-' | 'z+' | 'z-';
}

export interface TestMapBoxDef {
  x: number;
  y: number; // bottom Y
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'wall' | 'platform' | 'block';
  color?: string;
}

export interface TestMapRampDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  slopeAxis: 'x+' | 'x-' | 'z+' | 'z-';
}

export const TEST_MAP_HALF_INNER = 36;
export const TEST_MAP_WALL_THICKNESS = 1.6;
export const TEST_MAP_WALL_HEIGHT = 4.8;
export const TEST_MAP_HALF_OUTER = TEST_MAP_HALF_INNER + TEST_MAP_WALL_THICKNESS;

export const TEST_MAP_PLAYER_SPAWN = {
  x: 0,
  z: 5.5,
  facingYaw: 0,
} as const;

export const TEST_MAP_ROBOT_SPAWNS: ReadonlyArray<{
  id: string;
  x: number;
  z: number;
  facingYaw: number;
}> = [
  { id: 'robot-main-1', x: -3.4, z: -5.5, facingYaw: Math.PI },
  { id: 'robot-main-2', x: 0.0, z: -5.5, facingYaw: Math.PI },
  { id: 'robot-main-3', x: 3.4, z: -5.5, facingYaw: Math.PI },
];

const W = TEST_MAP_HALF_INNER;
const T = TEST_MAP_WALL_THICKNESS;
const H = TEST_MAP_WALL_HEIGHT;

export const TEST_MAP_BOXES: ReadonlyArray<TestMapBoxDef> = [
  // 4 Perimeter Walls enclosing the square arena
  { x: 0, y: 0, z: -(W + T * 0.5), w: W * 2 + T * 2, h: H, d: T, kind: 'wall' },
  { x: 0, y: 0, z: W + T * 0.5, w: W * 2 + T * 2, h: H, d: T, kind: 'wall' },
  { x: -(W + T * 0.5), y: 0, z: 0, w: T, h: H, d: W * 2, kind: 'wall' },
  { x: W + T * 0.5, y: 0, z: 0, w: T, h: H, d: W * 2, kind: 'wall' },

  // West Elevated Platform
  { x: -19, y: 0, z: 0, w: 10, h: 2.2, d: 18, kind: 'platform' },
  // East Elevated Platform
  { x: 19, y: 0, z: 0, w: 10, h: 2.2, d: 18, kind: 'platform' },
  // North High Lookout Platform
  { x: 0, y: 0, z: -23, w: 18, h: 2.6, d: 8, kind: 'platform' },
  // South Training Deck Platform
  { x: 0, y: 0, z: 22.5, w: 16, h: 1.6, d: 7, kind: 'platform' },

  // Decorative & Cover Blocks (preserving clean center sightlines)
  { x: -11.8, y: 0, z: -12.5, w: 2.6, h: 2.6, d: 2.6, kind: 'block', color: '#29406E' },
  { x: 11.8, y: 0, z: -12.5, w: 2.6, h: 2.6, d: 2.6, kind: 'block', color: '#29406E' },
  { x: -11.2, y: 0, z: 2.0, w: 2.0, h: 1.8, d: 3.4, kind: 'block', color: '#334E82' },
  { x: 11.2, y: 0, z: 2.0, w: 2.0, h: 1.8, d: 3.4, kind: 'block', color: '#334E82' },
  { x: -27.5, y: 0, z: -24.5, w: 4.0, h: 3.2, d: 4.0, kind: 'block', color: '#243860' },
  { x: 27.5, y: 0, z: -24.5, w: 4.0, h: 3.2, d: 4.0, kind: 'block', color: '#243860' },
  { x: -27.5, y: 0, z: 24.5, w: 3.6, h: 2.4, d: 3.6, kind: 'block', color: '#2E4678' },
  { x: 27.5, y: 0, z: 24.5, w: 3.6, h: 2.4, d: 3.6, kind: 'block', color: '#2E4678' },
  // Stacked accent crate blocks atop West/East platforms
  { x: -21.5, y: 2.2, z: 0, w: 2.2, h: 1.4, d: 2.2, kind: 'block', color: '#3A5894' },
  { x: 21.5, y: 2.2, z: 0, w: 2.2, h: 1.4, d: 2.2, kind: 'block', color: '#3A5894' },
];

export const TEST_MAP_RAMPS: ReadonlyArray<TestMapRampDef> = [
  // West Platform North & South Ramps
  { minX: -21, maxX: -17, minZ: -14.5, maxZ: -9, baseY: 0, topY: 2.2, slopeAxis: 'z+' },
  { minX: -21, maxX: -17, minZ: 9, maxZ: 14.5, baseY: 0, topY: 2.2, slopeAxis: 'z-' },
  // East Platform North & South Ramps
  { minX: 17, maxX: 21, minZ: -14.5, maxZ: -9, baseY: 0, topY: 2.2, slopeAxis: 'z+' },
  { minX: 17, maxX: 21, minZ: 9, maxZ: 14.5, baseY: 0, topY: 2.2, slopeAxis: 'z-' },
  // North High Lookout West & East Ramps
  { minX: -15.5, maxX: -9, minZ: -25, maxZ: -21, baseY: 0, topY: 2.6, slopeAxis: 'x+' },
  { minX: 9, maxX: 15.5, minZ: -25, maxZ: -21, baseY: 0, topY: 2.6, slopeAxis: 'x-' },
  // South Training Deck Center Ramp
  { minX: -3.2, maxX: 3.2, minZ: 14.5, maxZ: 19, baseY: 0, topY: 1.6, slopeAxis: 'z+' },
];

export const TEST_MAP_OBSTACLE_COLLIDERS: ReadonlyArray<AabbCollider> = TEST_MAP_BOXES.map(
  (b) => ({
    minX: b.x - b.w * 0.5,
    maxX: b.x + b.w * 0.5,
    minY: b.y,
    maxY: b.y + b.h,
    minZ: b.z - b.d * 0.5,
    maxZ: b.z + b.d * 0.5,
  }),
);

export function computeRampHeightAt(
  x: number,
  z: number,
  ramp: RampCollider,
): number {
  let t = 0;
  switch (ramp.slopeAxis) {
    case 'x+':
      t = (x - ramp.minX) / Math.max(0.001, ramp.maxX - ramp.minX);
      break;
    case 'x-':
      t = (ramp.maxX - x) / Math.max(0.001, ramp.maxX - ramp.minX);
      break;
    case 'z+':
      t = (z - ramp.minZ) / Math.max(0.001, ramp.maxZ - ramp.minZ);
      break;
    case 'z-':
      t = (ramp.maxZ - z) / Math.max(0.001, ramp.maxZ - ramp.minZ);
      break;
  }
  const clamped = Math.max(0, Math.min(1, t));
  return ramp.baseY + (ramp.topY - ramp.baseY) * clamped;
}

// ============================================================================
// City Plaza PvP Map ('city') — Open Center Square, Streets, Outer Buildings, Water
// ============================================================================

export const CITY_MAP_HALF_INNER = 78;
export const CITY_MAP_HALF_OUTER = 79.4;
export const CITY_MAP_PLAZA_HALF = 26;

export interface CityBuildingDef {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  paletteIndex: 0 | 1 | 2 | 3;
}

export const CITY_MAP_PLAYER_SPAWNS: ReadonlyArray<{
  id: string;
  label: string;
  x: number;
  z: number;
  facingYaw: number;
}> = [
  { id: 'city-south-plaza', label: 'South Plaza', x: 0, z: 21, facingYaw: 0 },
  { id: 'city-north-plaza', label: 'North Plaza', x: 0, z: -21, facingYaw: Math.PI },
  { id: 'city-east-plaza', label: 'East Plaza', x: 21, z: 0, facingYaw: Math.PI * 0.5 },
  { id: 'city-west-plaza', label: 'West Plaza', x: -21, z: 0, facingYaw: -Math.PI * 0.5 },
  { id: 'city-nw-ave', label: 'NW Boulevard', x: -33, z: -33, facingYaw: -Math.PI * 0.75 },
  { id: 'city-se-ave', label: 'SE Boulevard', x: 33, z: 33, facingYaw: Math.PI * 0.25 },
];

const CITY_QUADRANTS: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

// Simple clean perimeter city blocks (zero buildings in central square [-26..+26] or streets)
export const CITY_MAP_BUILDINGS: ReadonlyArray<CityBuildingDef> = CITY_QUADRANTS.flatMap(
  ([sx, sz], qIdx): CityBuildingDef[] => [
    // Outer Corner Tower
    {
      x: sx * 60,
      z: sz * 60,
      w: 12,
      h: qIdx % 2 === 0 ? 22 : 19,
      d: 12,
      paletteIndex: (qIdx % 4) as 0 | 1 | 2 | 3,
    },
    // N/S Avenue Flanking Building
    {
      x: sx * 24,
      z: sz * 57,
      w: 14,
      h: qIdx % 2 === 0 ? 13 : 15,
      d: 11,
      paletteIndex: ((qIdx + 1) % 4) as 0 | 1 | 2 | 3,
    },
    // E/W Avenue Flanking Building
    {
      x: sx * 57,
      z: sz * 24,
      w: 11,
      h: qIdx % 2 === 0 ? 16 : 12,
      d: 14,
      paletteIndex: ((qIdx + 2) % 4) as 0 | 1 | 2 | 3,
    },
    // Mid-Block Building
    {
      x: sx * 45,
      z: sz * 61,
      w: 11,
      h: qIdx % 2 === 0 ? 10 : 12,
      d: 10,
      paletteIndex: ((qIdx + 3) % 4) as 0 | 1 | 2 | 3,
    },
  ],
);

export const CITY_MAP_OBSTACLE_COLLIDERS: ReadonlyArray<AabbCollider> =
  CITY_MAP_BUILDINGS.map((b) => ({
    minX: b.x - b.w * 0.5,
    maxX: b.x + b.w * 0.5,
    minY: 0,
    maxY: b.h + 0.35,
    minZ: b.z - b.d * 0.5,
    maxZ: b.z + b.d * 0.5,
  }));

// ============================================================================
// PvP Coliseum Map ('pvp') — Large Multi-Point PvP Arena (1v1, Team Battle, FFA)
// ============================================================================

export const PVP_MAP_HALF_INNER = 68;
export const PVP_MAP_WALL_THICKNESS = 1.8;
export const PVP_MAP_WALL_HEIGHT = 5.4;
export const PVP_MAP_HALF_OUTER = PVP_MAP_HALF_INNER + PVP_MAP_WALL_THICKNESS;

export interface PvpSpawnPoint {
  x: number;
  z: number;
  facingYaw: number;
}

export const PVP_MAP_TEAM_A_SPAWNS: ReadonlyArray<PvpSpawnPoint> = [
  { x: 0, z: 54, facingYaw: 0 },
  { x: -6.5, z: 54, facingYaw: 0 },
  { x: 6.5, z: 54, facingYaw: 0 },
  { x: -12.5, z: 56, facingYaw: 0 },
];

export const PVP_MAP_TEAM_B_SPAWNS: ReadonlyArray<PvpSpawnPoint> = [
  { x: 0, z: -54, facingYaw: Math.PI },
  { x: -6.5, z: -54, facingYaw: Math.PI },
  { x: 6.5, z: -54, facingYaw: Math.PI },
  { x: 12.5, z: -56, facingYaw: Math.PI },
];

export const PVP_MAP_FFA_SPAWNS: ReadonlyArray<PvpSpawnPoint> = [
  { x: 0, z: 54, facingYaw: 0 },
  { x: 0, z: -54, facingYaw: Math.PI },
  { x: 54, z: 0, facingYaw: Math.PI * 0.5 },
  { x: -54, z: 0, facingYaw: -Math.PI * 0.5 },
  { x: -42, z: -42, facingYaw: -Math.PI * 0.75 },
  { x: 42, z: -42, facingYaw: Math.PI * 0.75 },
  { x: -42, z: 42, facingYaw: -Math.PI * 0.25 },
  { x: 42, z: 42, facingYaw: Math.PI * 0.25 },
];

const PW = PVP_MAP_HALF_INNER;
const PT = PVP_MAP_WALL_THICKNESS;
const PH = PVP_MAP_WALL_HEIGHT;

export const PVP_MAP_BOXES: ReadonlyArray<TestMapBoxDef> = [
  // 4 Perimeter Walls
  { x: 0, y: 0, z: -(PW + PT * 0.5), w: PW * 2 + PT * 2, h: PH, d: PT, kind: 'wall' },
  { x: 0, y: 0, z: PW + PT * 0.5, w: PW * 2 + PT * 2, h: PH, d: PT, kind: 'wall' },
  { x: -(PW + PT * 0.5), y: 0, z: 0, w: PT, h: PH, d: PW * 2, kind: 'wall' },
  { x: PW + PT * 0.5, y: 0, z: 0, w: PT, h: PH, d: PW * 2, kind: 'wall' },

  // South Team Base Deck (Team A) & Defensive Front Wall
  { x: 0, y: 0, z: 54, w: 30, h: 1.2, d: 14, kind: 'platform', color: '#244A8A' },
  { x: -8.5, y: 1.2, z: 47.6, w: 7, h: 2.2, d: 1.6, kind: 'block', color: '#2D5DB0' },
  { x: 8.5, y: 1.2, z: 47.6, w: 7, h: 2.2, d: 1.6, kind: 'block', color: '#2D5DB0' },

  // North Team Base Deck (Team B) & Defensive Front Wall
  { x: 0, y: 0, z: -54, w: 30, h: 1.2, d: 14, kind: 'platform', color: '#7D283A' },
  { x: -8.5, y: 1.2, z: -47.6, w: 7, h: 2.2, d: 1.6, kind: 'block', color: '#A3334B' },
  { x: 8.5, y: 1.2, z: -47.6, w: 7, h: 2.2, d: 1.6, kind: 'block', color: '#A3334B' },

  // Central Elevated Citadel Platform (4-way ramps)
  { x: 0, y: 0, z: 0, w: 18, h: 2.2, d: 18, kind: 'platform' },
  // 4 Center Citadel Corner Pillars (tactical cover & sightline breaks)
  { x: -6.5, y: 2.2, z: -6.5, w: 2.4, h: 3.4, d: 2.4, kind: 'block', color: '#334E82' },
  { x: 6.5, y: 2.2, z: -6.5, w: 2.4, h: 3.4, d: 2.4, kind: 'block', color: '#334E82' },
  { x: -6.5, y: 2.2, z: 6.5, w: 2.4, h: 3.4, d: 2.4, kind: 'block', color: '#334E82' },
  { x: 6.5, y: 2.2, z: 6.5, w: 2.4, h: 3.4, d: 2.4, kind: 'block', color: '#334E82' },

  // West & East Flanking Platforms
  { x: -34, y: 0, z: 0, w: 12, h: 2.0, d: 20, kind: 'platform' },
  { x: 34, y: 0, z: 0, w: 12, h: 2.0, d: 20, kind: 'platform' },

  // Mid-Arena Tactical Cover Pillars & Bastions (prevents spawn camping, creates lanes)
  { x: -19, y: 0, z: 24, w: 4.5, h: 3.4, d: 4.5, kind: 'block', color: '#29406E' },
  { x: 19, y: 0, z: 24, w: 4.5, h: 3.4, d: 4.5, kind: 'block', color: '#29406E' },
  { x: -19, y: 0, z: -24, w: 4.5, h: 3.4, d: 4.5, kind: 'block', color: '#29406E' },
  { x: 19, y: 0, z: -24, w: 4.5, h: 3.4, d: 4.5, kind: 'block', color: '#29406E' },

  { x: 0, y: 0, z: 28, w: 9, h: 2.6, d: 2.4, kind: 'block', color: '#3A5894' },
  { x: 0, y: 0, z: -28, w: 9, h: 2.6, d: 2.4, kind: 'block', color: '#3A5894' },

  // Outer Quadrant Monoliths & Cover Walls
  { x: -46, y: 0, z: -34, w: 6, h: 4.2, d: 6, kind: 'block', color: '#243860' },
  { x: 46, y: 0, z: -34, w: 6, h: 4.2, d: 6, kind: 'block', color: '#243860' },
  { x: -46, y: 0, z: 34, w: 6, h: 4.2, d: 6, kind: 'block', color: '#243860' },
  { x: 46, y: 0, z: 34, w: 6, h: 4.2, d: 6, kind: 'block', color: '#243860' },

  { x: -53, y: 0, z: 12, w: 3.2, h: 2.8, d: 8, kind: 'block', color: '#2E4678' },
  { x: -53, y: 0, z: -12, w: 3.2, h: 2.8, d: 8, kind: 'block', color: '#2E4678' },
  { x: 53, y: 0, z: 12, w: 3.2, h: 2.8, d: 8, kind: 'block', color: '#2E4678' },
  { x: 53, y: 0, z: -12, w: 3.2, h: 2.8, d: 8, kind: 'block', color: '#2E4678' },
];

export const PVP_MAP_RAMPS: ReadonlyArray<TestMapRampDef> = [
  // Team A Base Front Center Ramp
  { minX: -4.2, maxX: 4.2, minZ: 41.5, maxZ: 47, baseY: 0, topY: 1.2, slopeAxis: 'z+' },
  // Team B Base Front Center Ramp
  { minX: -4.2, maxX: 4.2, minZ: -47, maxZ: -41.5, baseY: 0, topY: 1.2, slopeAxis: 'z-' },
  // Center Citadel 4-Way Ramps
  { minX: -3.5, maxX: 3.5, minZ: -15.5, maxZ: -9, baseY: 0, topY: 2.2, slopeAxis: 'z+' },
  { minX: -3.5, maxX: 3.5, minZ: 9, maxZ: 15.5, baseY: 0, topY: 2.2, slopeAxis: 'z-' },
  { minX: -15.5, maxX: -9, minZ: -3.5, maxZ: 3.5, baseY: 0, topY: 2.2, slopeAxis: 'x+' },
  { minX: 9, maxX: 15.5, minZ: -3.5, maxZ: 3.5, baseY: 0, topY: 2.2, slopeAxis: 'x-' },
  // West Flanking Platform Ramps
  { minX: -37, maxX: -31, minZ: -16, maxZ: -10, baseY: 0, topY: 2.0, slopeAxis: 'z+' },
  { minX: -37, maxX: -31, minZ: 10, maxZ: 16, baseY: 0, topY: 2.0, slopeAxis: 'z-' },
  // East Flanking Platform Ramps
  { minX: 31, maxX: 37, minZ: -16, maxZ: -10, baseY: 0, topY: 2.0, slopeAxis: 'z+' },
  { minX: 31, maxX: 37, minZ: 10, maxZ: 16, baseY: 0, topY: 2.0, slopeAxis: 'z-' },
];

export const PVP_MAP_OBSTACLE_COLLIDERS: ReadonlyArray<AabbCollider> = PVP_MAP_BOXES.map(
  (b) => ({
    minX: b.x - b.w * 0.5,
    maxX: b.x + b.w * 0.5,
    minY: b.y,
    maxY: b.y + b.h,
    minZ: b.z - b.d * 0.5,
    maxZ: b.z + b.d * 0.5,
  }),
);


