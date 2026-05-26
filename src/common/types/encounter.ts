// ─── Encounter types ──────────────────────────────────────────────────────────

export type EncounterType =
  | 'combat_standard'
  | 'combat_elite'
  | 'combat_ambush'
  | 'boss'
  | 'trap'
  | 'puzzle'
  | 'npc'
  | 'random_event'
  | 'crawler_npc'       // another crawler (NPC crawlers on later floors)
  | 'merchant'
  | 'safe_room'
  | 'stairwell_unlock'; // quest/challenge to unlock a stairwell

export type EncounterOutcome =
  | 'victory'
  | 'fled'
  | 'event_complete'
  | 'event_choice_made'
  | 'skipped'
  | 'crawler_died'
  | 'puzzle_solved'
  | 'puzzle_failed'
  | 'trap_avoided'
  | 'trap_triggered';

export type DamageType =
  | 'physical_slash'
  | 'physical_blunt'
  | 'physical_pierce'
  | 'magical_fire'
  | 'magical_ice'
  | 'magical_acid'
  | 'magical_void'
  | 'true';           // bypasses all resistances

export type StatusEffect =
  | 'poisoned'
  | 'burning'
  | 'frozen'
  | 'blinded'
  | 'stunned'
  | 'weakened'
  | 'bleeding';

/** Snapshot of one combat round for the encounter log. */
export interface CombatRound {
  roundNum: number;
  crawlerAction: string;             // human-readable action description
  crawlerRoll: number;               // d20 roll value
  crawlerDamageDealt: number;
  crawlerDamageTaken: number;
  enemyActions: string[];
  statusEffectsApplied: StatusEffect[];
  statusEffectsCleared: StatusEffect[];
  skillsTriggered: string[];         // skill IDs
  companionAction: string | null;
  crawlerHPAfter: number;
  narrativeText: string;             // flavour line for the event log
}

/** Stored result of one encounter during a run. */
export interface EncounterRecord {
  id: string;
  floorId: string;
  runId: string;
  type: EncounterType;
  enemyDefinitionIds: string[];
  outcome: EncounterOutcome;
  rounds: CombatRound[];             // empty for non-combat encounters
  roundCount: number;
  damageDealt: number;
  damageTaken: number;
  xpGained: number;
  goldGained: number;
  lootBoxIds: string[];              // box IDs opened as a result
  itemIds: string[];                 // items directly awarded (not from boxes)
  eventKey: string | null;
  choicesMade: string[] | null;      // event choice IDs selected
  narrativeText: string;             // summary for the encounter log
  timeSpentSeconds: number;
  timestamp: number;
}

/** Enemy definition loaded from content/enemies/*.json */
export interface EnemyDefinition {
  id: string;
  name: string;
  archetype: EnemyArchetype;
  floorRange: [number, number];
  stats: {
    hp: number;
    attack: number;
    defence: number;
    speed: number;
  };
  damageType: DamageType;
  abilities: string[];
  lootTableId: string;
  xpValue: number;
  goldValue: number;
  viewerAppeal: number;             // viewer delta multiplier when killed
  flavourText: string;
  isElite: boolean;
  isBoss: boolean;
  statusImmunities: StatusEffect[];
}

export type EnemyArchetype =
  | 'brute'       // high HP, hits hard, low speed
  | 'swarmer'     // many weak units, flanking
  | 'caster'      // ranged magic, fragile
  | 'stalker'     // ambush-prone, high first strike
  | 'commander'   // buffs allies, retreats when minions die
  | 'construct';  // immune to status, no morale
