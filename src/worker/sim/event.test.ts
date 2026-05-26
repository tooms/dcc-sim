import { describe, it, expect } from 'vitest';
import { filterEligibleEvents, pickEvent, resolveEvent } from './event.js';
import type { EventContext } from './event.js';
import type { EventDefinition, EventOutcome } from '../../common/types/event.js';
import type { StrategyProfile } from '../../common/types/floor.js';
import { makeSeedRng } from './rng.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeOutcome(type: EventOutcome['type']): EventOutcome {
  return {
    type,
    tier: null,
    amount: null,
    statChanges: null,
    viewerDelta: type === 'viewer_delta' ? 500 : null,
    narrativeText: `${type} happened.`,
    storyStateKey: null,
  };
}

function makeEvent(overrides: Partial<EventDefinition> = {}): EventDefinition {
  return {
    id: 'evt_basic',
    poolId: 'floor1',
    name: 'Mysterious Chest',
    trigger: 'any',
    weight: 10,
    conditions: [],
    description: 'A chest appears.',
    choices: [
      { id: 'open', label: 'Open', conditions: [], outcome: makeOutcome('loot_box') },
      { id: 'skip', label: 'Skip', conditions: [], outcome: makeOutcome('nothing') },
    ],
    isPausePoint: false,
    isNarrative: false,
    narrativeAct: null,
    flavourText: 'The chest gleams.',
    singleFire: false,
    ...overrides,
  };
}

const BASE_CTX: EventContext = {
  floorNum: 1,
  runId: 'run-test',
  stats: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
  level: 1,
  viewerCount: 5000,
  viewerTier: 'rising_star',
  hpRatio: 1.0,
  hasCompanion: false,
  classId: null,
  skillIds: [],
  storyState: {},
  firedEventIds: new Set(),
};

const STRATEGY_DEFAULT: StrategyProfile = {
  exploration: 50, combat: 50, broadcast: 50, resources: 50, fleeAtHPPercent: 20,
};

const STRATEGY_LETHAL: StrategyProfile = {
  exploration: 50, combat: 0, broadcast: 50, resources: 50, fleeAtHPPercent: 0,
};

const STRATEGY_GHOST: StrategyProfile = {
  exploration: 50, combat: 80, broadcast: 100, resources: 50, fleeAtHPPercent: 30,
};

// ── filterEligibleEvents ──────────────────────────────────────────────────────

describe('filterEligibleEvents', () => {
  it('returns all events when no conditions and empty firedSet', () => {
    const pool = [makeEvent({ id: 'a' }), makeEvent({ id: 'b' })];
    const result = filterEligibleEvents(pool, BASE_CTX);
    expect(result).toHaveLength(2);
  });

  it('filters out events with unmet floor_min condition', () => {
    const evt = makeEvent({ conditions: [{ type: 'floor_min', value: 5 }] });
    const result = filterEligibleEvents([evt], BASE_CTX); // floorNum=1
    expect(result).toHaveLength(0);
  });

  it('keeps events whose floor_min condition is met', () => {
    const evt = makeEvent({ conditions: [{ type: 'floor_min', value: 1 }] });
    const result = filterEligibleEvents([evt], BASE_CTX);
    expect(result).toHaveLength(1);
  });

  it('filters out singleFire events already in firedEventIds', () => {
    const evt = makeEvent({ id: 'unique_evt', singleFire: true });
    const ctx: EventContext = { ...BASE_CTX, firedEventIds: new Set(['unique_evt']) };
    expect(filterEligibleEvents([evt], ctx)).toHaveLength(0);
  });

  it('keeps singleFire events not yet fired', () => {
    const evt = makeEvent({ id: 'unique_evt', singleFire: true });
    expect(filterEligibleEvents([evt], BASE_CTX)).toHaveLength(1);
  });

  it('filters based on has_companion condition', () => {
    const evt = makeEvent({ conditions: [{ type: 'has_companion', value: true }] });
    const withCompanion: EventContext = { ...BASE_CTX, hasCompanion: true };
    expect(filterEligibleEvents([evt], BASE_CTX)).toHaveLength(0);
    expect(filterEligibleEvents([evt], withCompanion)).toHaveLength(1);
  });

  it('filters based on stat_above condition', () => {
    const evt = makeEvent({ conditions: [{ type: 'stat_above', value: 'STR:15' }] });
    // STR=10, threshold=15 → not above
    expect(filterEligibleEvents([evt], BASE_CTX)).toHaveLength(0);
    const highStr: EventContext = {
      ...BASE_CTX,
      stats: { ...BASE_CTX.stats, STR: 20 },
    };
    expect(filterEligibleEvents([evt], highStr)).toHaveLength(1);
  });
});

// ── pickEvent ─────────────────────────────────────────────────────────────────

describe('pickEvent', () => {
  it('returns null for an empty pool', () => {
    expect(pickEvent([], makeSeedRng(1))).toBeNull();
  });

  it('returns the only event in a single-item pool', () => {
    const evt = makeEvent();
    const result = pickEvent([evt], makeSeedRng(42));
    expect(result?.id).toBe(evt.id);
  });

  it('heavy-weight events are picked more often across many draws', () => {
    const heavy = makeEvent({ id: 'heavy', weight: 100 });
    const light = makeEvent({ id: 'light', weight: 1 });
    const pool = [heavy, light];
    const counts: Record<string, number> = { heavy: 0, light: 0 };
    for (let seed = 0; seed < 200; seed++) {
      const picked = pickEvent(pool, makeSeedRng(seed));
      if (picked) counts[picked.id] = (counts[picked.id] ?? 0) + 1;
    }
    expect(counts.heavy).toBeGreaterThan(counts.light * 5);
  });

  it('is deterministic with the same seed', () => {
    const pool = [makeEvent({ id: 'a', weight: 5 }), makeEvent({ id: 'b', weight: 5 })];
    const r1 = pickEvent(pool, makeSeedRng(7));
    const r2 = pickEvent(pool, makeSeedRng(7));
    expect(r1?.id).toBe(r2?.id);
  });
});

// ── resolveEvent ──────────────────────────────────────────────────────────────

describe('resolveEvent', () => {
  it('returns a resolution with a valid choiceId', () => {
    const evt = makeEvent();
    const result = resolveEvent(evt, BASE_CTX, STRATEGY_DEFAULT, makeSeedRng(1));
    expect(['open', 'skip']).toContain(result.choiceId);
    expect(result.eventId).toBe('evt_basic');
    expect(result.timeSpentSeconds).toBeGreaterThan(0);
  });

  it('falls back gracefully when no choices meet conditions', () => {
    const evt = makeEvent({
      choices: [
        {
          id: 'impossible',
          label: 'Need companion',
          conditions: [{ type: 'has_companion', value: true }],
          outcome: makeOutcome('loot_box'),
        },
      ],
    });
    const result = resolveEvent(evt, BASE_CTX, STRATEGY_DEFAULT, makeSeedRng(1));
    expect(result.choiceId).toBe('fallback');
    expect(result.outcome.type).toBe('nothing');
  });

  it('lethal strategy prefers the combat choice', () => {
    const evt = makeEvent({
      choices: [
        { id: 'fight', label: 'Fight', conditions: [], outcome: makeOutcome('combat') },
        { id: 'flee',  label: 'Flee',  conditions: [], outcome: makeOutcome('nothing') },
      ],
    });
    const result = resolveEvent(evt, BASE_CTX, STRATEGY_LETHAL, makeSeedRng(1));
    expect(result.choiceId).toBe('fight');
  });

  it('ghost strategy prefers the nothing/hide choice', () => {
    const evt = makeEvent({
      choices: [
        { id: 'fight', label: 'Fight',    conditions: [], outcome: makeOutcome('combat') },
        { id: 'hide',  label: 'Stay low', conditions: [], outcome: makeOutcome('nothing') },
      ],
    });
    const result = resolveEvent(evt, BASE_CTX, STRATEGY_GHOST, makeSeedRng(1));
    expect(result.choiceId).toBe('hide');
  });

  it('isPausePoint always returns the first eligible choice', () => {
    const evt = makeEvent({ isPausePoint: true });
    // First choice is 'open' (loot_box)
    const result = resolveEvent(evt, BASE_CTX, STRATEGY_GHOST, makeSeedRng(1));
    expect(result.choiceId).toBe('open');
  });

  it('skill_offer and companion_gain choices are highly preferred', () => {
    const evt = makeEvent({
      choices: [
        { id: 'skill', label: 'Learn skill', conditions: [], outcome: makeOutcome('skill_offer') },
        { id: 'skip',  label: 'Skip',        conditions: [], outcome: makeOutcome('nothing') },
      ],
    });
    const result = resolveEvent(evt, BASE_CTX, STRATEGY_DEFAULT, makeSeedRng(1));
    expect(result.choiceId).toBe('skill');
  });

  it('is deterministic with the same RNG seed', () => {
    const evt = makeEvent();
    const r1 = resolveEvent(evt, BASE_CTX, STRATEGY_DEFAULT, makeSeedRng(42));
    const r2 = resolveEvent(evt, BASE_CTX, STRATEGY_DEFAULT, makeSeedRng(42));
    expect(r1.choiceId).toBe(r2.choiceId);
    expect(r1.timeSpentSeconds).toBe(r2.timeSpentSeconds);
  });
});
