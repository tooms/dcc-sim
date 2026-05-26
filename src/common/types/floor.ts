// ─── Floor types ──────────────────────────────────────────────────────────────

export type FloorStatus = 'not_reached' | 'active' | 'complete' | 'failed';
export type StairwellStatus = 'locked' | 'quest_active' | 'unlocked' | 'found' | 'used';

/**
 * Player's per-floor strategy configuration.
 * All values are 0–100 sliders.
 */
export interface StrategyProfile {
  /** 0 = Blitz (fast stairwell, less loot), 100 = Thorough (max loot, more time) */
  exploration: number;
  /** 0 = Lethal (kill everything), 100 = Pacifist (avoid combat where possible) */
  combat: number;
  /** 0 = Performer (stunts/engagement), 100 = Ghost (stay invisible) */
  broadcast: number;
  /** 0 = Wasteful (use consumables freely), 100 = Hoarder (save everything) */
  resources: number;
  /** Flee combat when HP drops below this percentage (0 = never flee) */
  fleeAtHPPercent: number;
}

/** One floor's record within a run. */
export interface FloorRecord {
  id: string;
  runId: string;
  floorNum: number;
  startedAt: number;               // unix ms
  completedAt: number | null;
  durationSeconds: number;         // canonical floor duration limit
  timeElapsedSeconds: number;      // sim time actually spent on this floor
  timeRemainingSeconds: number;    // at point of stairwell entry (or 0 if timed out)
  status: FloorStatus;
  stairwellStatus: StairwellStatus;
  strategy: StrategyProfile;
  encounterIds: string[];
  bossDefeated: boolean;
  goldEarned: number;
  xpEarned: number;
  viewersAtStart: number;
  viewersAtEnd: number;
  isStasis: boolean;               // true if entered stairwell with >6h remaining
  isHeadStart: boolean;            // true if entered stairwell with <6h remaining
  stairwellUnlockQuestId: string | null;
}

/** Floor definition loaded from content/floors/floor-XX.json */
export interface FloorDefinition {
  floorNum: number;
  name: string;
  theme: string;
  durationSeconds: number;
  stairwells: number;
  canonicalCrawlerCount: number | null;
  isTutorial: boolean;
  isNarrative: boolean;            // Scolopendra/Volcano floor
  narrativeAct: number | null;     // 1–6 for narrative floors
  isGeographicallySplit: boolean;  // Floors 1–2: separate sections per region
  stairwellsRequireUnlock: boolean; // Floor 3+: must complete quest/kill boss
  earlyDescentBlocked: boolean;     // Floor 4: stairwells sealed until final 6h
  publiclyBroadcast: boolean;      // false on Floor 1
  description: string;
  mechanic: FloorMechanic | null;
  enemyPoolIds: string[];
  eventPoolIds: string[];
  bossIds: string[];
  merchantInventoryPool: string;
  closingMechanism: string;        // how crawlers die when time runs out
  ambientText: string;
}

export interface FloorMechanic {
  id: string;
  name: string;
  description: string;
  /** Key used by the sim engine to apply mechanic-specific logic */
  engineKey: string;
}
