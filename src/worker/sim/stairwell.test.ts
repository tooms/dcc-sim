import { describe, it, expect } from 'vitest';
import { calcStasisFlags, canDescend, rollStairwellSearch } from './stairwell.js';
import type { StrategyProfile } from '../../common/types/floor.js';
import { makeSeedRng } from './rng.js';
import { STAIRWELL_STASIS_THRESHOLD_SECONDS } from '../../common/constants.js';

// STAIRWELL_STASIS_THRESHOLD_SECONDS = 6 * 3600 = 21600

// ── Floor definition helpers ──────────────────────────────────────────────────

const FLOOR_FREE = {
  durationSeconds: 5 * 24 * 3600, // 432000 (Floor 1)
  earlyDescentBlocked: false,
  stairwellsRequireUnlock: false,
};

const FLOOR_QUEST = {
  durationSeconds: 8 * 24 * 3600, // 691200 (Floor 3)
  earlyDescentBlocked: false,
  stairwellsRequireUnlock: true,
};

const FLOOR_TIMELOCKED = {
  durationSeconds: 10 * 24 * 3600, // 864000 (Floor 4)
  earlyDescentBlocked: true,
  stairwellsRequireUnlock: true,
};

const STRATEGY_DEFAULT: StrategyProfile = {
  exploration: 50, combat: 50, broadcast: 50, resources: 50, fleeAtHPPercent: 20,
};

// ── calcStasisFlags ───────────────────────────────────────────────────────────

describe('calcStasisFlags', () => {
  it('isStasis when time remaining is well above threshold', () => {
    const flags = calcStasisFlags(STAIRWELL_STASIS_THRESHOLD_SECONDS + 3600);
    expect(flags.isStasis).toBe(true);
    expect(flags.isHeadStart).toBe(false);
  });

  it('isHeadStart when time remaining is below threshold but above 0', () => {
    const flags = calcStasisFlags(STAIRWELL_STASIS_THRESHOLD_SECONDS - 3600);
    expect(flags.isStasis).toBe(false);
    expect(flags.isHeadStart).toBe(true);
  });

  it('neither stasis nor head-start at exactly the threshold', () => {
    const flags = calcStasisFlags(STAIRWELL_STASIS_THRESHOLD_SECONDS);
    expect(flags.isStasis).toBe(false);
    expect(flags.isHeadStart).toBe(false);
  });

  it('neither stasis nor head-start at zero time remaining', () => {
    const flags = calcStasisFlags(0);
    expect(flags.isStasis).toBe(false);
    expect(flags.isHeadStart).toBe(false);
  });
});

// ── canDescend ────────────────────────────────────────────────────────────────

describe('canDescend', () => {
  it("returns not_found when status is 'locked'", () => {
    const result = canDescend('locked', FLOOR_FREE, 100);
    expect(result.canDescend).toBe(false);
    expect(result.reason).toBe('not_found');
  });

  it("returns quest_required when status is 'quest_active'", () => {
    const result = canDescend('quest_active', FLOOR_QUEST, 100);
    expect(result.canDescend).toBe(false);
    expect(result.reason).toBe('quest_required');
  });

  it("allows descent when status is 'found'", () => {
    const result = canDescend('found', FLOOR_FREE, 100);
    expect(result.canDescend).toBe(true);
    expect(result.reason).toBe('unlocked');
  });

  it("allows descent when status is 'unlocked'", () => {
    const result = canDescend('unlocked', FLOOR_QUEST, 100);
    expect(result.canDescend).toBe(true);
    expect(result.reason).toBe('unlocked');
  });

  it('Floor 4: returns time_locked while more than 6h remain', () => {
    // Floor 4: 864000s total; elapsed 100s → 863900s remaining > 21600
    const result = canDescend('unlocked', FLOOR_TIMELOCKED, 100);
    expect(result.canDescend).toBe(false);
    expect(result.reason).toBe('time_locked');
  });

  it('Floor 4: allows descent in the final 6 hours', () => {
    // Elapsed = 864000 - 10800 = 853200 → 10800s remaining < 21600
    const elapsed = FLOOR_TIMELOCKED.durationSeconds - (STAIRWELL_STASIS_THRESHOLD_SECONDS - 3600);
    const result = canDescend('unlocked', FLOOR_TIMELOCKED, elapsed);
    expect(result.canDescend).toBe(true);
    expect(result.reason).toBe('unlocked');
  });

  it('correctly computes timeRemainingSeconds', () => {
    const elapsed = 1000;
    const result = canDescend('found', FLOOR_FREE, elapsed);
    expect(result.timeRemainingSeconds).toBe(FLOOR_FREE.durationSeconds - elapsed);
  });

  it('sets isStasis flag when time remaining is above threshold', () => {
    // Very early into floor: lots of time remaining
    const result = canDescend('found', FLOOR_FREE, 1000);
    expect(result.isStasis).toBe(true);
    expect(result.isHeadStart).toBe(false);
  });

  it('sets isHeadStart flag when time remaining is below threshold', () => {
    const elapsed = FLOOR_FREE.durationSeconds - (STAIRWELL_STASIS_THRESHOLD_SECONDS - 3600);
    const result = canDescend('found', FLOOR_FREE, elapsed);
    expect(result.isStasis).toBe(false);
    expect(result.isHeadStart).toBe(true);
  });

  it('clamps timeRemainingSeconds at 0 when elapsed exceeds duration', () => {
    const result = canDescend('locked', FLOOR_FREE, FLOOR_FREE.durationSeconds + 9999);
    expect(result.timeRemainingSeconds).toBe(0);
  });
});

// ── rollStairwellSearch ───────────────────────────────────────────────────────

describe('rollStairwellSearch', () => {
  it('always returns found:false on quest-gated floors', () => {
    for (let seed = 0; seed < 20; seed++) {
      const result = rollStairwellSearch(FLOOR_QUEST, STRATEGY_DEFAULT, makeSeedRng(seed));
      expect(result.found).toBe(false);
    }
  });

  it('can return found:true on free-stairwell floors', () => {
    let foundCount = 0;
    for (let seed = 0; seed < 50; seed++) {
      const result = rollStairwellSearch(FLOOR_FREE, STRATEGY_DEFAULT, makeSeedRng(seed));
      if (result.found) foundCount++;
    }
    // With exploration=50: findChance = 0.65 + 0.5*0.25 = 0.775 — should find most of the time
    expect(foundCount).toBeGreaterThan(25);
  });

  it('always returns a positive timeSpentSeconds', () => {
    const result = rollStairwellSearch(FLOOR_FREE, STRATEGY_DEFAULT, makeSeedRng(1));
    expect(result.timeSpentSeconds).toBeGreaterThan(0);
  });

  it('thorough exploration (100) takes less time than blitz (0)', () => {
    const thorough: StrategyProfile = { ...STRATEGY_DEFAULT, exploration: 100 };
    const blitz: StrategyProfile    = { ...STRATEGY_DEFAULT, exploration: 0 };
    // Average over many seeds to smooth variance
    const avgTime = (strategy: StrategyProfile) => {
      let total = 0;
      for (let s = 0; s < 50; s++) {
        total += rollStairwellSearch(FLOOR_FREE, strategy, makeSeedRng(s)).timeSpentSeconds;
      }
      return total / 50;
    };
    expect(avgTime(thorough)).toBeLessThan(avgTime(blitz));
  });

  it('is deterministic with the same seed', () => {
    const r1 = rollStairwellSearch(FLOOR_FREE, STRATEGY_DEFAULT, makeSeedRng(99));
    const r2 = rollStairwellSearch(FLOOR_FREE, STRATEGY_DEFAULT, makeSeedRng(99));
    expect(r1.found).toBe(r2.found);
    expect(r1.timeSpentSeconds).toBe(r2.timeSpentSeconds);
  });

  it('includes narrativeText in the result', () => {
    const result = rollStairwellSearch(FLOOR_FREE, STRATEGY_DEFAULT, makeSeedRng(1));
    expect(typeof result.narrativeText).toBe('string');
    expect(result.narrativeText.length).toBeGreaterThan(0);
  });
});
