/**
 * Stat helper functions.
 *
 * All functions are pure — no side effects, no imports of game state.
 * These formulas are fan-canon; the books don't publish exact math.
 */
import type { CrawlerStats } from '../../common/types/crawler.js';
import { STAT_SOFT_CAP, STAT_HARD_CAP, DERIVED } from '../../common/constants.js';

/**
 * Convert a raw stat value into its combat modifier.
 *
 * Formula: floor(stat / 5)
 * Stat 10 → +2  |  Stat 20 → +4  |  Stat 30 → +6  |  Stat 50 → +10
 */
export function statMod(stat: number): number {
  return Math.floor(stat / 5);
}

/** HP at a given CON and level. */
export function calcMaxHP(con: number, level: number): number {
  return DERIVED.maxHP(con, level);
}

/** Dodge chance as a fraction (0–0.6). */
export function calcDodgeChance(dex: number): number {
  return DERIVED.dodgeChance(dex);
}

/** Crit chance as a fraction. */
export function calcCritChance(dex: number, classBonus = 0): number {
  return DERIVED.critChance(dex, classBonus);
}

/** Viewer appeal score. */
export function calcViewerAppeal(cha: number, broadcastBonus = 0): number {
  return DERIVED.viewerAppeal(cha, broadcastBonus);
}

/** Clamp a stat to the hard cap. */
export function clampStat(value: number): number {
  return Math.min(Math.max(0, value), STAT_HARD_CAP);
}

/** True if stat is in the soft-cap diminishing-returns zone. */
export function isAboveSoftCap(stat: number): boolean {
  return stat > STAT_SOFT_CAP;
}

/**
 * Apply a modifier string to a base value.
 *
 * Supported formats:
 *   "+15%"  → base × 1.15
 *   "-10%"  → base × 0.90
 *   "+5"    → base + 5
 *   "-3"    → base - 3
 *   "×2"    → base × 2
 */
export function applyModifier(base: number, modifier: string): number {
  const trimmed = modifier.trim();
  if (trimmed.endsWith('%')) {
    const pct = parseFloat(trimmed) / 100;
    return Math.round(base * (1 + pct));
  }
  if (trimmed.startsWith('×')) {
    const mult = parseFloat(trimmed.slice(1));
    return Math.round(base * mult);
  }
  return base + parseFloat(trimmed);
}

/**
 * Resolve active conditional stat modifiers that apply right now.
 *
 * @param modifiers  List of { condition, conditionValue, stat, modifier } objects
 * @param context    Current values to check conditions against
 * @returns          Map of stat name → net modifier to apply (flat sum)
 */
export function resolveConditionalModifiers(
  modifiers: ReadonlyArray<{
    condition: string | null;
    conditionValue: number | null;
    stat: string | null;
    modifier: string | null;
  }>,
  context: {
    hpPercent: number;
    floorNum: number;
    enemyArchetype?: string;
  }
): Map<string, number> {
  const result = new Map<string, number>();

  for (const mod of modifiers) {
    if (!mod.stat || !mod.modifier) continue;

    // Check if the condition is satisfied
    let conditionMet = true;
    if (mod.condition && mod.conditionValue !== null) {
      switch (mod.condition) {
        case 'hp_below_percent':
          conditionMet = context.hpPercent < mod.conditionValue;
          break;
        case 'hp_above_percent':
          conditionMet = context.hpPercent > mod.conditionValue;
          break;
        case 'floor_min':
          conditionMet = context.floorNum >= mod.conditionValue;
          break;
        case 'vs_archetype':
          // conditionValue would need to be a string here; skip for now
          conditionMet = false;
          break;
        default:
          conditionMet = false;
      }
    }

    if (!conditionMet) continue;

    const base = 0; // we return deltas, not absolutes
    const delta = applyModifier(base, mod.modifier);
    result.set(mod.stat, (result.get(mod.stat) ?? 0) + delta);
  }

  return result;
}

/** Summary of a crawler's effective combat stats for one encounter. */
export interface CombatStats {
  attackStat: number;         // STR for melee, DEX for ranged
  damageMod: number;          // flat damage modifier from skills/equipment
  damagePctBonus: number;     // % damage bonus (e.g. 15 = +15%)
  armourValue: number;        // total armour from equipped gear
  dodgeChance: number;        // 0–0.6
  critChance: number;         // 0–1
  maxHP: number;
}

/** Build effective combat stats from a crawler, equipment bonuses, and active skill effects. */
export function buildCombatStats(
  crawlerStats: CrawlerStats,
  level: number,
  isRanged: boolean,
  armourValue: number,
  activeSkillMods: Map<string, number>
): CombatStats {
  const attackStat = isRanged ? crawlerStats.DEX : crawlerStats.STR;

  return {
    attackStat,
    damageMod: activeSkillMods.get('damage') ?? 0,
    damagePctBonus: activeSkillMods.get('damage%') ?? 0,
    armourValue,
    dodgeChance: calcDodgeChance(crawlerStats.DEX),
    critChance: calcCritChance(crawlerStats.DEX),
    maxHP: calcMaxHP(crawlerStats.CON, level),
  };
}
