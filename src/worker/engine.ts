/**
 * Sim engine — orchestrates all pure sim functions into a floor-by-floor game loop.
 *
 * Responsibilities:
 *   - startRun()      — create Run + Crawler + FloorRecord 1, seed the cache
 *   - tick()          — one sim step (encounter / explore / rest / stairwell search)
 *   - getSnapshot()   — read current state from cache
 *   - flush()         — persist cache to IDB at commit points
 *
 * The engine holds the seeded RNG so the entire run is reproducible from its seed.
 * All randomness flows through this.rng.
 */
import type { Crawler, CrawlerStats } from '../common/types/crawler.js';
import type { FloorRecord, StrategyProfile } from '../common/types/floor.js';
import type { ItemDefinition, EnchantmentDefinition, Item, LootBox } from '../common/types/item.js';
import type { EnemyDefinition } from '../common/types/encounter.js';
import type { EventDefinition } from '../common/types/event.js';
import type { Run, RunSettings, RunSnapshot, RunStatus } from '../common/types/run.js';
import { FLOOR_DATA, DERIVED, TIME_COSTS } from '../common/constants.js';
import type { RNG } from './sim/rng.js';
import { makeSeedRng, rollDie, rollInt } from './sim/rng.js';
import { resolveCombat, UNARMED_DAMAGE } from './sim/combat.js';
import type { CombatResult } from './sim/combat.js';
import { generateAndOpenBox, drawBoxTier } from './sim/loot.js';
import type { OpenBoxResult } from './sim/loot.js';
import { rollStairwellSearch } from './sim/stairwell.js';
import type { StairwellSearchResult } from './sim/stairwell.js';
import { addXP } from './sim/level.js';
import type { LevelUpEvent } from './sim/level.js';
import { applyViewerDelta } from './sim/broadcast.js';
import { GameCache } from './db/cache.js';
import { snapshotFromCache, seedCache } from './db/persist.js';
import type { DccDB } from './db/db.js';

// ── Public types ──────────────────────────────────────────────────────────────

/** All content pools required to simulate a floor. Loaded from content/ by the caller. */
export interface ContentBundle {
  itemPool: readonly ItemDefinition[];
  enchantmentPool: readonly EnchantmentDefinition[];
  enemyPool: readonly EnemyDefinition[];
  eventPool: readonly EventDefinition[];
}

export interface StartRunInput {
  crawlerName: string;
  settings: RunSettings;
  seed: number;
  /** Starting strategy. Defaults to balanced (all 50). */
  strategy?: StrategyProfile;
}

export type TickResult =
  | { type: 'encounter';        combat: CombatResult;          levelUps: LevelUpEvent[]; timeSpentSeconds: number; snapshot: RunSnapshot }
  | { type: 'explore';          items: Item[];                  levelUps: LevelUpEvent[]; timeSpentSeconds: number; snapshot: RunSnapshot }
  | { type: 'search_stairwell'; search: StairwellSearchResult;  levelUps: LevelUpEvent[]; timeSpentSeconds: number; snapshot: RunSnapshot }
  | { type: 'rest';             hpRestored: number;             levelUps: LevelUpEvent[]; timeSpentSeconds: number; snapshot: RunSnapshot }
  | { type: 'floor_complete';   floorNum: number;               levelUps: LevelUpEvent[]; timeSpentSeconds: number; snapshot: RunSnapshot }
  | { type: 'run_over';         status: RunStatus; cause: string | null; levelUps: LevelUpEvent[]; timeSpentSeconds: number; snapshot: RunSnapshot };

// ── Constants ─────────────────────────────────────────────────────────────────

const DEFAULT_STRATEGY: StrategyProfile = {
  exploration: 50, combat: 50, broadcast: 50, resources: 50, fleeAtHPPercent: 20,
};

// ── Engine ────────────────────────────────────────────────────────────────────

export class SimEngine {
  private readonly cache = new GameCache();
  private rng: RNG;
  private db: DccDB | null = null;
  private activeRunId: string | null = null;

  constructor(seed: number) {
    this.rng = makeSeedRng(seed);
  }

  /** Attach an IDB connection so flush() can persist state. */
  setDB(db: DccDB): void {
    this.db = db;
  }

  // ── Run lifecycle ───────────────────────────────────────────────────────────

  /** Create a new run, seed the cache, and return the initial snapshot. */
  startRun(input: StartRunInput): RunSnapshot {
    const runId = crypto.randomUUID();
    const crawlerId = crypto.randomUUID();
    const stats = generateStats(this.rng);
    const level = 1;
    const maxHP = DERIVED.maxHP(stats.CON, level);

    const crawler: Crawler = {
      id: crawlerId,
      name: input.crawlerName,
      portrait: 'default',
      crawlerNumber: rollInt(1_000_000, 13_000_000, this.rng),
      crawlerName: `Crawler #${rollInt(1_000_000, 13_000_000, this.rng)}`,
      race: null,
      classId: null,
      subclassId: null,
      companionId: null,
      gameGuideId: null,
      stats,
      level,
      xp: 0,
      xpToNextLevel: 100, // xpToLevel(1)
      currentHP: maxHP,
      maxHP,
      skillIds: [],
      usedSkillSlots: 0,
      maxSkillSlots: 10,
      equipment: {
        head: null, chest: null, legs: null, hands: null, feet: null,
        neck: null, ring1: null, ring2: null, weapon: null, offhand: null, companion: null,
      },
      runId,
      dynastyRunCount: 0,
      bankedStatPoints: 0,
    };

    const run: Run = {
      id: runId,
      crawlerId,
      startedAt: Date.now(),
      endedAt: null,
      currentFloor: 1,
      floorReached: 1,
      status: 'active',
      causeOfDeath: null,
      peakViewerCount: 0,
      currentViewerCount: 0,
      totalGoldEarned: 0,
      totalDungeonCredits: 0,
      isDesperadoMember: false,
      activeSponsorContractIds: [],
      settings: input.settings,
    };

    const floorRecord = makeFloorRecord(runId, 1, input.strategy ?? DEFAULT_STRATEGY);

    const snapshot: RunSnapshot = {
      run,
      crawler,
      floorRecords: [floorRecord],
      items: [],
      lootBoxes: [],
    };

    seedCache(this.cache, snapshot);
    this.activeRunId = runId;
    return snapshot;
  }

  /** Load a run from IDB into the cache. Requires setDB() first. */
  async loadRun(runId: string): Promise<RunSnapshot | null> {
    if (!this.db) throw new Error('No DB attached — call setDB() first');
    const { loadRunFromDB } = await import('./db/persist.js');
    const snapshot = await loadRunFromDB(this.db, runId);
    if (!snapshot) return null;
    seedCache(this.cache, snapshot);
    this.activeRunId = runId;
    return snapshot;
  }

  /** Current snapshot without advancing the sim. */
  getSnapshot(): RunSnapshot | null {
    return this.activeRunId ? snapshotFromCache(this.cache, this.activeRunId) : null;
  }

  /** Flush all cached records to IDB. No-op if no DB attached. */
  async flush(): Promise<void> {
    if (this.db) await this.cache.flush(this.db);
  }

  // ── Tick ────────────────────────────────────────────────────────────────────

  /**
   * Advance the sim by one step.
   * Picks the most appropriate action given the current floor state and strategy,
   * executes it, updates the cache, and returns a typed TickResult.
   */
  tick(content: ContentBundle): TickResult {
    const runId = this.activeRunId;
    if (!runId) throw new Error('No active run — call startRun() or loadRun() first');

    const run = this.cache.runs.get(runId)!;
    const crawler = [...this.cache.crawlers.values()].find(c => c.runId === runId)!;
    const floor = currentFloor(this.cache, runId)!;
    const floorDef = FLOOR_DATA[floor.floorNum - 1];

    // ── Terminal: crawler dead ──────────────────────────────────────────────
    if (crawler.currentHP <= 0) {
      return this.endRun(run, crawler, floor, 'dead', 'HP reached zero', 0);
    }

    // ── Terminal: floor timer expired ────────────────────────────────────────
    if (floor.timeElapsedSeconds >= floor.durationSeconds) {
      const cause = floorDef
        ? `Floor ${floor.floorNum} ${floorDef.closingMechanism}`
        : `Floor ${floor.floorNum} timer expired`;
      return this.endRun(run, crawler, floor, 'dead', cause, 0);
    }

    // ── Floor complete: stairwell already located ────────────────────────────
    if (floor.stairwellStatus === 'found' || floor.stairwellStatus === 'unlocked') {
      return this.completeFloor(run, crawler, floor);
    }

    // ── Select and execute next action ───────────────────────────────────────
    const action = selectAction(floor, crawler, content, this.rng);

    switch (action) {
      case 'encounter':   return this.runEncounter(run, crawler, floor, content);
      case 'rest':        return this.runRest(run, crawler, floor);
      case 'explore':     return this.runExplore(run, crawler, floor, content);
      default:            return this.runStairwellSearch(run, crawler, floor);
    }
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  private runEncounter(
    run: Run,
    crawler: Crawler,
    floor: FloorRecord,
    content: ContentBundle,
  ): TickResult {
    const eligible = content.enemyPool.filter(
      e => e.floorRange[0] <= floor.floorNum && floor.floorNum <= e.floorRange[1],
    );
    if (eligible.length === 0) return this.runExplore(run, crawler, floor, content);

    const enemy = eligible[Math.floor(this.rng() * eligible.length)];
    const combat = resolveCombat({
      crawler,
      enemy,
      strategy: floor.strategy,
      weapon: UNARMED_DAMAGE,
      armourValue: 0,
      activeSkills: [],
      companion: null,
      floorNum: floor.floorNum,
      rng: this.rng,
    });

    const { xpResult, levelUps } = applyXP(crawler, combat.xpGained);
    const newViewers = applyViewerDelta(run.currentViewerCount, combat.viewerDelta);

    const updatedCrawler: Crawler = {
      ...xpResult.crawler,
      currentHP: Math.max(0, combat.crawlerHPAfter),
    };
    const updatedFloor: FloorRecord = advanceTime(floor, combat.timeSpentSeconds, {
      xp: combat.xpGained,
      gold: combat.goldGained,
    });
    const updatedRun: Run = {
      ...run,
      currentViewerCount: newViewers,
      peakViewerCount: Math.max(run.peakViewerCount, newViewers),
      totalGoldEarned: run.totalGoldEarned + combat.goldGained,
    };

    this.cache.crawlers.set(updatedCrawler.id, updatedCrawler);
    this.cache.floorRecords.set(updatedFloor.id, updatedFloor);
    this.cache.runs.set(updatedRun.id, updatedRun);

    const snapshot = snapshotFromCache(this.cache, run.id)!;

    if (combat.outcome === 'crawler_died') {
      return this.endRun(updatedRun, updatedCrawler, updatedFloor,
        'dead', `Killed by ${enemy.name}`, combat.timeSpentSeconds);
    }

    return { type: 'encounter', combat, levelUps, timeSpentSeconds: combat.timeSpentSeconds, snapshot };
  }

  private runExplore(
    run: Run,
    _crawler: Crawler,
    floor: FloorRecord,
    content: ContentBundle,
  ): TickResult {
    const timeSpentSeconds = rollInt(
      TIME_COSTS.exploration_room_min,
      TIME_COSTS.exploration_room_max,
      this.rng,
    );

    let openResult: OpenBoxResult | null = null;
    let newItems: Item[] = [];
    let newBoxes: LootBox[] = [];

    if (content.itemPool.length > 0 && this.rng() < 0.4) {
      const tier = drawBoxTier({}, this.rng);
      const ctx = { floorNum: floor.floorNum, runId: run.id, sourceId: floor.id };
      openResult = generateAndOpenBox(tier, ctx, content.itemPool, content.enchantmentPool, this.rng);
      newItems = openResult.items;
      newBoxes = [openResult.box];
      for (const item of newItems) this.cache.items.set(item.id, item);
      for (const box of newBoxes) this.cache.lootBoxes.set(box.id, box);
    }

    const updatedFloor = advanceTime(floor, timeSpentSeconds, {});
    this.cache.floorRecords.set(updatedFloor.id, updatedFloor);

    return {
      type: 'explore',
      items: newItems,
      levelUps: [],
      timeSpentSeconds,
      snapshot: snapshotFromCache(this.cache, run.id)!,
    };
  }

  private runRest(run: Run, crawler: Crawler, floor: FloorRecord): TickResult {
    const timeSpentSeconds = TIME_COSTS.safe_room_rest;
    const restoreAmount = Math.floor(crawler.maxHP * 0.4);
    const restoredHP = Math.min(crawler.maxHP, crawler.currentHP + restoreAmount);
    const hpRestored = restoredHP - crawler.currentHP;

    const updatedCrawler: Crawler = { ...crawler, currentHP: restoredHP };
    const updatedFloor = advanceTime(floor, timeSpentSeconds, {});

    this.cache.crawlers.set(updatedCrawler.id, updatedCrawler);
    this.cache.floorRecords.set(updatedFloor.id, updatedFloor);

    return {
      type: 'rest',
      hpRestored,
      levelUps: [],
      timeSpentSeconds,
      snapshot: snapshotFromCache(this.cache, run.id)!,
    };
  }

  private runStairwellSearch(run: Run, _crawler: Crawler, floor: FloorRecord): TickResult {
    const floorDef = FLOOR_DATA[floor.floorNum - 1];
    const floorDefForSearch = floorDef
      ? { stairwellsRequireUnlock: floorDef.stairwellsRequireUnlock }
      : { stairwellsRequireUnlock: false };

    const search = rollStairwellSearch(floorDefForSearch, floor.strategy, this.rng);
    const updatedFloor: FloorRecord = {
      ...advanceTime(floor, search.timeSpentSeconds, {}),
      stairwellStatus: search.found ? 'found' : floor.stairwellStatus,
    };

    this.cache.floorRecords.set(updatedFloor.id, updatedFloor);

    return {
      type: 'search_stairwell',
      search,
      levelUps: [],
      timeSpentSeconds: search.timeSpentSeconds,
      snapshot: snapshotFromCache(this.cache, run.id)!,
    };
  }

  // ── Floor / run transitions ─────────────────────────────────────────────────

  private completeFloor(run: Run, crawler: Crawler, floor: FloorRecord): TickResult {
    const isLastFloor = floor.floorNum >= 18;
    const timeSpentSeconds = 0;

    const completedFloor: FloorRecord = {
      ...floor,
      status: 'complete',
      completedAt: Date.now(),
      timeRemainingSeconds: Math.max(0, floor.durationSeconds - floor.timeElapsedSeconds),
      isStasis: floor.timeElapsedSeconds < floor.durationSeconds - 6 * 3600,
      isHeadStart: !floor.isStasis &&
        floor.timeElapsedSeconds < floor.durationSeconds,
    };
    this.cache.floorRecords.set(completedFloor.id, completedFloor);

    if (isLastFloor) {
      return this.endRun(run, crawler, completedFloor, 'won', null, 0);
    }

    // Start next floor
    const nextFloorNum = floor.floorNum + 1;
    const nextFloor = makeFloorRecord(run.id, nextFloorNum, floor.strategy);
    this.cache.floorRecords.set(nextFloor.id, nextFloor);

    const updatedRun: Run = {
      ...run,
      currentFloor: nextFloorNum,
      floorReached: Math.max(run.floorReached, nextFloorNum),
    };
    this.cache.runs.set(updatedRun.id, updatedRun);

    return {
      type: 'floor_complete',
      floorNum: floor.floorNum,
      levelUps: [],
      timeSpentSeconds,
      snapshot: snapshotFromCache(this.cache, run.id)!,
    };
  }

  private endRun(
    run: Run,
    _crawler: Crawler,
    _floor: FloorRecord,
    status: RunStatus,
    cause: string | null,
    timeSpentSeconds: number,
  ): TickResult {
    const updatedRun: Run = { ...run, status, endedAt: Date.now(), causeOfDeath: cause };
    this.cache.runs.set(updatedRun.id, updatedRun);

    return {
      type: 'run_over',
      status,
      cause,
      levelUps: [],
      timeSpentSeconds,
      snapshot: snapshotFromCache(this.cache, run.id)!,
    };
  }
}

// ── Private helpers ───────────────────────────────────────────────────────────

function generateStats(rng: RNG): CrawlerStats {
  const keys: (keyof CrawlerStats)[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
  const stats = {} as CrawlerStats;
  for (const k of keys) {
    // 4d6 drop lowest — range 3–18
    const rolls = [rollDie(6, rng), rollDie(6, rng), rollDie(6, rng), rollDie(6, rng)];
    rolls.sort((a, b) => a - b);
    stats[k] = rolls[1] + rolls[2] + rolls[3];
  }
  return stats;
}

function makeFloorRecord(runId: string, floorNum: number, strategy: StrategyProfile): FloorRecord {
  const floorDef = FLOOR_DATA[floorNum - 1];
  const duration = floorDef?.durationSeconds ?? 7 * 24 * 3600;
  return {
    id: crypto.randomUUID(),
    runId,
    floorNum,
    startedAt: Date.now(),
    completedAt: null,
    durationSeconds: duration,
    timeElapsedSeconds: 0,
    timeRemainingSeconds: duration,
    status: 'active',
    stairwellStatus: 'locked',
    strategy,
    encounterIds: [],
    bossDefeated: false,
    goldEarned: 0,
    xpEarned: 0,
    viewersAtStart: 0,
    viewersAtEnd: 0,
    isStasis: false,
    isHeadStart: false,
    stairwellUnlockQuestId: null,
  };
}

function currentFloor(cache: GameCache, runId: string): FloorRecord | undefined {
  const run = cache.runs.get(runId);
  if (!run) return undefined;
  return [...cache.floorRecords.values()]
    .filter(f => f.runId === runId && f.floorNum === run.currentFloor)
    .find(Boolean);
}

function advanceTime(
  floor: FloorRecord,
  seconds: number,
  earned: { xp?: number; gold?: number },
): FloorRecord {
  const newElapsed = floor.timeElapsedSeconds + seconds;
  return {
    ...floor,
    timeElapsedSeconds: newElapsed,
    timeRemainingSeconds: Math.max(0, floor.durationSeconds - newElapsed),
    xpEarned: floor.xpEarned + (earned.xp ?? 0),
    goldEarned: floor.goldEarned + (earned.gold ?? 0),
  };
}

function applyXP(crawler: Crawler, xpGained: number): { xpResult: ReturnType<typeof addXP>; levelUps: LevelUpEvent[] } {
  const xpResult = addXP(crawler, xpGained);
  return { xpResult, levelUps: xpResult.levelUps };
}

type ActionType = 'encounter' | 'explore' | 'search_stairwell' | 'rest';

function selectAction(
  floor: FloorRecord,
  crawler: Crawler,
  content: ContentBundle,
  rng: RNG,
): ActionType {
  const { exploration, combat: combatSlider, resources } = floor.strategy;
  const hpRatio = crawler.currentHP / crawler.maxHP;

  const restWeight        = hpRatio < 0.3 ? resources * 0.6 : 0;
  const searchWeight      = Math.max(5, (100 - exploration) * 0.5);
  const encounterWeight   = content.enemyPool.length > 0 ? 30 + (100 - combatSlider) * 0.1 : 0;
  const exploreWeight     = exploration * 0.4;

  const actions: ActionType[]  = ['rest', 'search_stairwell', 'encounter', 'explore'];
  const weights                = [restWeight, searchWeight, encounterWeight, exploreWeight];
  const total                  = weights.reduce((s, w) => s + w, 0);

  if (total <= 0) return 'explore';

  let r = rng() * total;
  for (let i = 0; i < actions.length; i++) {
    r -= weights[i];
    if (r <= 0) return actions[i];
  }
  return actions[actions.length - 1];
}
