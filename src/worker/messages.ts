/**
 * Typed message contracts between the SharedWorker and the UI.
 *
 * Pattern:
 *   UI sends ToWorkerMessage via port.postMessage(msg)
 *   Worker sends ToUIMessage via port.postMessage(msg) to all connected ports
 *
 * All messages are plain objects — no classes — so they survive the structured-
 * clone algorithm that MessageChannel uses.
 */
import type { RunSnapshot, RunSettings, RunStatus } from '../common/types/run.js';
import type { StrategyProfile } from '../common/types/floor.js';
import type { TickResult } from './engine.js';

// ── UI → Worker ───────────────────────────────────────────────────────────────

export type ToWorkerMessage =
  /** Create a brand-new run and start simulating. */
  | { type: 'START_RUN'; crawlerName: string; settings: RunSettings; seed: number }
  /** Re-load an existing run from IndexedDB. */
  | { type: 'LOAD_RUN'; runId: string }
  /** Request the current snapshot without advancing the sim. */
  | { type: 'GET_SNAPSHOT' }
  /** Advance the sim by exactly one tick (useful in encounter_by_encounter mode). */
  | { type: 'TICK' }
  /** Pause auto-simulation (full_auto mode only). */
  | { type: 'PAUSE' }
  /** Resume after a pause. */
  | { type: 'RESUME' }
  /** Replace the active strategy profile mid-floor. */
  | { type: 'UPDATE_STRATEGY'; strategy: StrategyProfile };

// ── Worker → UI ───────────────────────────────────────────────────────────────

export type ToUIMessage =
  /** Worker is initialised and ready for commands. */
  | { type: 'READY' }
  /** Full state snapshot (response to START_RUN, LOAD_RUN, GET_SNAPSHOT). */
  | { type: 'SNAPSHOT'; snapshot: RunSnapshot }
  /** Result of one simulation tick. */
  | { type: 'TICK_RESULT'; result: TickResult }
  /** A level-up occurred — banked stat points are ready to allocate. */
  | { type: 'LEVEL_UP'; newLevel: number; statPointsGained: number; snapshot: RunSnapshot }
  /** Run ended (dead / won / exited). */
  | { type: 'RUN_ENDED'; status: RunStatus; cause: string | null; snapshot: RunSnapshot }
  /** Unrecoverable error from the worker. */
  | { type: 'ERROR'; message: string };
