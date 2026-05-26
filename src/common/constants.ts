// ─── Game constants ───────────────────────────────────────────────────────────
// All canonical values come from the DCC wiki and books.
// Fan-canon values are marked with a // [fan-canon] comment.

import type { FloorDefinition } from './types/index.js';
import type { ViewerTier } from './types/broadcast.js';

// ── Stats ─────────────────────────────────────────────────────────────────────

export const STAT_SOFT_CAP = 30;   // diminishing returns above this
export const STAT_HARD_CAP = 50;   // absolute cap without special unlocks

export const BASE_SKILL_SLOTS = 10;
export const LEVEL_UP_STAT_POINTS = 5;   // [fan-canon] stat points per level-up
export const LEVEL_UP_SKILL_OFFER_COUNT = 3; // skills offered at each level-up

// ── XP curve ─────────────────────────────────────────────────────────────────
// [fan-canon] XP required to reach each level (index = level - 1)
// Formula: Math.floor(100 * (level ^ 1.5))
export function xpToLevel(level: number): number {
  return Math.floor(100 * Math.pow(level, 1.5));
}

// ── Derived stats formulas ────────────────────────────────────────────────────
// [fan-canon] — derived from DCC stat system intent
export const DERIVED = {
  maxHP: (con: number, level: number) => con * 10 + level * 5,
  dodgeChance: (dex: number) => Math.min(dex * 0.015, 0.6),  // cap 60%
  critChance: (dex: number, classBonus = 0) => dex * 0.005 + classBonus,
  viewerAppeal: (cha: number, broadcastBonus = 0) => cha * 2 + broadcastBonus,
  carryWeightKg: (str: number) => str * 5,
} as const;

// ── Floors ────────────────────────────────────────────────────────────────────

/**
 * Canonical floor data. Duration in seconds.
 * Crawler counts from the Earth season of Dungeon Crawler World.
 */
export const FLOOR_DATA: Readonly<Omit<FloorDefinition, 'enemyPoolIds' | 'eventPoolIds' | 'bossIds' | 'merchantInventoryPool' | 'ambientText' | 'mechanic'>>[] = [
  {
    floorNum: 1,
    name: 'First Floor',
    theme: 'Tutorial / Generic Fantasy',
    durationSeconds: 5 * 24 * 3600,   // 5 days
    stairwells: 75_000,
    canonicalCrawlerCount: 13_000_000,
    isTutorial: true,
    isNarrative: false,
    narrativeAct: null,
    isGeographicallySplit: true,
    stairwellsRequireUnlock: false,
    earlyDescentBlocked: false,
    publiclyBroadcast: false,          // recapped only, not live
    description: 'A sprawling grid of passages and tunnels hewn from rock. Split into regional sections — crawlers from different parts of the world cannot interact.',
    closingMechanism: 'floor collapse',
  },
  {
    floorNum: 2,
    name: 'Second Floor',
    theme: 'Tutorial / Generic Fantasy',
    durationSeconds: 6 * 24 * 3600,   // 6 days (legal minimum this season; normally up to 10)
    stairwells: 37_500,
    canonicalCrawlerCount: 1_292_526,
    isTutorial: true,
    isNarrative: false,
    narrativeAct: null,
    isGeographicallySplit: true,
    stairwellsRequireUnlock: false,
    earlyDescentBlocked: false,
    publiclyBroadcast: true,           // ratings go live at floor start
    description: 'The final tutorial floor. Viewer ratings go live. Ratings, PR agents, and companion acquisition all begin here.',
    closingMechanism: 'floor collapse',
  },
  {
    floorNum: 3,
    name: 'The Over City',
    theme: 'Urban / Scolopendra Act 1',
    durationSeconds: 8 * 24 * 3600,
    stairwells: 18_750,
    canonicalCrawlerCount: 700_000,
    isTutorial: false,
    isNarrative: true,
    narrativeAct: 1,
    isGeographicallySplit: false,      // entry is fully randomised
    stairwellsRequireUnlock: true,
    earlyDescentBlocked: false,
    publiclyBroadcast: true,
    description: 'Urban ruins designed to look like the Earth\'s surface. Artificial sky, wooden plank floor. Race/class selection, stat allocation, Desperado Club, sponsor early bids.',
    closingMechanism: 'floor collapse',
  },
  {
    floorNum: 4,
    name: 'The Iron Tangle',
    theme: 'Trains',
    durationSeconds: 10 * 24 * 3600,
    stairwells: 9_375,
    canonicalCrawlerCount: 389_441,
    isTutorial: false,
    isNarrative: false,
    narrativeAct: null,
    isGeographicallySplit: false,
    stairwellsRequireUnlock: true,
    earlyDescentBlocked: true,         // stairwells sealed until final 6 hours
    publiclyBroadcast: true,
    description: 'Entirely interconnected subway tunnels. Colour-coded lines, train stations, and the Abyss. Leaderboard with bounties goes live.',
    closingMechanism: 'trains derail and flood tunnels',
  },
  {
    floorNum: 5,
    name: 'The Bubbles',
    theme: 'Bubble Domes',
    durationSeconds: 15 * 24 * 3600,
    stairwells: 4_688,
    canonicalCrawlerCount: 178_887,
    isTutorial: false,
    isNarrative: false,
    narrativeAct: null,
    isGeographicallySplit: false,
    stairwellsRequireUnlock: true,     // all 4 quadrant castles must fall
    earlyDescentBlocked: false,
    publiclyBroadcast: true,
    description: '1,172 sealed bubble domes, each with 4 quadrants (Land/Sea/Air/Sub). All 4 castles must be captured before any stairwell opens. Cooperative.',
    closingMechanism: 'bubbles collapse inward',
  },
  {
    floorNum: 6,
    name: 'The Hunting Grounds',
    theme: 'Hunting Ground / Scolopendra Act 2',
    durationSeconds: 17 * 24 * 3600,
    stairwells: 2_344,
    canonicalCrawlerCount: 85_223,
    isTutorial: false,
    isNarrative: true,
    narrativeAct: 2,
    isGeographicallySplit: false,
    stairwellsRequireUnlock: true,
    earlyDescentBlocked: false,
    publiclyBroadcast: true,
    description: '400×300 km jungle floor. Alien hunters (outworlders) released to hunt crawlers. Final sponsor bidding round. At least one unguarded exit in Zockau.',
    closingMechanism: 'jungle collapse',
  },
  {
    floorNum: 7,
    name: 'The Great Race',
    theme: 'Fairytale Maze',
    durationSeconds: 20 * 24 * 3600,
    stairwells: 1_172,
    canonicalCrawlerCount: 38_532,
    isTutorial: false,
    isNarrative: false,
    narrativeAct: null,
    isGeographicallySplit: false,
    stairwellsRequireUnlock: false,    // stairwells in the middle; reaching = unlocking
    earlyDescentBlocked: false,
    publiclyBroadcast: true,
    description: 'Prince Rupert\'s Drop-shaped one-way branching maze. No dead ends, no backtracking. Paths close after 10 crawlers or 1 party pass. Zero tubes single-use.',
    closingMechanism: 'maze collapses from the outside in',
  },
  {
    floorNum: 8,
    name: 'The Ghosts of Earth',
    theme: 'Earth Replica / Three-Phase',
    durationSeconds: 21 * 24 * 3600,
    stairwells: 586,
    canonicalCrawlerCount: 38_532,
    isTutorial: false,
    isNarrative: false,
    narrativeAct: null,
    isGeographicallySplit: false,
    stairwellsRequireUnlock: true,     // exit key needed (Phase 2)
    earlyDescentBlocked: false,
    publiclyBroadcast: true,
    description: 'Exact Earth replica in 293 regions. Ghost people, tangible objects. Forced squads of ≤5. Fill 6 squad slots before Phase 2 assault. Exit key required.',
    closingMechanism: 'memory fade — regions dissolve',
  },
  {
    floorNum: 9,
    name: 'Faction Wars',
    theme: 'Urban / Scolopendra Act 3',
    durationSeconds: 30 * 24 * 3600,  // 30 days OR 90h after winner declared
    stairwells: 293,
    canonicalCrawlerCount: 32_429,
    isTutorial: false,
    isNarrative: true,
    narrativeAct: 3,
    isGeographicallySplit: false,
    stairwellsRequireUnlock: true,
    earlyDescentBlocked: false,
    publiclyBroadcast: true,
    description: 'Crawlers conscripted into 9 alien faction armies fighting for Larracos. 1 NPC defending faction. Crawler extinction common. Survive or become a Warlord.',
    closingMechanism: 'floor collapses 90 hours after winner declared (or 30-day hard limit)',
  },
  // Floors 10–18: fan-canon durations; canonical names
  {
    floorNum: 10, name: 'Tenth Floor', theme: 'Unknown', // [fan-canon]
    durationSeconds: 25 * 24 * 3600, stairwells: 147, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: false, narrativeAct: null,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: '[Fan-canon] Post-Faction Wars. Details TBD.', closingMechanism: 'floor collapse',
  },
  {
    floorNum: 11, name: 'A Parade of Horribles', theme: 'Horror / Spectacle', // [fan-canon]
    durationSeconds: 25 * 24 * 3600, stairwells: 74, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: false, narrativeAct: null,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: '[Fan-canon] Name suggests horror spectacle. Details TBD.', closingMechanism: 'floor collapse',
  },
  {
    floorNum: 12, name: 'Halls of Ascendancy', theme: 'Celestial / Scolopendra Act 4',
    durationSeconds: 30 * 24 * 3600, stairwells: 37, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: true, narrativeAct: 4,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: 'Celestial Ascendency. Galaxy\'s wealthy élite PvP arena. Dungeon-close threshold check. [Fan-canon mechanics]', closingMechanism: 'celestial collapse',
  },
  {
    floorNum: 13, name: 'Thirteenth Floor', theme: 'Unknown', // [fan-canon]
    durationSeconds: 30 * 24 * 3600, stairwells: 19, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: false, narrativeAct: null,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: '[Fan-canon] Only one crawler in history reached Floor 13. Details TBD.', closingMechanism: 'floor collapse',
  },
  {
    floorNum: 14, name: 'Fourteenth Floor', theme: 'Unknown', // [fan-canon]
    durationSeconds: 30 * 24 * 3600, stairwells: 10, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: false, narrativeAct: null,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: '[Fan-canon] Details TBD.', closingMechanism: 'floor collapse',
  },
  {
    floorNum: 15, name: 'Sheol', theme: 'Hell / Scolopendra Act 5',
    durationSeconds: 30 * 24 * 3600, stairwells: 5, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: true, narrativeAct: 5,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: 'Named after the Hebrew concept of hell. Maximum stakes. [Fan-canon mechanics]', closingMechanism: 'hellfire',
  },
  {
    floorNum: 16, name: 'Agony of Mirrors', theme: 'Psychological', // [fan-canon]
    durationSeconds: 30 * 24 * 3600, stairwells: 3, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: false, narrativeAct: null,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: '[Fan-canon] Mirrors/reflection theme suggests psychological horror. Details TBD.', closingMechanism: 'mirrors shatter',
  },
  {
    floorNum: 17, name: 'The Backstage Death Maze', theme: 'Meta / Behind-the-Scenes',
    durationSeconds: 30 * 24 * 3600, stairwells: 2, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: false, narrativeAct: null,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: '"Backstage" suggests the production infrastructure of Dungeon Crawler World exposed. [Fan-canon mechanics]', closingMechanism: 'set collapses',
  },
  {
    floorNum: 18, name: 'Scolopendra\'s Lair', theme: 'Final / Scolopendra Act 6',
    durationSeconds: 30 * 24 * 3600, stairwells: 1, canonicalCrawlerCount: null,
    isTutorial: false, isNarrative: true, narrativeAct: 6,
    isGeographicallySplit: false, stairwellsRequireUnlock: true,
    earlyDescentBlocked: false, publiclyBroadcast: true,
    description: 'The final floor. The Scolopendra. The Scolopendra Club for élite spectators. Single stairwell. Completing this wins regency of Earth.',
    closingMechanism: 'the Scolopendra destroys everything',
  },
] as const;

// ── Viewer tiers ──────────────────────────────────────────────────────────────

export const VIEWER_TIER_THRESHOLDS: Record<ViewerTier, number> = {
  unknown: 0,
  rising_star: 1_000,
  fan_favourite: 50_000,
  celebrity: 500_000,
  legendary: 5_000_000,
};

export function getViewerTier(viewers: number): ViewerTier {
  if (viewers >= VIEWER_TIER_THRESHOLDS.legendary) return 'legendary';
  if (viewers >= VIEWER_TIER_THRESHOLDS.celebrity) return 'celebrity';
  if (viewers >= VIEWER_TIER_THRESHOLDS.fan_favourite) return 'fan_favourite';
  if (viewers >= VIEWER_TIER_THRESHOLDS.rising_star) return 'rising_star';
  return 'unknown';
}

// ── Stairwell timing rules ────────────────────────────────────────────────────

export const STAIRWELL_STASIS_THRESHOLD_SECONDS = 6 * 3600;   // >6h left = stasis
export const STAIRWELL_HEAD_START_THRESHOLD_SECONDS = 6 * 3600; // <6h left = head start

// ── Time costs per action (seconds) ──────────────────────────────────────────
// [fan-canon] — approximate sim time each action type consumes

export const TIME_COSTS = {
  combat_round_min: 120,           // 2 minutes
  combat_round_max: 600,           // 10 minutes
  trap_disarm: 900,                // 15 minutes
  puzzle: 1800,                    // 30 minutes
  npc_negotiation: 1200,           // 20 minutes
  safe_room_rest: 6 * 3600,        // 6 hours
  merchant_visit: 2700,            // 45 minutes
  exploration_room_min: 300,       // 5 minutes
  exploration_room_max: 1200,      // 20 minutes (modified by strategy)
  stairwell_search_base: 3600,     // 1 hour base; reduced by skills/companion
} as const;

// ── Loot box tier weights ─────────────────────────────────────────────────────
// [fan-canon] Relative draw weights

export const BOX_TIER_BASE_WEIGHTS = {
  common: 500,
  uncommon: 250,
  rare: 100,
  epic: 40,
  legendary: 9,
  platinum: 1,
} as const;
