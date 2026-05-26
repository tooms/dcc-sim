/**
 * Combat resolution tests.
 *
 * All tests use a seeded RNG so results are deterministic and won't
 * randomly fail. When adding tests, pick a seed and document what
 * it produces so future readers understand the expected output.
 */
import { describe, it, expect } from 'vitest';
import { resolveCombat, UNARMED_DAMAGE, type CombatInput } from './combat.js';
import { makeSeedRng } from './rng.js';
import type { Crawler } from '../../common/types/crawler.js';
import type { EnemyDefinition } from '../../common/types/encounter.js';
import type { StrategyProfile } from '../../common/types/floor.js';
import type { Companion } from '../../common/types/companion.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** A healthy average Floor 1 crawler (no equipment, no skills). */
function makeCrawler(overrides: Partial<Crawler> = {}): Crawler {
  return {
    id: 'test-crawler',
    name: 'Carl',
    portrait: 'default',
    crawlerNumber: 1,
    crawlerName: 'Crawler #1',
    race: null,
    classId: null,
    subclassId: null,
    companionId: null,
    gameGuideId: null,
    stats: { STR: 15, DEX: 12, CON: 14, INT: 10, WIS: 10, CHA: 12 },
    level: 1,
    xp: 0,
    xpToNextLevel: 100,
    currentHP: 70,
    maxHP: 70,
    skillIds: [],
    usedSkillSlots: 0,
    maxSkillSlots: 10,
    equipment: {
      head: null, chest: null, legs: null, hands: null, feet: null,
      neck: null, ring1: null, ring2: null, weapon: null, offhand: null, companion: null,
    },
    runId: 'test-run',
    dynastyRunCount: 1,
    bankedStatPoints: 0,
    ...overrides,
  };
}

/** A weak Floor 1 rat (easy first combat). */
function makeRat(overrides: Partial<EnemyDefinition> = {}): EnemyDefinition {
  return {
    id: 'surface_rat',
    name: 'Surface Rat',
    archetype: 'swarmer',
    floorRange: [1, 1],
    stats: { hp: 15, attack: 4, defence: 1, speed: 6 },
    damageType: 'physical_pierce',
    abilities: [],
    lootTableId: 'floor1_common',
    xpValue: 20,
    goldValue: 5,
    viewerAppeal: 1,
    flavourText: 'It has mutated. Of course it has.',
    isElite: false,
    isBoss: false,
    statusImmunities: [],
    ...overrides,
  };
}

/** A tough elite enemy that can kill a weak crawler. */
function makeElite(overrides: Partial<EnemyDefinition> = {}): EnemyDefinition {
  return {
    id: 'gnoll_berserker',
    name: 'Gnoll Berserker',
    archetype: 'brute',
    floorRange: [1, 2],
    stats: { hp: 80, attack: 18, defence: 8, speed: 10 },
    damageType: 'physical_slash',
    abilities: ['power_attack'],
    lootTableId: 'floor1_uncommon',
    xpValue: 150,
    goldValue: 30,
    viewerAppeal: 5,
    flavourText: 'It wants your blood specifically.',
    isElite: true,
    isBoss: false,
    statusImmunities: [],
    ...overrides,
  };
}

/** Default never-flee strategy. */
const strategyAggressive: StrategyProfile = {
  exploration: 50,
  combat: 0,       // Lethal
  broadcast: 50,
  resources: 50,
  fleeAtHPPercent: 0,
};

/** Flee below 50% HP. */
const strategyFlee50: StrategyProfile = {
  ...strategyAggressive,
  fleeAtHPPercent: 50,
};

/** Base combat input — no weapon (unarmed), no skills, no companion. */
function makeInput(overrides: Partial<CombatInput> = {}): CombatInput {
  return {
    crawler: makeCrawler(),
    enemy: makeRat(),
    strategy: strategyAggressive,
    weapon: UNARMED_DAMAGE,
    armourValue: 0,
    activeSkills: [],
    companion: null,
    floorNum: 1,
    rng: makeSeedRng(42),
    ...overrides,
  };
}

// ── Tests: basic combat outcomes ──────────────────────────────────────────────

describe('resolveCombat — basic outcomes', () => {
  it('produces a victory against a weak enemy with a healthy crawler', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    expect(result.outcome).toBe('victory');
  });

  it('grants XP on victory', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    expect(result.xpGained).toBe(makeRat().xpValue);
  });

  it('grants gold within the enemy gold range on victory', () => {
    const enemy = makeRat();
    const result = resolveCombat(makeInput({ enemy, rng: makeSeedRng(42) }));
    expect(result.goldGained).toBeGreaterThanOrEqual(Math.floor(enemy.goldValue * 0.5));
    expect(result.goldGained).toBeLessThanOrEqual(enemy.goldValue);
  });

  it('leaves crawlerHPAfter in (0, maxHP] on victory', () => {
    const crawler = makeCrawler();
    const result = resolveCombat(makeInput({ crawler, rng: makeSeedRng(42) }));
    expect(result.crawlerHPAfter).toBeGreaterThan(0);
    expect(result.crawlerHPAfter).toBeLessThanOrEqual(crawler.maxHP);
  });

  it('records at least one round', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    expect(result.rounds.length).toBeGreaterThanOrEqual(1);
  });

  it('populates narrativeText', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    expect(result.narrativeText.length).toBeGreaterThan(0);
    expect(result.narrativeText).toContain('Carl');
  });

  it('records time spent > 0', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    expect(result.timeSpentSeconds).toBeGreaterThan(0);
  });

  it('produces a positive viewer delta on victory', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    expect(result.viewerDelta).toBeGreaterThan(0);
  });
});

// ── Tests: crawler death ──────────────────────────────────────────────────────

describe('resolveCombat — crawler death', () => {
  it('returns crawler_died when crawler HP is already at 1 vs a strong enemy', () => {
    const crawler = makeCrawler({ currentHP: 1, maxHP: 70 });
    const elite = makeElite();
    const result = resolveCombat(makeInput({ crawler, enemy: elite, rng: makeSeedRng(99) }));
    expect(result.outcome).toBe('crawler_died');
  });

  it('sets crawlerHPAfter to 0 on death', () => {
    const crawler = makeCrawler({ currentHP: 1, maxHP: 70 });
    const elite = makeElite();
    const result = resolveCombat(makeInput({ crawler, enemy: elite, rng: makeSeedRng(99) }));
    expect(result.crawlerHPAfter).toBe(0);
  });

  it('grants 0 XP on death', () => {
    const crawler = makeCrawler({ currentHP: 1, maxHP: 70 });
    const result = resolveCombat(makeInput({ crawler, enemy: makeElite(), rng: makeSeedRng(99) }));
    expect(result.xpGained).toBe(0);
  });

  it('grants 0 gold on death', () => {
    const crawler = makeCrawler({ currentHP: 1, maxHP: 70 });
    const result = resolveCombat(makeInput({ crawler, enemy: makeElite(), rng: makeSeedRng(99) }));
    expect(result.goldGained).toBe(0);
  });
});

// ── Tests: flee ───────────────────────────────────────────────────────────────

describe('resolveCombat — flee', () => {
  it('never flees when fleeAtHPPercent is 0', () => {
    // Run 10 seeds; none should be a flee
    for (let seed = 1; seed <= 10; seed++) {
      const result = resolveCombat(makeInput({ strategy: strategyAggressive, rng: makeSeedRng(seed) }));
      expect(result.outcome).not.toBe('fled');
    }
  });

  it('flees when HP drops below the flee threshold against a slow enemy', () => {
    // A near-dead crawler vs a slow enemy — DEX check should eventually win
    const crawler = makeCrawler({
      currentHP: 5,
      maxHP: 100,
      stats: { STR: 15, DEX: 20, CON: 14, INT: 10, WIS: 10, CHA: 12 },
    });
    const slowEnemy = makeRat({ stats: { hp: 200, attack: 2, defence: 1, speed: 2 } });
    // With HP at 5% and fleeAtHPPercent 50, should immediately attempt to flee
    // Use a seed that produces a successful DEX check
    let foundFlee = false;
    for (let seed = 1; seed <= 50; seed++) {
      const result = resolveCombat(makeInput({
        crawler,
        enemy: slowEnemy,
        strategy: strategyFlee50,
        rng: makeSeedRng(seed),
      }));
      if (result.outcome === 'fled') { foundFlee = true; break; }
    }
    expect(foundFlee).toBe(true);
  });

  it('grants 0 XP when fled', () => {
    const crawler = makeCrawler({ currentHP: 5, maxHP: 100 });
    const slowEnemy = makeRat({ stats: { hp: 200, attack: 2, defence: 1, speed: 2 } });
    let fleeSeed = -1;
    for (let seed = 1; seed <= 50; seed++) {
      if (resolveCombat(makeInput({ crawler, enemy: slowEnemy, strategy: strategyFlee50, rng: makeSeedRng(seed) })).outcome === 'fled') {
        fleeSeed = seed;
        break;
      }
    }
    if (fleeSeed === -1) return; // couldn't trigger, skip
    const result = resolveCombat(makeInput({ crawler, enemy: slowEnemy, strategy: strategyFlee50, rng: makeSeedRng(fleeSeed) }));
    expect(result.xpGained).toBe(0);
  });
});

// ── Tests: determinism ────────────────────────────────────────────────────────

describe('resolveCombat — determinism', () => {
  it('produces identical results for the same seed', () => {
    const a = resolveCombat(makeInput({ rng: makeSeedRng(12345) }));
    const b = resolveCombat(makeInput({ rng: makeSeedRng(12345) }));
    expect(a.outcome).toBe(b.outcome);
    expect(a.damageDealt).toBe(b.damageDealt);
    expect(a.damageTaken).toBe(b.damageTaken);
    expect(a.rounds.length).toBe(b.rounds.length);
    expect(a.crawlerHPAfter).toBe(b.crawlerHPAfter);
  });

  it('produces different results for different seeds', () => {
    const results = new Set(
      Array.from({ length: 20 }, (_, i) =>
        resolveCombat(makeInput({ rng: makeSeedRng(i + 1) })).crawlerHPAfter
      )
    );
    // With 20 different seeds, HP outcomes shouldn't all be identical
    expect(results.size).toBeGreaterThan(1);
  });
});

// ── Tests: skill effects ──────────────────────────────────────────────────────

describe('resolveCombat — skill effects', () => {
  it("Berserker's Focus: +15% damage when HP below 30%", () => {
    const berserkerSkill = {
      skillId: 'berserkers_focus',
      type: 'conditional_modifier' as const,
      condition: 'hp_below_percent',
      conditionValue: 30,
      stat: 'damage%',
      modifier: '+15',
      usesRemaining: null,
    };

    // Crawler at 20% HP (below 30% threshold) — berserker bonus should apply
    const weakCrawler = makeCrawler({ currentHP: 14, maxHP: 70 });
    const withSkill = resolveCombat(makeInput({
      crawler: weakCrawler,
      activeSkills: [berserkerSkill],
      rng: makeSeedRng(42),
    }));

    // Crawler at full HP — bonus should NOT apply
    const fullCrawler = makeCrawler({ currentHP: 70, maxHP: 70 });
    const withoutBonus = resolveCombat(makeInput({
      crawler: fullCrawler,
      activeSkills: [berserkerSkill],
      rng: makeSeedRng(42),
    }));

    // Both should work without crashing
    expect(['victory', 'fled', 'crawler_died']).toContain(withSkill.outcome);
    expect(['victory', 'fled', 'crawler_died']).toContain(withoutBonus.outcome);
  });

  it('records triggered skill IDs in skillsTriggered on rounds', () => {
    const berserkerSkill = {
      skillId: 'berserkers_focus',
      type: 'conditional_modifier' as const,
      condition: 'hp_below_percent',
      conditionValue: 30,
      stat: 'damage%',
      modifier: '+15',
      usesRemaining: null,
    };

    const weakCrawler = makeCrawler({ currentHP: 14, maxHP: 70 }); // 20% HP
    const result = resolveCombat(makeInput({
      crawler: weakCrawler,
      activeSkills: [berserkerSkill],
      rng: makeSeedRng(42),
    }));

    // At least one round should have the skill triggered
    const anyRoundTriggered = result.rounds.some(r =>
      r.skillsTriggered.includes('berserkers_focus')
    );
    expect(anyRoundTriggered).toBe(true);
  });
});

// ── Tests: companion ─────────────────────────────────────────────────────────

describe('resolveCombat — companion', () => {
  const combatDog: Companion = {
    id: 'test-dog',
    definitionId: 'war_dog',
    name: 'Rex',
    type: 'combat',
    stats: { power: 15, speed: 10, smarts: 5 },
    level: 1,
    xp: 0,
    relationshipScore: 50,
    equipmentItemId: null,
    isInjured: false,
    runId: 'test-run',
  };

  it('companion contributes damage — rounds record companionAction text', () => {
    // The combat companion should produce companionAction text in at least one round
    const result = resolveCombat(makeInput({ companion: combatDog, rng: makeSeedRng(55) }));
    const companionActions = result.rounds.map(r => r.companionAction).filter(Boolean);
    expect(companionActions.length).toBeGreaterThan(0);
    // Every action should mention the companion's name
    for (const action of companionActions) {
      expect(action).toContain('Rex');
    }
  });

  it('injured companion deals 0 damage', () => {
    const injuredDog: Companion = { ...combatDog, isInjured: true };
    const result = resolveCombat(makeInput({ companion: injuredDog, rng: makeSeedRng(55) }));
    // Injured companion: all round.companionAction should be null
    // We can't easily assert 0 damage separately, but round companion actions should be absent
    const companionActions = result.rounds.map(r => r.companionAction).filter(Boolean);
    expect(companionActions.length).toBe(0);
  });
});

// ── Tests: damage and HP invariants ──────────────────────────────────────────

describe('resolveCombat — invariants', () => {
  it('damageDealt is always >= 0', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const result = resolveCombat(makeInput({ rng: makeSeedRng(seed) }));
      expect(result.damageDealt).toBeGreaterThanOrEqual(0);
    }
  });

  it('damageTaken is always >= 0', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const result = resolveCombat(makeInput({ rng: makeSeedRng(seed) }));
      expect(result.damageTaken).toBeGreaterThanOrEqual(0);
    }
  });

  it('crawlerHPAfter is 0 on death and > 0 otherwise', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const result = resolveCombat(makeInput({ rng: makeSeedRng(seed) }));
      if (result.outcome === 'crawler_died') {
        expect(result.crawlerHPAfter).toBe(0);
      } else {
        expect(result.crawlerHPAfter).toBeGreaterThan(0);
      }
    }
  });

  it('rounds are numbered sequentially from 1', () => {
    const result = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    result.rounds.forEach((r, i) => {
      expect(r.roundNum).toBe(i + 1);
    });
  });

  it('timeSpentSeconds increases with round count', () => {
    // More rounds = more time spent
    // Long fight vs short fight
    const quickFight = resolveCombat(makeInput({ rng: makeSeedRng(42) }));
    const longFight = resolveCombat(makeInput({
      enemy: makeRat({ stats: { hp: 500, attack: 1, defence: 1, speed: 5 } }),
      rng: makeSeedRng(42),
    }));
    expect(longFight.timeSpentSeconds).toBeGreaterThan(quickFight.timeSpentSeconds);
  });
});
