/**
 * Integration tests for persist.ts + db.ts using fake-indexeddb.
 *
 * fake-indexeddb/auto replaces globalThis.indexedDB with a pure-JS
 * implementation — no browser required, works in Vitest's Node env.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { openDccDB } from './db.js';
import { GameCache } from './cache.js';
import { seedCache, loadRunFromDB, snapshotFromCache, saveAndFlush } from './persist.js';
import type { RunSnapshot } from './persist.js';
import type { Run } from '../../common/types/run.js';
import type { Crawler } from '../../common/types/crawler.js';
import type { FloorRecord } from '../../common/types/floor.js';
import type { Item } from '../../common/types/item.js';
import type { LootBox } from '../../common/types/item.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

let _dbSeq = 0;
/** Each test gets its own isolated IDB instance. */
async function freshDB() {
  return openDccDB(`test-db-${++_dbSeq}`);
}

function makeSnapshot(runId = 'run-1'): RunSnapshot {
  const run: Run = {
    id: runId,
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

  const crawler: Crawler = {
    id: 'c-1',
    name: 'Carl',
    portrait: 'default',
    crawlerNumber: 4_892_011,
    crawlerName: 'Crawler #4892011',
    race: null,
    classId: null,
    subclassId: null,
    companionId: null,
    gameGuideId: null,
    stats: { STR: 12, DEX: 14, CON: 10, INT: 11, WIS: 9, CHA: 13 },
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

  const floorRecord: FloorRecord = {
    id: 'floor-1',
    runId,
    floorNum: 1,
    startedAt: 1000,
    completedAt: null,
    durationSeconds: 432_000,
    timeElapsedSeconds: 3600,
    timeRemainingSeconds: 428_400,
    status: 'active',
    stairwellStatus: 'locked',
    strategy: { exploration: 50, combat: 50, broadcast: 50, resources: 50, fleeAtHPPercent: 20 },
    encounterIds: ['enc-1'],
    bossDefeated: false,
    goldEarned: 10,
    xpEarned: 50,
    viewersAtStart: 0,
    viewersAtEnd: 0,
    isStasis: false,
    isHeadStart: false,
    stairwellUnlockQuestId: null,
  };

  const item: Item = {
    id: 'item-1',
    runId,
    definitionId: 'rusty_knife',
    tier: 'common',
    slot: 'weapon',
    enchantments: [],
    quantity: 1,
    equippedBy: null,
    foundAt: { floorNum: 1, encounterId: 'enc-1', source: 'box' },
  };

  const box: LootBox = {
    id: 'box-1',
    runId,
    tier: 'common',
    floorNum: 1,
    tableId: 'floor-1-common',
    openedAt: Date.now(),
    resultItemIds: ['item-1'],
  };

  return { run, crawler, floorRecords: [floorRecord], items: [item], lootBoxes: [box] };
}

// ── seedCache ─────────────────────────────────────────────────────────────────

describe('seedCache', () => {
  it('populates all relevant cache stores', () => {
    const cache = new GameCache();
    const snap = makeSnapshot();
    seedCache(cache, snap);

    expect(cache.runs.get('run-1')).toEqual(snap.run);
    expect(cache.crawlers.get('c-1')).toEqual(snap.crawler);
    expect(cache.floorRecords.get('floor-1')).toEqual(snap.floorRecords[0]);
    expect(cache.items.get('item-1')).toEqual(snap.items[0]);
    expect(cache.lootBoxes.get('box-1')).toEqual(snap.lootBoxes[0]);
  });

  it('does not touch unrelated stores', () => {
    const cache = new GameCache();
    seedCache(cache, makeSnapshot());
    expect(cache.broadcastTicks.size).toBe(0);
    expect(cache.sponsorContracts.size).toBe(0);
  });
});

// ── snapshotFromCache ─────────────────────────────────────────────────────────

describe('snapshotFromCache', () => {
  it('returns null when run is not in cache', () => {
    const cache = new GameCache();
    expect(snapshotFromCache(cache, 'missing')).toBeNull();
  });

  it('returns correct snapshot for loaded run', () => {
    const cache = new GameCache();
    const snap = makeSnapshot();
    seedCache(cache, snap);

    const result = snapshotFromCache(cache, 'run-1');
    expect(result).not.toBeNull();
    expect(result!.run.id).toBe('run-1');
    expect(result!.crawler.id).toBe('c-1');
    expect(result!.floorRecords).toHaveLength(1);
    expect(result!.items).toHaveLength(1);
  });

  it('only returns records belonging to the requested run', () => {
    const cache = new GameCache();
    // Snapshots must have distinct IDs — makeSnapshot uses runId as prefix to avoid collisions
    const snap1 = makeSnapshot('run-1');
    const snap2 = makeSnapshot('run-2');
    // Give run-2's records unique IDs so they don't overwrite run-1's
    snap2.crawler   = { ...snap2.crawler,     id: 'c-2',       runId: 'run-2' };
    snap2.run       = { ...snap2.run,         crawlerId: 'c-2' };
    snap2.floorRecords = snap2.floorRecords.map(f => ({ ...f, id: f.id + '-r2', runId: 'run-2' }));
    snap2.items        = snap2.items.map(i  => ({ ...i, id: i.id + '-r2',       runId: 'run-2' }));
    snap2.lootBoxes    = snap2.lootBoxes.map(b => ({ ...b, id: b.id + '-r2',    runId: 'run-2' }));

    seedCache(cache, snap1);
    seedCache(cache, snap2);

    const result1 = snapshotFromCache(cache, 'run-1');
    expect(result1).not.toBeNull();
    expect(result1!.floorRecords.every(f => f.runId === 'run-1')).toBe(true);
    expect(result1!.items.every(i => i.runId === 'run-1')).toBe(true);
  });
});

// ── loadRunFromDB ─────────────────────────────────────────────────────────────

describe('loadRunFromDB', () => {
  it('returns null for a run that does not exist', async () => {
    const db = await freshDB();
    const result = await loadRunFromDB(db, 'nonexistent');
    expect(result).toBeNull();
  });

  it('returns the run after flushing to IDB', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    const snap = makeSnapshot();
    seedCache(cache, snap);
    await cache.flush(db);

    const loaded = await loadRunFromDB(db, 'run-1');
    expect(loaded).not.toBeNull();
    expect(loaded!.run.id).toBe('run-1');
    expect(loaded!.crawler.name).toBe('Carl');
  });

  it('loads all floor records for the run', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    const snap = makeSnapshot();
    // Add a second floor record
    const floor2: FloorRecord = { ...snap.floorRecords[0], id: 'floor-2', floorNum: 2 };
    snap.floorRecords.push(floor2);
    seedCache(cache, snap);
    await cache.flush(db);

    const loaded = await loadRunFromDB(db, 'run-1');
    expect(loaded!.floorRecords).toHaveLength(2);
  });

  it('loads all items for the run', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    const snap = makeSnapshot();
    // Add a second item
    const item2: Item = { ...snap.items[0], id: 'item-2', definitionId: 'torn_shirt', slot: 'chest' };
    snap.items.push(item2);
    seedCache(cache, snap);
    await cache.flush(db);

    const loaded = await loadRunFromDB(db, 'run-1');
    expect(loaded!.items).toHaveLength(2);
  });
});

// ── saveAndFlush ──────────────────────────────────────────────────────────────

describe('saveAndFlush', () => {
  it('flushes cache to IDB and returns snapshot', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    const snap = makeSnapshot();
    seedCache(cache, snap);

    const result = await saveAndFlush(cache, db, 'run-1');
    expect(result).not.toBeNull();
    expect(result!.run.id).toBe('run-1');
  });

  it('data persists in IDB after flush — loadRunFromDB confirms it', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    seedCache(cache, makeSnapshot());

    await saveAndFlush(cache, db, 'run-1');

    // Load fresh from DB (not cache)
    const freshCache = new GameCache();
    const loaded = await loadRunFromDB(db, 'run-1');
    expect(loaded).not.toBeNull();
    expect(freshCache.runs.size).toBe(0); // wasn't populated
    seedCache(freshCache, loaded!);
    expect(freshCache.runs.size).toBe(1);
  });

  it('returns null for a runId not in the cache', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    const result = await saveAndFlush(cache, db, 'no-such-run');
    expect(result).toBeNull();
  });

  it('flush is idempotent — flushing twice does not corrupt data', async () => {
    const db = await freshDB();
    const cache = new GameCache();
    seedCache(cache, makeSnapshot());

    await saveAndFlush(cache, db, 'run-1');
    // Mutate cache
    cache.runs.get('run-1')!.currentFloor = 2;
    await cache.flush(db);

    const loaded = await loadRunFromDB(db, 'run-1');
    expect(loaded!.run.currentFloor).toBe(2);
  });
});
