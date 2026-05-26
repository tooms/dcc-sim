// ─── Run types ────────────────────────────────────────────────────────────────
import type { Crawler } from './crawler.js';
import type { FloorRecord } from './floor.js';
import type { Item, LootBox } from './item.js';

export type RunStatus = 'active' | 'dead' | 'won' | 'exited'; // exited = Exit Deal

export type SimSpeed =
  | 'full_auto'           // runs continuously; pause points still interrupt
  | 'floor_by_floor'      // pauses after each floor for review
  | 'encounter_by_encounter' // player approves each encounter
  | 'boss_only';          // auto-sim everything except boss encounters

export interface RunSettings {
  simSpeed: SimSpeed;
  allowLegacyItems: boolean;  // cross-run memorial items from dead crawlers
  showCanonicalCrawlerCounts: boolean; // display book-accurate starting counts per floor
}

export interface Run {
  id: string;
  crawlerId: string;
  startedAt: number;           // unix ms
  endedAt: number | null;
  currentFloor: number;
  floorReached: number;        // highest floor entered (even if not cleared)
  status: RunStatus;
  causeOfDeath: string | null;
  peakViewerCount: number;
  currentViewerCount: number;
  totalGoldEarned: number;
  totalDungeonCredits: number;
  isDesperadoMember: boolean;
  activeSponsorContractIds: string[];
  settings: RunSettings;
}

/** Full in-memory state snapshot for one run — passed between worker and UI. */
export interface RunSnapshot {
  run: Run;
  crawler: Crawler;
  floorRecords: FloorRecord[];
  items: Item[];
  lootBoxes: LootBox[];
}
