/**
 * Combat resolution — pure simulation, no side effects.
 *
 * Resolves a single combat encounter between a crawler and one enemy.
 * All randomness goes through the injected RNG so results are reproducible.
 *
 * The caller is responsible for:
 *   - Resolving equipped weapon stats before calling
 *   - Resolving which skill effects are active this floor
 *   - Updating crawler HP / skill charges after the result is returned
 */
import type { Crawler } from '../../common/types/crawler.js';
import type { EnemyDefinition, CombatRound, StatusEffect } from '../../common/types/encounter.js';
import type { StrategyProfile } from '../../common/types/floor.js';
import type { Companion } from '../../common/types/companion.js';
import type { RNG } from './rng.js';
import { rollD20, rollDice, rollDie } from './rng.js';
import { statMod, calcDodgeChance, buildCombatStats, resolveConditionalModifiers } from './stats.js';
import { TIME_COSTS } from '../../common/constants.js';

// ── Types ─────────────────────────────────────────────────────────────────────

/** A weapon's damage expressed as dice + flat bonus. */
export interface DiceRoll {
  count: number;
  sides: number;
  bonus: number;
}

/** Unarmed fallback damage (d4 + STR mod). */
export const UNARMED_DAMAGE: DiceRoll = { count: 1, sides: 4, bonus: 0 };

/** An active skill effect passed into the combat resolver. */
export interface ActiveSkillEffect {
  skillId: string;
  type: 'stat_modifier' | 'proc_on_hit' | 'conditional_modifier' | 'floor_action';
  condition: string | null;
  conditionValue: number | null;
  stat: string | null;
  modifier: string | null;
  /** Remaining floor uses. null = passive (unlimited). */
  usesRemaining: number | null;
}

/** Everything the combat resolver needs. No DB lookups inside. */
export interface CombatInput {
  crawler: Readonly<Crawler>;
  enemy: Readonly<EnemyDefinition>;
  strategy: Readonly<StrategyProfile>;
  /** Pre-resolved weapon. Defaults to UNARMED_DAMAGE if not provided. */
  weapon: DiceRoll;
  /** Total armour value from equipped gear. */
  armourValue: number;
  /** Active skill effects for this floor (pre-filtered by floor sim). */
  activeSkills: readonly ActiveSkillEffect[];
  companion: Readonly<Companion> | null;
  floorNum: number;
  /** Injected RNG — pass a seeded RNG for tests. */
  rng: RNG;
}

/** Final result returned to the floor sim. */
export interface CombatResult {
  outcome: 'victory' | 'fled' | 'crawler_died';
  rounds: CombatRound[];
  damageDealt: number;
  damageTaken: number;
  crawlerHPAfter: number;
  xpGained: number;
  goldGained: number;
  /** Viewer count change from this encounter. */
  viewerDelta: number;
  /** Summarised encounter text for the event log. */
  narrativeText: string;
  /** Elapsed sim time in seconds. */
  timeSpentSeconds: number;
  /** Skill IDs that had their charge decremented (caller must update). */
  skillChargesUsed: string[];
  /** Status effects remaining on the crawler after combat. */
  activeStatusEffects: StatusEffect[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const CRIT_ROLL_THRESHOLD = 19;    // d20 roll of 19 or 20 = crit
const CRIT_DAMAGE_MULTIPLIER = 1.5;
const MAX_ROUNDS = 50;             // safety cap — a fight can't go forever
const BASE_FLEE_ROLL = 10;         // flee attempt d20 threshold

// Viewer delta (approximate) per combat outcome — fan-canon
const VIEWER_DELTA = {
  victory_weak:   50,
  victory_elite: 300,
  victory_boss: 2000,
  fled:           -20,
  near_death:     500,
  crawler_died:     0,
} as const;

// ── Helper: resolve companion attack ─────────────────────────────────────────

function resolveCompanionAttack(
  companion: Readonly<Companion>,
  rng: RNG
): { damage: number; text: string } {
  if (!companion || companion.isInjured) {
    return { damage: 0, text: '' };
  }
  // Combat companions deal power-based damage; support companions heal
  if (companion.type === 'combat') {
    const roll = rollDie(6, rng);
    const damage = Math.max(1, Math.floor(companion.stats.power / 3) + roll);
    const relBonus = companion.relationshipScore >= 70 ? ' (+bond bonus)' : '';
    return { damage, text: `${companion.name} attacks for ${damage} damage${relBonus}.` };
  }
  return { damage: 0, text: '' };
}

// ── Helper: resolve companion support ────────────────────────────────────────

function resolveCompanionSupport(
  companion: Readonly<Companion> | null,
  crawlerHPCurrent: number,
  crawlerHPMax: number,
  rng: RNG
): { healAmount: number; text: string } {
  if (!companion || companion.isInjured || companion.type !== 'support') {
    return { healAmount: 0, text: '' };
  }
  const roll = rollDie(4, rng);
  const heal = Math.floor(companion.stats.power / 4) + roll;
  const healed = Math.min(heal, crawlerHPMax - crawlerHPCurrent);
  if (healed <= 0) return { healAmount: 0, text: '' };
  return {
    healAmount: healed,
    text: `${companion.name} patches you up for ${healed} HP.`,
  };
}

// ── Helper: status effect tick ────────────────────────────────────────────────

function tickStatusEffects(
  effects: StatusEffect[],
  rng: RNG
): { effects: StatusEffect[]; damage: number; text: string } {
  let damage = 0;
  const text: string[] = [];
  const remaining: StatusEffect[] = [];

  for (const effect of effects) {
    switch (effect) {
      case 'poisoned':
        damage += rollDie(4, rng);
        text.push('The poison bites.');
        remaining.push('poisoned'); // poison persists until cured
        break;
      case 'burning':
        damage += rollDie(6, rng);
        text.push('You\'re on fire.');
        // burning fades after 1d3 rounds; simplified: 50% chance to persist
        if (rng() > 0.5) remaining.push('burning');
        break;
      case 'bleeding':
        damage += rollDie(3, rng);
        text.push('The wound bleeds.');
        if (rng() > 0.4) remaining.push('bleeding');
        break;
      case 'stunned':
        // handled in attack resolution; clear after one round
        break;
      default:
        remaining.push(effect);
    }
  }

  return { effects: remaining, damage, text: text.join(' ') };
}

// ── Helper: try to flee ───────────────────────────────────────────────────────

function attemptFlee(
  crawlerDex: number,
  enemySpeed: number,
  rng: RNG
): boolean {
  const crawlerRoll = rollD20(rng) + statMod(crawlerDex);
  const enemyRoll = enemySpeed + rollDie(10, rng);
  return crawlerRoll > enemyRoll;
}

// ── Helper: generate encounter narrative text ──────────────────────────────────

function makeSummaryText(
  crawlerName: string,
  enemyName: string,
  outcome: CombatResult['outcome'],
  rounds: CombatRound[],
  damageDealt: number,
  damageTaken: number
): string {
  const roundStr = rounds.length === 1 ? '1 round' : `${rounds.length} rounds`;
  switch (outcome) {
    case 'victory':
      return `${crawlerName} defeated the ${enemyName} in ${roundStr}. Dealt ${damageDealt} damage, took ${damageTaken}.`;
    case 'fled':
      return `${crawlerName} fled from the ${enemyName} after ${roundStr}. Took ${damageTaken} damage.`;
    case 'crawler_died':
      return `${crawlerName} was killed by the ${enemyName} after ${roundStr}.`;
  }
}

// ── Main: resolve combat ──────────────────────────────────────────────────────

export function resolveCombat(input: CombatInput): CombatResult {
  const { crawler, enemy, strategy, weapon, armourValue, activeSkills, companion, floorNum, rng } = input;

  // Passive skill effects always active — build context each round
  const passiveEffects = activeSkills.filter(s =>
    s.type === 'stat_modifier' || s.type === 'conditional_modifier'
  );

  // Track mutable state for the fight
  let crawlerHP = crawler.currentHP;
  const crawlerMaxHP = crawler.maxHP;
  let enemyHP = enemy.stats.hp;
  let statusEffects: StatusEffect[] = [];
  const rounds: CombatRound[] = [];
  let totalDamageDealt = 0;
  let totalDamageTaken = 0;
  const skillChargesUsed: string[] = [];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const hpPercent = (crawlerHP / crawlerMaxHP) * 100;

    // ── Flee check ─────────────────────────────────────────────────────────
    if (strategy.fleeAtHPPercent > 0 && hpPercent <= strategy.fleeAtHPPercent) {
      const escaped = attemptFlee(crawler.stats.DEX, enemy.stats.speed, rng);
      if (escaped) {
        rounds.push({
          roundNum: round,
          crawlerAction: 'Flee (success)',
          crawlerRoll: 0,
          crawlerDamageDealt: 0,
          crawlerDamageTaken: 0,
          enemyActions: [],
          statusEffectsApplied: [],
          statusEffectsCleared: [],
          skillsTriggered: [],
          companionAction: null,
          crawlerHPAfter: crawlerHP,
          narrativeText: `${crawler.name} breaks away and runs.`,
        });

        return {
          outcome: 'fled',
          rounds,
          damageDealt: totalDamageDealt,
          damageTaken: totalDamageTaken,
          crawlerHPAfter: crawlerHP,
          xpGained: 0,
          goldGained: 0,
          viewerDelta: VIEWER_DELTA.fled,
          narrativeText: makeSummaryText(crawler.name, enemy.name, 'fled', rounds, totalDamageDealt, totalDamageTaken),
          timeSpentSeconds: rounds.length * rollDie(TIME_COSTS.combat_round_max - TIME_COSTS.combat_round_min, rng) + TIME_COSTS.combat_round_min,
          skillChargesUsed,
          activeStatusEffects: statusEffects,
        };
      }
      // Failed flee: take the round anyway (fall through)
    }

    // ── Status effect tick ─────────────────────────────────────────────────
    const { effects: remainingEffects, damage: statusDamage, text: statusText } =
      tickStatusEffects(statusEffects, rng);
    statusEffects = remainingEffects;
    crawlerHP -= statusDamage;
    totalDamageTaken += statusDamage;

    if (crawlerHP <= 0) {
      return buildDeathResult(crawler, enemy, rounds, totalDamageDealt, totalDamageTaken, statusEffects, skillChargesUsed, rng);
    }

    // ── Resolve active skill modifiers for this round ──────────────────────
    const activeMods = resolveConditionalModifiers(passiveEffects, { hpPercent, floorNum });
    const combatStats = buildCombatStats(
      crawler.stats,
      crawler.level,
      false, // melee for now; weapon type awareness comes later
      armourValue,
      activeMods
    );

    const skillsTriggeredThisRound: string[] = [];

    // Track which skills had conditional effects fire
    for (const skill of passiveEffects) {
      if (skill.type === 'conditional_modifier' && skill.condition === 'hp_below_percent') {
        if (skill.conditionValue !== null && hpPercent < skill.conditionValue) {
          skillsTriggeredThisRound.push(skill.skillId);
        }
      }
    }

    // ── Crawler attacks ────────────────────────────────────────────────────
    const attackRoll = rollD20(rng);
    const isCrit = attackRoll >= CRIT_ROLL_THRESHOLD;
    const totalAttackRoll = attackRoll + statMod(combatStats.attackStat);

    // Enemy defence: flat defence value + d10 (variance)
    const enemyDefence = enemy.stats.defence + rollDie(10, rng);

    let crawlerDamageDealt = 0;
    let attackText: string;

    if (totalAttackRoll > enemyDefence || isCrit) {
      let rawDamage = rollDice(weapon.count, weapon.sides, rng) + weapon.bonus + statMod(combatStats.attackStat);
      rawDamage += combatStats.damageMod;

      // Apply % bonus
      if (combatStats.damagePctBonus !== 0) {
        rawDamage = Math.round(rawDamage * (1 + combatStats.damagePctBonus / 100));
      }

      if (isCrit) {
        rawDamage = Math.round(rawDamage * CRIT_DAMAGE_MULTIPLIER);
        attackText = `Critical hit! ${crawler.name} smashes the ${enemy.name} for ${rawDamage} damage.`;
      } else {
        attackText = `${crawler.name} hits the ${enemy.name} for ${rawDamage} damage.`;
      }

      crawlerDamageDealt = Math.max(1, rawDamage);
      enemyHP -= crawlerDamageDealt;
      totalDamageDealt += crawlerDamageDealt;
    } else {
      attackText = `${crawler.name} swings at the ${enemy.name} and misses.`;
    }

    // ── Companion attack / support ─────────────────────────────────────────
    let companionText: string | null = null;
    let companionDamage = 0;
    let companionHeal = 0;

    if (companion) {
      if (companion.type === 'combat') {
        const ca = resolveCompanionAttack(companion, rng);
        companionDamage = ca.damage;
        companionText = ca.text || null;
        enemyHP -= companionDamage;
        totalDamageDealt += companionDamage;
      } else if (companion.type === 'support') {
        const cs = resolveCompanionSupport(companion, crawlerHP, crawlerMaxHP, rng);
        companionHeal = cs.healAmount;
        companionText = cs.text || null;
        crawlerHP = Math.min(crawlerMaxHP, crawlerHP + companionHeal);
      }
    }

    // ── Check if enemy is dead ─────────────────────────────────────────────
    if (enemyHP <= 0) {
      rounds.push(buildRound(round, attackText, attackRoll, crawlerDamageDealt, 0, [], skillsTriggeredThisRound, companionText, crawlerHP));
      const isNearDeath = crawlerHP / crawlerMaxHP < 0.2;
      const viewerDelta = isNearDeath
        ? VIEWER_DELTA.near_death
        : enemy.isBoss
        ? VIEWER_DELTA.victory_boss
        : enemy.isElite
        ? VIEWER_DELTA.victory_elite
        : Math.round(enemy.viewerAppeal * VIEWER_DELTA.victory_weak);

      return {
        outcome: 'victory',
        rounds,
        damageDealt: totalDamageDealt,
        damageTaken: totalDamageTaken,
        crawlerHPAfter: crawlerHP,
        xpGained: enemy.xpValue,
        goldGained: rollInt(Math.floor(enemy.goldValue * 0.5), enemy.goldValue, rng),
        viewerDelta,
        narrativeText: makeSummaryText(crawler.name, enemy.name, 'victory', rounds, totalDamageDealt, totalDamageTaken),
        timeSpentSeconds: calcCombatTime(rounds.length, rng),
        skillChargesUsed,
        activeStatusEffects: statusEffects,
      };
    }

    // ── Enemy attacks ──────────────────────────────────────────────────────
    const isStunned = statusEffects.includes('stunned');
    let crawlerDamageTaken = 0;
    const enemyActions: string[] = [];

    if (!isStunned) {
      const enemyAttackRoll = enemy.stats.attack + rollD20(rng);
      const dodgeRoll = rng();
      const dodged = dodgeRoll < combatStats.dodgeChance;

      if (dodged) {
        enemyActions.push(`${enemy.name} lunges — you dodge.`);
      } else {
        const rawEnemyDamage = rollDice(1, 6, rng) + Math.floor(enemy.stats.attack / 4);
        const reducedDamage = Math.max(1, rawEnemyDamage - combatStats.armourValue);
        crawlerDamageTaken = reducedDamage;
        crawlerHP -= crawlerDamageTaken;
        totalDamageTaken += crawlerDamageTaken;
        enemyActions.push(`${enemy.name} hits you for ${crawlerDamageTaken} damage.`);
      }
      void enemyAttackRoll; // used in narrative, not mechanics yet
    } else {
      enemyActions.push(`${enemy.name} is stunned and can't attack.`);
      statusEffects = statusEffects.filter(e => e !== 'stunned');
    }

    // ── Apply enemy status effects (archetype-based) ───────────────────────
    const newStatusEffects: StatusEffect[] = applyEnemyStatusEffects(enemy, rng);
    for (const effect of newStatusEffects) {
      if (!statusEffects.includes(effect)) statusEffects.push(effect);
    }

    // ── Round summary ──────────────────────────────────────────────────────
    const roundNarrative = [
      attackText,
      statusText,
      companionText,
      ...enemyActions,
      newStatusEffects.length > 0 ? `You are now ${newStatusEffects.join(', ')}.` : null,
    ].filter(Boolean).join(' ');

    rounds.push(buildRound(
      round, attackText, attackRoll, crawlerDamageDealt, crawlerDamageTaken,
      newStatusEffects, skillsTriggeredThisRound, companionText, crawlerHP
    ));

    // ── Crawler death check ────────────────────────────────────────────────
    if (crawlerHP <= 0) {
      return buildDeathResult(crawler, enemy, rounds, totalDamageDealt, totalDamageTaken, statusEffects, skillChargesUsed, rng);
    }

    void roundNarrative; // used for logging; suppress unused warning
  }

  // Safety: if we hit MAX_ROUNDS without a conclusion, treat as a fled outcome
  return {
    outcome: 'fled',
    rounds,
    damageDealt: totalDamageDealt,
    damageTaken: totalDamageTaken,
    crawlerHPAfter: Math.max(1, crawlerHP),
    xpGained: 0,
    goldGained: 0,
    viewerDelta: VIEWER_DELTA.fled,
    narrativeText: `The fight with the ${enemy.name} dragged on until both sides gave up.`,
    timeSpentSeconds: calcCombatTime(MAX_ROUNDS, rng),
    skillChargesUsed,
    activeStatusEffects: statusEffects,
  };
}

// ── Private helpers ───────────────────────────────────────────────────────────

function buildRound(
  roundNum: number,
  crawlerAction: string,
  crawlerRoll: number,
  crawlerDamageDealt: number,
  crawlerDamageTaken: number,
  statusEffectsApplied: StatusEffect[],
  skillsTriggered: string[],
  companionAction: string | null,
  crawlerHPAfter: number
): CombatRound {
  return {
    roundNum,
    crawlerAction,
    crawlerRoll,
    crawlerDamageDealt,
    crawlerDamageTaken,
    enemyActions: [],       // caller can enrich; we keep the type satisfied
    statusEffectsApplied,
    statusEffectsCleared: [],
    skillsTriggered,
    companionAction,
    crawlerHPAfter,
    narrativeText: crawlerAction,
  };
}

function buildDeathResult(
  crawler: Readonly<Crawler>,
  enemy: Readonly<EnemyDefinition>,
  rounds: CombatRound[],
  totalDamageDealt: number,
  totalDamageTaken: number,
  statusEffects: StatusEffect[],
  skillChargesUsed: string[],
  rng: RNG
): CombatResult {
  return {
    outcome: 'crawler_died',
    rounds,
    damageDealt: totalDamageDealt,
    damageTaken: totalDamageTaken,
    crawlerHPAfter: 0,
    xpGained: 0,
    goldGained: 0,
    viewerDelta: VIEWER_DELTA.crawler_died,
    narrativeText: makeSummaryText(crawler.name, enemy.name, 'crawler_died', rounds, totalDamageDealt, totalDamageTaken),
    timeSpentSeconds: calcCombatTime(rounds.length, rng),
    skillChargesUsed,
    activeStatusEffects: statusEffects,
  };
}

function applyEnemyStatusEffects(enemy: Readonly<EnemyDefinition>, rng: RNG): StatusEffect[] {
  const applied: StatusEffect[] = [];
  // Archetypes that can apply status effects
  if (enemy.archetype === 'swarmer' && rng() < 0.15) applied.push('bleeding');
  if (enemy.damageType === 'magical_acid' && rng() < 0.2) applied.push('burning');
  if (enemy.damageType === 'physical_pierce' && rng() < 0.1) applied.push('bleeding');
  return applied;
}

function calcCombatTime(rounds: number, rng: RNG): number {
  const perRound = TIME_COSTS.combat_round_min +
    Math.floor(rng() * (TIME_COSTS.combat_round_max - TIME_COSTS.combat_round_min));
  return rounds * perRound;
}

function rollInt(min: number, max: number, rng: RNG): number {
  return Math.floor(min + rng() * (max - min + 1));
}
