// ─── Companion types ──────────────────────────────────────────────────────────

export type CompanionType =
  | 'combat'         // active attacker, bonus damage
  | 'support'        // healer, buffer
  | 'scout'          // map awareness, stairwell detection
  | 'crowd_pleaser'  // CHA/broadcast focused (Princess Donut)
  | 'utility';       // trainer, merchant-type (Mordecai)

export interface CompanionStats {
  power: number;    // Combat/ability effectiveness
  speed: number;    // Action speed and reaction time
  smarts: number;   // INT-equivalent; active ability quality
}

/** A companion instance in an active run. */
export interface Companion {
  id: string;
  definitionId: string;
  name: string;
  type: CompanionType;
  stats: CompanionStats;
  level: number;
  xp: number;
  /** 0–100; affects active ability effectiveness and certain event outcomes */
  relationshipScore: number;
  equipmentItemId: string | null;  // item equipped in companion slot
  isInjured: boolean;
  runId: string;
}

/** Companion definition loaded from content/companions/*.json */
export interface CompanionDefinition {
  id: string;
  name: string;
  type: CompanionType;
  description: string;
  /** Always-active effect description */
  passiveEffect: string;
  /** Engine key for passive logic */
  passiveEngineKey: string;
  /** Active ability description */
  activeAbility: string;
  /** Engine key for active ability logic */
  activeEngineKey: string;
  /** Condition that triggers the active ability (or 'manual' for player-configured) */
  activeAbilityTrigger: string;
  baseStats: CompanionStats;
  floorAvailableFrom: number;
  /** Condition string for how this companion is acquired */
  acquisitionCondition: string;
  flavourText: string;
  /** true for Princess Donut, Mordecai — affects how they're presented in UI */
  isCanonical: boolean;
  /** Can this companion fight in combat? */
  combatCapable: boolean;
}
