// ─── Broadcast & Viewer types ─────────────────────────────────────────────────

export type ViewerTier =
  | 'unknown'        // < 1,000  — Floor 1 (not broadcast) or no traction
  | 'rising_star'    // 1,000–49,999
  | 'fan_favourite'  // 50,000–499,999
  | 'celebrity'      // 500,000–4,999,999
  | 'legendary';     // 5,000,000+

export type ViewerDeltaReason =
  | 'boss_kill'
  | 'crawler_kill'
  | 'pvp_kill'
  | 'stunt_success'
  | 'stunt_failure'      // failure is still entertaining
  | 'near_death_recovery'
  | 'companion_moment'
  | 'alliance_formed'
  | 'subscriber_milestone'
  | 'boredom_decay'
  | 'floor_entry'
  | 'floor_exit'
  | 'sponsor_event'
  | 'narrative_event'    // Scolopendra/Volcano floor moments
  | 'recap_bonus';       // bonus from Floor 1 recap when Floor 2 starts

/** One broadcast event — stored per notable moment in a run. */
export interface BroadcastTick {
  id: string;
  runId: string;
  floorNum: number;
  encounterId: string | null;
  viewerCountBefore: number;
  viewerCountAfter: number;
  viewerDelta: number;
  deltaPercent: number;
  deltaReason: ViewerDeltaReason;
  activeSponsorIds: string[];
  narrativeText: string;           // what the audience saw
  timestamp: number;
}
