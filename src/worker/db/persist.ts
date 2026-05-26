/**
 * High-level save / load helpers.
 *
 * These functions sit above GameCache and DccDB, orchestrating
 * the full lifecycle of loading, mutating, and persisting a run.
 *
 * Responsibilities:
 *   - seedCache()           — populate cache from a RunSnapshot (new run or loaded)
 *   - loadRunFromDB()       — read a run and all its records from IDB
 *   - snapshotFromCache()   — materialise a RunSnapshot from in-memory cache
 *   - saveAndFlush()        — write cache → IDB and return the current snapshot
 */
import type { Run } from '../../common/types/run.js';
import type { Crawler } from '../../common/types/crawler.js';
import type { FloorRecord } from '../../common/types/floor.js';
import type { Item, LootBox } from '../../common/types/item.js';
import type { GameCache } from './cache.js';
import type { DccDB } from './db.js';

// ── Types ─────────────────────────────────────────────────────────────────────

/** Everything needed to resume or review a run. */
export interface RunSnapshot {
  run: Run;
  crawler: Crawler;
  floorRecords: FloorRecord[];
  items: Item[];
  lootBoxes: LootBox[];
}

// ── Cache seeding ─────────────────────────────────────────────────────────────

/**
 * Write a RunSnapshot into the cache.
 * Use when starting a new run or after loading from IDB.
 */
export function seedCache(cache: GameCache, snapshot: RunSnapshot): void {
  cache.runs.set(snapshot.run.id, snapshot.run);
  cache.crawlers.set(snapshot.crawler.id, snapshot.crawler);
  for (const floor of snapshot.floorRecords) cache.floorRecords.set(floor.id, floor);
  for (const item of snapshot.items) cache.items.set(item.id, item);
  for (const box of snapshot.lootBoxes) cache.lootBoxes.set(box.id, box);
}

// ── DB load ───────────────────────────────────────────────────────────────────

/**
 * Load a run and all its related records directly from IndexedDB.
 * Returns null if the run ID does not exist in the DB.
 *
 * Does NOT populate the cache — call seedCache() with the result if needed.
 */
export async function loadRunFromDB(
  db: DccDB,
  runId: string,
): Promise<RunSnapshot | null> {
  const run = await db.get('runs', runId);
  if (!run) return null;

  const [crawlers, floorRecords, items, lootBoxes] = await Promise.all([
    db.getAllFromIndex('crawlers',     'by-run', runId),
    db.getAllFromIndex('floorRecords', 'by-run', runId),
    db.getAllFromIndex('items',        'by-run', runId),
    db.getAllFromIndex('lootBoxes',    'by-run', runId),
  ]);

  if (!crawlers[0]) return null;

  return {
    run,
    crawler: crawlers[0],
    floorRecords,
    items,
    lootBoxes,
  };
}

// ── Cache snapshot ────────────────────────────────────────────────────────────

/**
 * Materialise a RunSnapshot from the current cache state (no IDB access).
 * Returns null if the run is not in the cache.
 */
export function snapshotFromCache(
  cache: GameCache,
  runId: string,
): RunSnapshot | null {
  const run = cache.runs.get(runId);
  if (!run) return null;

  const crawler = Array.from(cache.crawlers.values()).find(c => c.runId === runId);
  if (!crawler) return null;

  return {
    run,
    crawler,
    floorRecords: Array.from(cache.floorRecords.values()).filter(f => f.runId === runId),
    items:        Array.from(cache.items.values()).filter(i => i.runId === runId),
    lootBoxes:    Array.from(cache.lootBoxes.values()).filter(b => b.runId === runId),
  };
}

// ── Save & flush ──────────────────────────────────────────────────────────────

/**
 * Flush the cache to IDB and return the current snapshot from the cache.
 * Use at natural commit points (safe room, floor complete, run end).
 */
export async function saveAndFlush(
  cache: GameCache,
  db: DccDB,
  runId: string,
): Promise<RunSnapshot | null> {
  await cache.flush(db);
  return snapshotFromCache(cache, runId);
}
