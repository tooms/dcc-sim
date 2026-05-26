// ─── Crawler types ────────────────────────────────────────────────────────────

export interface CrawlerStats {
  STR: number;
  DEX: number;
  CON: number;
  INT: number;
  WIS: number;
  CHA: number;
}

/** All equipment slots on a crawler. null = empty. Values are item IDs. */
export interface EquipmentSlots {
  head: string | null;
  chest: string | null;
  legs: string | null;
  hands: string | null;
  feet: string | null;
  neck: string | null;
  ring1: string | null;
  ring2: string | null;
  weapon: string | null;
  offhand: string | null;
  companion: string | null; // companion's dedicated equipment slot
}

/**
 * A crawler in an active or completed run.
 *
 * Race and classId are null until the Floor 3 pause-point selection.
 * Stats are auto-assigned by the System on dungeon entry (Floor 1).
 */
export interface Crawler {
  id: string;
  name: string;                   // player-chosen name
  portrait: string;               // icon/avatar key
  crawlerNumber: number;          // assigned by System on entry (e.g. Crawler #4,892,011)
  crawlerName: string;            // System-assigned name (may differ from player name)
  race: string | null;            // null until Floor 3 race/class selection
  classId: string | null;         // null until Floor 3
  subclassId: string | null;      // prestige class, acquired mid-crawl
  companionId: string | null;
  gameGuideId: string | null;     // assigned at Tutorial Guild Hall (Floor 1–2)
  stats: CrawlerStats;
  level: number;
  xp: number;
  xpToNextLevel: number;
  currentHP: number;
  maxHP: number;
  /** Skill IDs — order matters (skills are tattooed on in acquisition order) */
  skillIds: string[];
  usedSkillSlots: number;
  maxSkillSlots: number;          // base 10; expandable via class/items
  equipment: EquipmentSlots;
  runId: string;
  dynastyRunCount: number;        // how many runs this crawler has been part of
  /** Banked stat points from Floors 1–2 levels, allocated at Floor 3 */
  bankedStatPoints: number;
}
