/**
 * Stairwell search and descent logic — pure simulation, no side effects.
 *
 * Responsibilities:
 *   1. calcStasisFlags()     — stasis / head-start status from time remaining
 *   2. canDescend()          — whether descent is currently permitted
 *   3. rollStairwellSearch() — simulate locating a stairwell (time + outcome)
 *
 * Floor 4 (earlyDescentBlocked): stairwells are physically sealed until the
 * final 6 hours of the floor — canDescend returns time_locked before that.
 *
 * Floors where stairwellsRequireUnlock = true (Floor 3+): the stairwell status
 * must reach 'unlocked' via completing the floor objective (boss kill / quest).
 * rollStairwellSearch cannot find them by exploring alone.
 */
import type { RNG } from './rng.js';
import type { StrategyProfile, StairwellStatus } from '../../common/types/floor.js';
import type { FloorDefinition } from '../../common/types/floor.js';
import {
  TIME_COSTS,
  STAIRWELL_STASIS_THRESHOLD_SECONDS,
} from '../../common/constants.js';
import { rollInt } from './rng.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface StasisFlags {
  /** true if entered stairwell with >6h remaining (stairwell wait / stasis effect). */
  isStasis: boolean;
  /** true if entered stairwell with 0–6h remaining (last-rush head-start bonus). */
  isHeadStart: boolean;
}

export interface CanDescendResult extends StasisFlags {
  canDescend: boolean;
  reason:
    | 'unlocked'      // all clear
    | 'time_locked'   // Floor 4: earlyDescentBlocked and too early
    | 'not_found'     // stairwell not yet located by the crawler
    | 'quest_required'; // requires floor objective completion
  timeRemainingSeconds: number;
}

export interface StairwellSearchResult {
  found: boolean;
  timeSpentSeconds: number;
  narrativeText: string;
}

// ── Stasis / head-start ───────────────────────────────────────────────────────

/**
 * Determine stasis and head-start flags from time remaining on the floor.
 *
 * At the exact threshold (= 6h) neither flag is set — both require strictly
 * greater or strictly less than the threshold.
 */
export function calcStasisFlags(timeRemainingSeconds: number): StasisFlags {
  return {
    isStasis: timeRemainingSeconds > STAIRWELL_STASIS_THRESHOLD_SECONDS,
    isHeadStart:
      timeRemainingSeconds > 0 && timeRemainingSeconds < STAIRWELL_STASIS_THRESHOLD_SECONDS,
  };
}

// ── Descent check ─────────────────────────────────────────────────────────────

/**
 * Check whether the crawler can descend right now.
 *
 * @param stairwellStatus    Current stairwell tracking for this floor
 * @param floorDef           Canonical floor definition (earlyDescentBlocked, etc.)
 * @param timeElapsedSeconds Sim time already spent on this floor
 */
export function canDescend(
  stairwellStatus: StairwellStatus,
  floorDef: Pick<
    FloorDefinition,
    'durationSeconds' | 'earlyDescentBlocked' | 'stairwellsRequireUnlock'
  >,
  timeElapsedSeconds: number,
): CanDescendResult {
  const timeRemainingSeconds = Math.max(0, floorDef.durationSeconds - timeElapsedSeconds);
  const flags = calcStasisFlags(timeRemainingSeconds);

  // Floor 4: stairwells physically sealed until final 6 hours
  if (floorDef.earlyDescentBlocked && timeRemainingSeconds > STAIRWELL_STASIS_THRESHOLD_SECONDS) {
    return { canDescend: false, reason: 'time_locked', timeRemainingSeconds, ...flags };
  }

  // Stairwell is accessible: 'unlocked' (quest done) or 'found' (located by search)
  if (stairwellStatus === 'unlocked' || stairwellStatus === 'found') {
    return { canDescend: true, reason: 'unlocked', timeRemainingSeconds, ...flags };
  }

  // Quest is in progress but not yet complete
  if (stairwellStatus === 'quest_active') {
    return { canDescend: false, reason: 'quest_required', timeRemainingSeconds, ...flags };
  }

  // 'locked' = not yet located / no quest started
  return { canDescend: false, reason: 'not_found', timeRemainingSeconds, ...flags };
}

// ── Stairwell search ─────────────────────────────────────────────────────────

/**
 * Simulate a crawler actively searching for a stairwell.
 *
 * On floors where `stairwellsRequireUnlock = true` the stairwell cannot be
 * located by exploring — the floor objective must be completed to unlock it.
 * Calling this function on such floors always returns `found: false`.
 *
 * Time is modified by the exploration slider:
 *   - Thorough (high exploration) = better floor knowledge = faster search
 *   - Blitz (low exploration) = less familiarity = slower search
 *
 * Find probability on free-stairwell floors: 65–90% based on exploration.
 */
export function rollStairwellSearch(
  floorDef: Pick<FloorDefinition, 'stairwellsRequireUnlock'>,
  strategy: StrategyProfile,
  rng: RNG,
): StairwellSearchResult {
  // Exploration factor: 0.75× at max exploration, 1.25× at zero
  const explorationFactor = 1.25 - (strategy.exploration / 100) * 0.5;
  const base = TIME_COSTS.stairwell_search_base; // 1 hour base
  const adjusted = Math.round(base * explorationFactor);
  const timeSpentSeconds = rollInt(Math.round(adjusted * 0.8), Math.round(adjusted * 1.2), rng);

  // Quest-gated floors — cannot be found by searching
  if (floorDef.stairwellsRequireUnlock) {
    return {
      found: false,
      timeSpentSeconds,
      narrativeText: 'The stairwell is sealed. You must complete the floor objective to unlock it.',
    };
  }

  // Free stairwells (Floors 1, 2, 7): success chance scales with exploration
  const findChance = 0.65 + (strategy.exploration / 100) * 0.25; // 0.65–0.90
  const found = rng() < findChance;

  return {
    found,
    timeSpentSeconds,
    narrativeText: found
      ? 'After scouring the floor you locate the stairwell descent.'
      : "You search but can't find the stairwell. More exploring needed.",
  };
}
