import { describe, it, expect, beforeEach } from 'vitest';
import { GameCache } from './cache.js';
import type { Run } from '../../common/types/run.js';
import type { Crawler } from '../../common/types/crawler.js';
import type { FloorRecord } from '../../common/types/floor.js';
import type { Item } from '../../common/types/item.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeRun(id = 'run-1'): Run {
  return {
    id,
    crawlerId: 'c-1',
    startedAt: 1000,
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
    settings: { simSpeed: 'full_auto', allowLegacyItems: false, showCanonicalCrawlerCounts: true },
  };
}

function makeCrawler(id = 'c-1', runId = 'run-1'): Crawler {
  return {
    id,
    name: 'Test',
    portrait: 'default',
    crawlerNumber: 1,
    crawlerName: 'Crawler #1',
    race: null,
    classId: null,
    subclassId: null,
    companionId: null,
    gameGuideId: null,
    stats: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
    level: 1,
    xp: 0,
    xpToNextLevel: 100,
    currentHP: 105,
    maxHP: 105,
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
}

function makeFloor(id = 'floor-1', runId = 'run-1', floorNum = 1): FloorRecord {
  return {
    id,
    runId,
    floorNum,
    startedAt: 1000,
    completedAt: null,
    durationSeconds: 432000,
    timeElapsedSeconds: 0,
    timeRemainingSeconds: 432000,
    status: 'active',
    stairwellStatus: 'locked',
    strategy: { exploration: 50, combat: 50, broadcast: 50, resources: 50, fleeAtHPPercent: 20 },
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

function makeItem(id = 'item-1', runId = 'run-1'): Item {
  return {
    id,
    runId,
    definitionId: 'rusty_knife',
    tier: 'common',
    slot: 'weapon',
    enchantments: [],
    quantity: 1,
    equippedBy: null,
    foundAt: { floorNum: 1, encounterId: 'enc-1', source: 'box' },
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GameCache', () => {
  let cache: GameCache;

  beforeEach(() => { cache = new GameCache(); });

  // ── put / get ──────────────────────────────────────────────────────────────

  it('stores and retrieves a Run', () => {
    const run = makeRun();
    cache.runs.set(run.id, run);
    expect(cache.runs.get('run-1')).toEqual(run);
  });

  it('stores and retrieves a Crawler', () => {
    const c = makeCrawler();
    cache.crawlers.set(c.id, c);
    expect(cache.crawlers.get('c-1')).toEqual(c);
  });

  it('stores and retrieves a FloorRecord', () => {
    const f = makeFloor();
    cache.floorRecords.set(f.id, f);
    expect(cache.floorRecords.get('floor-1')).toEqual(f);
  });

  it('returns undefined for a missing key', () => {
    expect(cache.runs.get('nonexistent')).toBeUndefined();
  });

  it('overwrites a record with the same id', () => {
    const run = makeRun();
    cache.runs.set(run.id, run);
    const updated: Run = { ...run, currentFloor: 3, floorReached: 3 };
    cache.runs.set(updated.id, updated);
    expect(cache.runs.get('run-1')!.currentFloor).toBe(3);
  });

  // ── delete ─────────────────────────────────────────────────────────────────

  it('deletes a record', () => {
    const run = makeRun();
    cache.runs.set(run.id, run);
    cache.runs.delete('run-1');
    expect(cache.runs.get('run-1')).toBeUndefined();
    expect(cache.runs.size).toBe(0);
  });

  // ── multiple stores independent ────────────────────────────────────────────

  it('stores in different stores do not interfere', () => {
    cache.runs.set('run-1', makeRun('run-1'));
    cache.runs.set('run-2', makeRun('run-2'));
    cache.crawlers.set('c-1', makeCrawler('c-1', 'run-1'));

    expect(cache.runs.size).toBe(2);
    expect(cache.crawlers.size).toBe(1);
    expect(cache.items.size).toBe(0);
  });

  it('totalSize sums all stores', () => {
    cache.runs.set('run-1', makeRun());
    cache.crawlers.set('c-1', makeCrawler());
    cache.items.set('item-1', makeItem());
    cache.items.set('item-2', makeItem('item-2'));
    expect(cache.totalSize).toBe(4);
  });

  // ── clear ──────────────────────────────────────────────────────────────────

  it('clear() wipes all stores', () => {
    cache.runs.set('run-1', makeRun());
    cache.crawlers.set('c-1', makeCrawler());
    cache.items.set('item-1', makeItem());
    cache.floorRecords.set('floor-1', makeFloor());
    cache.clear();
    expect(cache.totalSize).toBe(0);
    expect(cache.runs.size).toBe(0);
    expect(cache.crawlers.size).toBe(0);
  });

  // ── fresh instance ─────────────────────────────────────────────────────────

  it('starts empty', () => {
    expect(cache.totalSize).toBe(0);
  });

  it('each instance is independent', () => {
    const a = new GameCache();
    const b = new GameCache();
    a.runs.set('run-1', makeRun());
    expect(b.runs.size).toBe(0);
  });
});
