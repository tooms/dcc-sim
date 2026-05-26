/**
 * IndexedDB schema and connection — one typed database for the whole app.
 *
 * Version history:
 *   v1 — initial schema (runs, crawlers, floorRecords, items, lootBoxes,
 *                         broadcastTicks, sponsorContracts)
 */
import { openDB, type IDBPDatabase, type DBSchema } from 'idb';
import type { Run, RunStatus } from '../../common/types/run.js';
import type { Crawler } from '../../common/types/crawler.js';
import type { FloorRecord } from '../../common/types/floor.js';
import type { Item, LootBox } from '../../common/types/item.js';
import type { BroadcastTick } from '../../common/types/broadcast.js';
import type { SponsorContract } from '../../common/types/sponsor.js';

// ── Schema ────────────────────────────────────────────────────────────────────

export interface DccSchema extends DBSchema {
  runs: {
    key: string;
    value: Run;
    indexes: { 'by-status': RunStatus };
  };
  crawlers: {
    key: string;
    value: Crawler;
    indexes: { 'by-run': string };
  };
  floorRecords: {
    key: string;
    value: FloorRecord;
    indexes: { 'by-run': string; 'by-run-floor': [string, number] };
  };
  items: {
    key: string;
    value: Item;
    indexes: { 'by-run': string };
  };
  lootBoxes: {
    key: string;
    value: LootBox;
    indexes: { 'by-run': string };
  };
  broadcastTicks: {
    key: string;
    value: BroadcastTick;
    indexes: { 'by-run': string };
  };
  sponsorContracts: {
    key: string;
    value: SponsorContract;
    indexes: { 'by-run': string };
  };
}

export type DccDB = IDBPDatabase<DccSchema>;
export type StoreName = keyof DccSchema;

// ── Connection ────────────────────────────────────────────────────────────────

export const DB_VERSION = 1;
export const DB_NAME = 'dcc-sim';

/**
 * Open (or create) the DCC sim database.
 * Pass a custom `name` in tests to get an isolated database instance.
 */
export async function openDccDB(name = DB_NAME): Promise<DccDB> {
  return openDB<DccSchema>(name, DB_VERSION, {
    upgrade(db) {
      // runs — indexed by status for "list active runs" queries
      const runs = db.createObjectStore('runs', { keyPath: 'id' });
      runs.createIndex('by-status', 'status');

      // crawlers — indexed by run for quick load
      const crawlers = db.createObjectStore('crawlers', { keyPath: 'id' });
      crawlers.createIndex('by-run', 'runId');

      // floorRecords — compound index for "load floor N of run X"
      const floors = db.createObjectStore('floorRecords', { keyPath: 'id' });
      floors.createIndex('by-run', 'runId');
      floors.createIndex('by-run-floor', ['runId', 'floorNum']);

      // items
      const items = db.createObjectStore('items', { keyPath: 'id' });
      items.createIndex('by-run', 'runId');

      // lootBoxes
      const boxes = db.createObjectStore('lootBoxes', { keyPath: 'id' });
      boxes.createIndex('by-run', 'runId');

      // broadcastTicks
      const ticks = db.createObjectStore('broadcastTicks', { keyPath: 'id' });
      ticks.createIndex('by-run', 'runId');

      // sponsorContracts
      const contracts = db.createObjectStore('sponsorContracts', { keyPath: 'id' });
      contracts.createIndex('by-run', 'runId');
    },
  });
}
