// ─── Event types ──────────────────────────────────────────────────────────────

export type EventTrigger =
  | 'any'                  // can fire at any point in the floor
  | 'floor_entry'          // fires near the start of the floor
  | 'boss_nearby'          // fires when approaching boss room
  | 'low_hp'               // fires when crawler HP < 30%
  | 'high_viewers'         // fires when viewer count is high
  | 'companion_present'    // fires only if crawler has a companion
  | 'stairwell_nearby'     // fires when stairwell is close
  | 'narrative_trigger'    // fires as part of a Scolopendra storyline sequence
  | string;                // floor/mechanic-specific triggers

export interface EventCondition {
  type: 'has_skill' | 'has_companion' | 'viewer_tier' | 'floor_min' | 'class_is' | 'stat_above' | 'story_state';
  value: string | number;
}

export interface EventOutcome {
  type:
    | 'loot_box'
    | 'nothing'
    | 'combat'
    | 'stat_change'
    | 'skill_offer'
    | 'story_advance'
    | 'gold'
    | 'dungeon_credits'
    | 'viewer_delta'
    | 'companion_gain'
    | 'sponsor_offer'
    | 'stairwell_unlock';
  tier: string | null;
  amount: number | null;
  statChanges: Record<string, number> | null;
  viewerDelta: number | null;
  narrativeText: string;
  /** Sets this key in storyState when this outcome is reached */
  storyStateKey: string | null;
}

export interface EventChoice {
  id: string;
  label: string;
  /** All conditions must be met for this choice to appear */
  conditions: EventCondition[];
  outcome: EventOutcome;
}

/** Event definition loaded from content/events/*.json */
export interface EventDefinition {
  id: string;
  poolId: string;
  name: string;
  trigger: EventTrigger;
  /** Relative probability weight within pool (higher = more frequent) */
  weight: number;
  /** All conditions must be met for event to be eligible */
  conditions: EventCondition[];
  description: string;
  choices: EventChoice[];
  /** true = pauses sim for player to choose; false = auto-resolves per strategy */
  isPausePoint: boolean;
  isNarrative: boolean;
  narrativeAct: number | null;
  flavourText: string;
  /** Once this event fires, should it be removed from the pool? */
  singleFire: boolean;
}
