// ─── Sponsor types ────────────────────────────────────────────────────────────

import type { ViewerTier } from './broadcast.js';
import type { ItemTier } from './item.js';

export type SponsorContractStatus = 'active' | 'completed' | 'broken' | 'expired';

/**
 * Sponsor bidding phase by floor number.
 * Phase gates which sponsors are available to bid.
 */
export type SponsorBiddingPhase =
  | 'none'        // Floor 1–2: no sponsors
  | 'early_bids'  // Floor 3: early/tentative bids only
  | 'active'      // Floor 4: full patron bidding active
  | 'round_two'   // Floor 5: second bidding round
  | 'final'       // Floor 6+: all slots finalised
  | 'closed';     // Post-Floor 6: no new sponsors

export interface SponsorRequirement {
  type:
    | 'kill_count'
    | 'survive_near_death'
    | 'viewer_milestone'
    | 'equip_item'
    | 'use_consumable'
    | 'no_flee'
    | 'mention_sponsor';   // triggers on specific event choices
  /** Required per floor (null = cumulative total only) */
  perFloor: number | null;
  /** Required total over contract duration */
  total: number | null;
  enemyType: string | null;
  itemId: string | null;
  viewerTarget: number | null;
}

export interface SponsorReward {
  type: 'item_box' | 'gold' | 'dungeon_credits' | 'stat_bonus' | 'skill';
  tier: ItemTier | null;
  amount: number | null;
  statBonus: Record<string, number> | null;
  skillId: string | null;
  /** true = paid each floor; false = paid at contract completion */
  perFloor: boolean;
}

/** An active or historical sponsor contract on a run. */
export interface SponsorContract {
  id: string;
  runId: string;
  sponsorDefinitionId: string;
  templateId: string;
  startFloor: number;
  endFloor: number;
  status: SponsorContractStatus;
  totalPaid: number;
  /** Running tally of requirement progress */
  progressTracking: Record<string, number>;
}

/** Sponsor definition loaded from content/sponsors/sponsors.json */
export interface SponsorDefinition {
  id: string;
  name: string;
  description: string;
  logoText: string;
  viewerTierRequired: ViewerTier;
  category: 'weapons' | 'healing' | 'broadcast' | 'fashion' | 'food' | 'political';
  contractTemplates: SponsorContractTemplate[];
}

export interface SponsorContractTemplate {
  id: string;
  durationFloors: number;
  requirement: SponsorRequirement;
  reward: SponsorReward;
  penaltyOnBreak: string;
  flavourText: string;
}
