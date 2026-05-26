// ─── Skill types ──────────────────────────────────────────────────────────────

export type SkillCategory =
  | 'combat_active'
  | 'combat_passive'
  | 'exploration'
  | 'broadcast'
  | 'survival'
  | 'companion'
  | 'crafting'
  | 'dungeon_awareness';

export type SkillRarity = 'common' | 'uncommon' | 'rare' | 'epic';

export type SkillAcquisitionSource =
  | 'level_up'
  | 'quest'
  | 'trainer'     // Mordecai re-roll
  | 'scroll'
  | 'sponsor';

export interface SkillEffect {
  type:
    | 'stat_modifier'
    | 'proc_on_hit'
    | 'conditional_modifier'
    | 'floor_action'         // usable once (or N times) per floor
    | 'companion_buff'
    | 'broadcast_modifier'
    | 'exploration_modifier';
  /** Engine key for the condition, e.g. 'hp_below_percent', 'on_critical_hit' */
  condition: string | null;
  conditionValue: number | null;
  /** Which stat or derived value is modified */
  stat: string | null;
  /** Modifier string: "+15%", "+5", "-10%", "×2" */
  modifier: string | null;
  /** null = passive/unlimited; number = charges per floor */
  usesPerFloor: number | null;
}

/** Skill definition loaded from content/skills/skills.json */
export interface SkillDefinition {
  id: string;
  name: string;
  category: SkillCategory;
  slotCost: number;             // usually 1; some major skills cost 2
  description: string;
  flavourText: string;
  effect: SkillEffect;
  classAffinity: string[];      // class IDs with higher chance to see this skill offered
  floorMinAvailable: number;    // won't appear in level-up pool before this floor
  rarity: SkillRarity;
  prerequisites: string[];      // skill IDs that must be owned first
  incompatibleWith: string[];   // skill IDs that can't coexist
}

/** Instance of a skill as tracked per crawler in a run. */
export interface CrawlerSkill {
  skillId: string;
  acquiredAtFloor: number;
  acquiredVia: SkillAcquisitionSource;
  usesRemainingThisFloor: number | null; // null = passive
}
