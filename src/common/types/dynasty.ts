// ─── Dynasty types ────────────────────────────────────────────────────────────

/** Summary of a completed crawler — stored in the Hall of Crawlers. */
export interface CrawlerSummary {
  crawlerId: string;
  runId: string;
  name: string;
  classId: string | null;
  race: string | null;
  floorReached: number;
  causeOfDeath: string | null;
  status: 'dead' | 'won' | 'exited';
  peakViewerCount: number;
  endedAt: number;
  highlights: string[];   // top moments from the run
}

/** Best records for a single floor across all dynasty runs. */
export interface FloorBestRecord {
  floorNum: number;
  fastestClearSeconds: number | null;
  highestViewersOnExit: number | null;
  mostGoldEarned: number | null;
  crawlerId: string | null;
  runId: string | null;
}

/**
 * The Dynasty — one record per save file, updated after every run.
 * id is always 'singleton'.
 */
export interface Dynasty {
  id: 'singleton';
  totalRuns: number;
  deepestFloor: number;
  totalCrawlerDeaths: number;
  totalFloorsCleared: number;
  achievementIds: string[];
  unlockedClassIds: string[];       // classes unlocked via achievements
  unlockedCompanionIds: string[];   // companions unlocked via achievements
  hallOfCrawlers: CrawlerSummary[]; // all crawlers, sorted by floorReached desc
  floorRecords: FloorBestRecord[];
}

/**
 * Persistent story state — tracks narrative choices across all runs.
 * id format: `${floorNum}-${eventKey}`
 */
export interface StoryState {
  id: string;
  floorNum: number;
  eventKey: string;
  seen: boolean;
  choiceMade: string | null;
  runId: string;
  crawlerId: string;
  timestamp: number;
}
