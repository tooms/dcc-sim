/**
 * Level-up and stat allocation — pure simulation, no side effects.
 *
 * Responsibilities:
 *   1. addXP()              — accumulate XP and trigger level-ups
 *   2. allocateStatPoints() — spend banked stat points into stats
 *   3. initialXpToNextLevel() — seed xpToNextLevel on a new Crawler record
 */
import type { Crawler, CrawlerStats } from '../../common/types/crawler.js';
import {
  xpToLevel,
  LEVEL_UP_STAT_POINTS,
  DERIVED,
  STAT_HARD_CAP,
} from '../../common/constants.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface LevelUpEvent {
  newLevel: number;
  statPointsGained: number;
  newMaxHP: number;
}

export interface AddXPResult {
  crawler: Crawler;
  xpGained: number;
  levelsGained: number;
  levelUps: LevelUpEvent[];
}

/** Maps stat names to the number of points to add. */
export type StatAllocation = Partial<Record<keyof CrawlerStats, number>>;

export interface AllocateResult {
  crawler: Crawler;
  /** Points actually spent (may be less than requested if caps were hit). */
  pointsSpent: number;
  /** Stats that hit STAT_HARD_CAP and could not receive all requested points. */
  cappedStats: (keyof CrawlerStats)[];
}

// ── XP accumulation ───────────────────────────────────────────────────────────

/**
 * Add XP to a crawler, triggering level-ups as thresholds are crossed.
 *
 * Stat points earned at each level-up go into `bankedStatPoints`.
 * The caller should call allocateStatPoints() at a natural pause point.
 *
 * Returns a new Crawler (immutable update — does not mutate the input).
 */
export function addXP(crawler: Readonly<Crawler>, xpGained: number): AddXPResult {
  let c: Crawler = { ...crawler, xp: crawler.xp + xpGained };
  const levelUps: LevelUpEvent[] = [];

  while (c.xp >= c.xpToNextLevel) {
    // Consume XP and increment level
    c = {
      ...c,
      xp: c.xp - c.xpToNextLevel,
      level: c.level + 1,
      bankedStatPoints: c.bankedStatPoints + LEVEL_UP_STAT_POINTS,
    };
    // Recalculate HP and next-level threshold using the new level
    const newMaxHP = DERIVED.maxHP(c.stats.CON, c.level);
    c = {
      ...c,
      maxHP: newMaxHP,
      currentHP: Math.min(c.currentHP, newMaxHP),
      xpToNextLevel: xpToLevel(c.level),
    };
    levelUps.push({ newLevel: c.level, statPointsGained: LEVEL_UP_STAT_POINTS, newMaxHP });
  }

  return { crawler: c, xpGained, levelsGained: levelUps.length, levelUps };
}

// ── Stat allocation ───────────────────────────────────────────────────────────

/**
 * Spend banked stat points into specific stats.
 *
 * Rules:
 *   - Total allocation must not exceed `crawler.bankedStatPoints` — throws if violated.
 *   - Each stat is capped at `STAT_HARD_CAP`; excess points above the cap are
 *     not spent (returned as remaining `bankedStatPoints`).
 *   - `cappedStats` lists any stat that could not receive all requested points.
 */
export function allocateStatPoints(
  crawler: Readonly<Crawler>,
  allocation: StatAllocation,
): AllocateResult {
  const entries = Object.entries(allocation) as [keyof CrawlerStats, number][];
  const totalRequested = entries.reduce((sum, [, v]) => sum + (v ?? 0), 0);

  if (totalRequested > crawler.bankedStatPoints) {
    throw new Error(
      `Allocation requests ${totalRequested} points but only ${crawler.bankedStatPoints} are banked`,
    );
  }

  const newStats = { ...crawler.stats };
  const cappedStats: (keyof CrawlerStats)[] = [];
  let totalSpent = 0;

  for (const [stat, points] of entries) {
    if (!points || points <= 0) continue;
    const headroom = STAT_HARD_CAP - newStats[stat];
    const toApply = Math.min(points, headroom);
    if (toApply < points) cappedStats.push(stat);
    newStats[stat] += toApply;
    totalSpent += toApply;
  }

  const newMaxHP = DERIVED.maxHP(newStats.CON, crawler.level);

  return {
    crawler: {
      ...crawler,
      stats: newStats,
      bankedStatPoints: crawler.bankedStatPoints - totalSpent,
      maxHP: newMaxHP,
      currentHP: Math.min(crawler.currentHP, newMaxHP),
    },
    pointsSpent: totalSpent,
    cappedStats,
  };
}

// ── Convenience ───────────────────────────────────────────────────────────────

/**
 * Return the xpToNextLevel for a crawler at the given level.
 * Use when initialising a new Crawler record.
 */
export function initialXpToNextLevel(level: number): number {
  return xpToLevel(level);
}
