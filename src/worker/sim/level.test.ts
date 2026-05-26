import { describe, it, expect } from 'vitest';
import {
  addXP,
  allocateStatPoints,
  initialXpToNextLevel,
} from './level.js';
import type { Crawler } from '../../common/types/crawler.js';
import { xpToLevel, LEVEL_UP_STAT_POINTS, DERIVED, STAT_HARD_CAP } from '../../common/constants.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeCrawler(overrides: Partial<Crawler> = {}): Crawler {
  const stats = { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 };
  const maxHP = DERIVED.maxHP(stats.CON, 1); // 10*10 + 1*5 = 105
  return {
    id: 'c1',
    name: 'Test',
    portrait: 'default',
    crawlerNumber: 1,
    crawlerName: 'Crawler #1',
    race: null,
    classId: null,
    subclassId: null,
    companionId: null,
    gameGuideId: null,
    stats,
    level: 1,
    xp: 0,
    xpToNextLevel: xpToLevel(1), // 100
    currentHP: maxHP,
    maxHP,
    skillIds: [],
    usedSkillSlots: 0,
    maxSkillSlots: 10,
    equipment: {
      head: null, chest: null, legs: null, hands: null, feet: null,
      neck: null, ring1: null, ring2: null, weapon: null, offhand: null, companion: null,
    },
    runId: 'run-test',
    dynastyRunCount: 0,
    bankedStatPoints: 0,
    ...overrides,
  };
}

// ── addXP ─────────────────────────────────────────────────────────────────────

describe('addXP', () => {
  it('accumulates XP without levelling up', () => {
    const c = makeCrawler();
    const result = addXP(c, 50);
    expect(result.crawler.xp).toBe(50);
    expect(result.crawler.level).toBe(1);
    expect(result.levelsGained).toBe(0);
    expect(result.levelUps).toHaveLength(0);
  });

  it('levels up when XP reaches threshold', () => {
    const c = makeCrawler();
    // xpToLevel(1) = 100
    const result = addXP(c, 100);
    expect(result.crawler.level).toBe(2);
    expect(result.crawler.xp).toBe(0);
    expect(result.crawler.xpToNextLevel).toBe(xpToLevel(2)); // 282
    expect(result.levelsGained).toBe(1);
    expect(result.levelUps[0].newLevel).toBe(2);
  });

  it('carries overflow XP to the next level', () => {
    const c = makeCrawler();
    const result = addXP(c, 150); // 150 - 100 = 50 leftover
    expect(result.crawler.level).toBe(2);
    expect(result.crawler.xp).toBe(50);
  });

  it('handles multiple level-ups from a large XP gain', () => {
    const c = makeCrawler();
    // Level 1→2 needs 100; level 2→3 needs xpToLevel(2)=282; total = 382
    const result = addXP(c, xpToLevel(1) + xpToLevel(2));
    expect(result.crawler.level).toBe(3);
    expect(result.crawler.xp).toBe(0);
    expect(result.levelsGained).toBe(2);
    expect(result.crawler.xpToNextLevel).toBe(xpToLevel(3));
  });

  it('adds LEVEL_UP_STAT_POINTS to bankedStatPoints per level-up', () => {
    const c = makeCrawler();
    const result = addXP(c, xpToLevel(1) + xpToLevel(2)); // 2 level-ups
    expect(result.crawler.bankedStatPoints).toBe(LEVEL_UP_STAT_POINTS * 2);
  });

  it('recalculates maxHP on level-up', () => {
    const c = makeCrawler();
    const result = addXP(c, 100);
    const expectedHP = DERIVED.maxHP(c.stats.CON, 2);
    expect(result.crawler.maxHP).toBe(expectedHP);
    expect(result.levelUps[0].newMaxHP).toBe(expectedHP);
  });

  it('does not let currentHP exceed new maxHP after level-up', () => {
    // Crawler at max HP before level-up; maxHP goes up — currentHP stays at old max, then gets bumped by
    // the level-up to new max. Actually this test guards the reverse: if currentHP somehow exceeded new max.
    const preMaxHP = DERIVED.maxHP(10, 1); // 105
    const c = makeCrawler({ currentHP: preMaxHP });
    const result = addXP(c, 100);
    const newMax = DERIVED.maxHP(10, 2);
    // currentHP should be clamped to newMax (here it's below, so stays the same)
    expect(result.crawler.currentHP).toBeLessThanOrEqual(result.crawler.maxHP);
  });

  it('does not mutate the original crawler', () => {
    const c = makeCrawler();
    addXP(c, 200);
    expect(c.level).toBe(1);
    expect(c.xp).toBe(0);
  });
});

// ── allocateStatPoints ────────────────────────────────────────────────────────

describe('allocateStatPoints', () => {
  it('applies allocation to stats and deducts bankedStatPoints', () => {
    const c = makeCrawler({ bankedStatPoints: 10 });
    const result = allocateStatPoints(c, { STR: 3, DEX: 2 });
    expect(result.crawler.stats.STR).toBe(13);
    expect(result.crawler.stats.DEX).toBe(12);
    expect(result.crawler.bankedStatPoints).toBe(5);
    expect(result.pointsSpent).toBe(5);
    expect(result.cappedStats).toHaveLength(0);
  });

  it('recalculates maxHP when CON is allocated', () => {
    const c = makeCrawler({ bankedStatPoints: 5 });
    const result = allocateStatPoints(c, { CON: 5 });
    const expectedMaxHP = DERIVED.maxHP(15, 1);
    expect(result.crawler.maxHP).toBe(expectedMaxHP);
  });

  it('respects STAT_HARD_CAP and reports cappedStats', () => {
    const c = makeCrawler({
      stats: { STR: STAT_HARD_CAP - 2, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
      bankedStatPoints: 10,
    });
    // Request 5 into STR but only 2 fit
    const result = allocateStatPoints(c, { STR: 5 });
    expect(result.crawler.stats.STR).toBe(STAT_HARD_CAP);
    expect(result.pointsSpent).toBe(2);        // only 2 actually went in
    expect(result.cappedStats).toContain('STR');
    expect(result.crawler.bankedStatPoints).toBe(8); // 10 - 2 spent
  });

  it('throws if allocation exceeds banked points', () => {
    const c = makeCrawler({ bankedStatPoints: 3 });
    expect(() => allocateStatPoints(c, { STR: 5 })).toThrow();
  });

  it('ignores zero or missing allocations without throwing', () => {
    const c = makeCrawler({ bankedStatPoints: 10 });
    const result = allocateStatPoints(c, { STR: 0, DEX: 3 });
    expect(result.crawler.stats.STR).toBe(10); // unchanged
    expect(result.crawler.stats.DEX).toBe(13);
    expect(result.pointsSpent).toBe(3);
  });
});

// ── initialXpToNextLevel ──────────────────────────────────────────────────────

describe('initialXpToNextLevel', () => {
  it('returns xpToLevel for the given level', () => {
    expect(initialXpToNextLevel(1)).toBe(xpToLevel(1));
    expect(initialXpToNextLevel(5)).toBe(xpToLevel(5));
  });
});
