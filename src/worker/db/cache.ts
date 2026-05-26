/**
 * In-memory write buffer — the active game state lives here between DB flushes.
 *
 * Pattern (same as ZenGM):
 *   - All reads and writes go through the cache during an active sim run.
 *   - `flush(db)` writes every cached record to IndexedDB at natural commit
 *     points (safe room visits, floor completions, run pause/end).
 *   - `clear()` resets the cache between runs.
 *
 * Each store is a plain Map<id, record> — no ORM, no proxies.
 */
import type { Run } from '../../common/types/run.js';
import type { Crawler } from '../../common/types/crawler.js';
import type { FloorRecord } from '../../common/types/floor.js';
import type { Item, LootBox } from '../../common/types/item.js';
import type { BroadcastTick } from '../../common/types/broadcast.js';
import type { SponsorContract } from '../../common/types/sponsor.js';
import type { DccDB, DccSchema, StoreName } from './db.js';

// ── Cache class ───────────────────────────────────────────────────────────────

export class GameCache {
  readonly runs              = new Map<string, Run>();
  readonly crawlers          = new Map<string, Crawler>();
  readonly floorRecords      = new Map<string, FloorRecord>();
  readonly items             = new Map<string, Item>();
  readonly lootBoxes         = new Map<string, LootBox>();
  readonly broadcastTicks    = new Map<string, BroadcastTick>();
  readonly sponsorContracts  = new Map<string, SponsorContract>();

  // ── Convenience helpers ───────────────────────────────────────────────────

  /** Total records currently held across all stores. */
  get totalSize(): number {
    return (
      this.runs.size +
      this.crawlers.size +
      this.floorRecords.size +
      this.items.size +
      this.lootBoxes.size +
      this.broadcastTicks.size +
      this.sponsorContracts.size
    );
  }

  /** Wipe all stores. Call before loading a new run. */
  clear(): void {
    this.runs.clear();
    this.crawlers.clear();
    this.floorRecords.clear();
    this.items.clear();
    this.lootBoxes.clear();
    this.broadcastTicks.clear();
    this.sponsorContracts.clear();
  }

  // ── Persistence ───────────────────────────────────────────────────────────

  /**
   * Write all cached records to IndexedDB.
   *
   * Each store is flushed in a separate transaction (avoids one huge tx that
   * blocks the IDB thread). All stores are flushed in parallel.
   *
   * Does NOT clear the cache after flushing — the cache remains the source of
   * truth for the current run until `clear()` is called.
   */
  async flush(db: DccDB): Promise<void> {
    await Promise.all([
      flushStore(db, 'runs',             this.runs),
      flushStore(db, 'crawlers',         this.crawlers),
      flushStore(db, 'floorRecords',     this.floorRecords),
      flushStore(db, 'items',            this.items),
      flushStore(db, 'lootBoxes',        this.lootBoxes),
      flushStore(db, 'broadcastTicks',   this.broadcastTicks),
      flushStore(db, 'sponsorContracts', this.sponsorContracts),
    ]);
  }
}

// ── Private: per-store flush ──────────────────────────────────────────────────

async function flushStore<S extends StoreName>(
  db: DccDB,
  store: S,
  map: Map<string, DccSchema[S]['value']>,
): Promise<void> {
  if (map.size === 0) return;
  const tx = db.transaction(store as never, 'readwrite');
  for (const record of map.values()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx.store.put(record as any);
  }
  await tx.done;
}
