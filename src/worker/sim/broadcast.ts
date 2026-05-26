/**
 * Broadcast / viewer delta math — pure simulation, no side effects.
 *
 * Responsibilities:
 *   1. calcViewerDelta()     — compute the viewer change for a given moment
 *   2. applyViewerDelta()    — apply delta, clamped at 0
 *   3. createBroadcastTick() — stamp a BroadcastTick record
 */
import type { BroadcastTick, ViewerDeltaReason } from '../../common/types/broadcast.js';
import type { ViewerTier } from '../../common/types/broadcast.js';
import { getViewerTier } from '../../common/constants.js';

// ── Base viewer deltas ────────────────────────────────────────────────────────
// [fan-canon] absolute viewer change for an average-quality moment

const BASE_DELTAS: Record<ViewerDeltaReason, number> = {
  boss_kill:             2_000,
  crawler_kill:             50,
  pvp_kill:               500,
  stunt_success:          300,
  stunt_failure:          150,  // failure is entertaining too
  near_death_recovery:    500,
  companion_moment:       200,
  alliance_formed:        150,
  subscriber_milestone: 1_000,
  boredom_decay:           -50,
  floor_entry:            200,
  floor_exit:             100,
  sponsor_event:          100,
  narrative_event:        500,
  recap_bonus:          5_000,  // Floor 2 recap of Floor 1 action
};

// ── Tier multipliers ──────────────────────────────────────────────────────────
// Larger audiences amplify reactions (sharing, clips, algorithm boosts)

const TIER_MULTIPLIER: Record<ViewerTier, number> = {
  unknown:       1.0,
  rising_star:   1.2,
  fan_favourite: 1.5,
  celebrity:     2.0,
  legendary:     3.0,
};

// ── Core functions ────────────────────────────────────────────────────────────

/**
 * Calculate the viewer delta for a notable moment.
 *
 * @param reason            Why viewers are changing
 * @param currentViewers    Current audience size (affects tier multiplier)
 * @param isPublicBroadcast false on Floor 1 — no live audience yet
 */
export function calcViewerDelta(
  reason: ViewerDeltaReason,
  currentViewers: number,
  isPublicBroadcast: boolean,
): number {
  if (!isPublicBroadcast) return 0;
  const base = BASE_DELTAS[reason];
  const multiplier = TIER_MULTIPLIER[getViewerTier(currentViewers)];
  return Math.round(base * multiplier);
}

/**
 * Apply a viewer delta, clamping at 0 (no negative viewer counts).
 */
export function applyViewerDelta(currentViewers: number, delta: number): number {
  return Math.max(0, currentViewers + delta);
}

/**
 * Create a BroadcastTick record for a notable moment.
 */
export function createBroadcastTick(
  runId: string,
  floorNum: number,
  encounterId: string | null,
  viewersBefore: number,
  delta: number,
  reason: ViewerDeltaReason,
  activeSponsorIds: string[],
  narrativeText: string,
): BroadcastTick {
  const viewersAfter = applyViewerDelta(viewersBefore, delta);
  const deltaPercent = viewersBefore > 0
    ? Math.round((delta / viewersBefore) * 10_000) / 100  // 2 d.p.
    : 0;

  return {
    id: crypto.randomUUID(),
    runId,
    floorNum,
    encounterId,
    viewerCountBefore: viewersBefore,
    viewerCountAfter: viewersAfter,
    viewerDelta: delta,
    deltaPercent,
    deltaReason: reason,
    activeSponsorIds,
    narrativeText,
    timestamp: Date.now(),
  };
}
