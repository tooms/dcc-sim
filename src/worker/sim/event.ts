/**
 * Floor event resolution — pure simulation, no side effects.
 *
 * Responsibilities:
 *   1. filterEligibleEvents() — which events can fire in this context
 *   2. pickEvent()            — weighted random selection from eligible pool
 *   3. resolveEvent()         — auto-select a choice and return the outcome
 *
 * isPausePoint events: the sim returns the first eligible choice and pauses
 * for the UI layer. The UI calls resolveEvent() again with the player's choice
 * id embedded in the EventDefinition (swap out choices to a single entry).
 */
import type { RNG } from './rng.js';
import type {
  EventDefinition,
  EventChoice,
  EventCondition,
  EventOutcome,
} from '../../common/types/event.js';
import type { StrategyProfile } from '../../common/types/floor.js';
import type { CrawlerStats } from '../../common/types/crawler.js';
import type { ViewerTier } from '../../common/types/broadcast.js';
import { rollInt } from './rng.js';
import { TIME_COSTS } from '../../common/constants.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface EventContext {
  floorNum: number;
  runId: string;
  stats: CrawlerStats;
  level: number;
  viewerCount: number;
  viewerTier: ViewerTier;
  /** HP ratio 0–1 (currentHP / maxHP). */
  hpRatio: number;
  hasCompanion: boolean;
  classId: string | null;
  skillIds: string[];
  storyState: Record<string, boolean>;
  /** Event IDs that have already fired this floor — blocks singleFire re-firing. */
  firedEventIds: Set<string>;
}

export interface EventResolution {
  eventId: string;
  choiceId: string;
  outcome: EventOutcome;
  narrativeText: string;
  timeSpentSeconds: number;
}

// ── Condition evaluation ──────────────────────────────────────────────────────

const VIEWER_TIER_ORDER: ViewerTier[] = [
  'unknown', 'rising_star', 'fan_favourite', 'celebrity', 'legendary',
];

function meetsCondition(cond: EventCondition, ctx: EventContext): boolean {
  switch (cond.type) {
    case 'has_skill':
      return ctx.skillIds.includes(String(cond.value));
    case 'has_companion':
      return ctx.hasCompanion;
    case 'viewer_tier':
      return (
        VIEWER_TIER_ORDER.indexOf(ctx.viewerTier) >=
        VIEWER_TIER_ORDER.indexOf(cond.value as ViewerTier)
      );
    case 'floor_min':
      return ctx.floorNum >= Number(cond.value);
    case 'class_is':
      return ctx.classId === String(cond.value);
    case 'stat_above': {
      // value format: "STR:20"
      const [stat, threshold] = String(cond.value).split(':');
      return (ctx.stats[stat as keyof CrawlerStats] ?? 0) > Number(threshold);
    }
    case 'story_state':
      return !!ctx.storyState[String(cond.value)];
    default:
      return true;
  }
}

function meetsAll(conditions: EventCondition[], ctx: EventContext): boolean {
  return conditions.every(c => meetsCondition(c, ctx));
}

// ── Pool filtering ────────────────────────────────────────────────────────────

/**
 * Return events from the pool eligible to fire in the current context.
 */
export function filterEligibleEvents(
  pool: readonly EventDefinition[],
  ctx: EventContext,
): EventDefinition[] {
  return pool.filter(ev => {
    if (ev.singleFire && ctx.firedEventIds.has(ev.id)) return false;
    return meetsAll(ev.conditions, ctx);
  });
}

// ── Weighted random pick ──────────────────────────────────────────────────────

/**
 * Pick one event from an eligible pool using each event's `weight`.
 * Returns null if the pool is empty.
 */
export function pickEvent(
  eligible: readonly EventDefinition[],
  rng: RNG,
): EventDefinition | null {
  if (eligible.length === 0) return null;
  const total = eligible.reduce((sum, ev) => sum + ev.weight, 0);
  if (total <= 0) return eligible[0];
  let threshold = rng() * total;
  for (const ev of eligible) {
    threshold -= ev.weight;
    if (threshold <= 0) return ev;
  }
  return eligible[eligible.length - 1]; // float fallback
}

// ── Auto-choice scoring ───────────────────────────────────────────────────────

/**
 * Score a choice against the current strategy profile.
 * Higher score = more likely to be auto-selected.
 */
function scoreChoice(choice: EventChoice, strategy: StrategyProfile): number {
  const type = choice.outcome.type;
  let score = 10;

  switch (type) {
    case 'combat':
      // Lower combat slider (Lethal) = prefers fighting
      score += (100 - strategy.combat) * 0.2;
      break;
    case 'loot_box':
    case 'gold':
    case 'dungeon_credits':
      // Lower resources slider (Wasteful) = ok to spend time on loot
      score += (100 - strategy.resources) * 0.15;
      // Blitz (low exploration) skips optional loot opportunities
      if (strategy.exploration < 30) score -= 5;
      break;
    case 'viewer_delta':
      if ((choice.outcome.viewerDelta ?? 0) > 0) {
        // Lower broadcast (Performer) = seeks viewer moments
        score += (100 - strategy.broadcast) * 0.15;
      }
      break;
    case 'nothing':
      // Higher broadcast (Ghost) = comfortable staying hidden
      score += strategy.broadcast * 0.1;
      break;
    case 'stat_change':
      score += 15; // always worth it
      break;
    case 'skill_offer':
    case 'companion_gain':
    case 'sponsor_offer':
      score += 20; // upgrades are highly preferred
      break;
  }

  return score;
}

// ── Core: resolve an event ────────────────────────────────────────────────────

/**
 * Resolve a floor event: filter eligible choices, auto-select via strategy, return outcome.
 *
 * For isPausePoint events the first eligible choice is returned — the UI layer
 * intercepts these before calling this for real resolution.
 */
export function resolveEvent(
  event: EventDefinition,
  ctx: EventContext,
  strategy: StrategyProfile,
  rng: RNG,
): EventResolution {
  const eligibleChoices = event.choices.filter(c => meetsAll(c.conditions, ctx));

  if (eligibleChoices.length === 0) {
    // No eligible choices — produce a null outcome
    const fallback: EventOutcome = {
      type: 'nothing',
      tier: null,
      amount: null,
      statChanges: null,
      viewerDelta: null,
      narrativeText: event.flavourText,
      storyStateKey: null,
    };
    return {
      eventId: event.id,
      choiceId: 'fallback',
      outcome: fallback,
      narrativeText: event.description,
      timeSpentSeconds: rollInt(900, 1800, rng),
    };
  }

  const chosen: EventChoice = event.isPausePoint
    ? eligibleChoices[0]
    : eligibleChoices.reduce(
        (best, c) => (scoreChoice(c, strategy) > scoreChoice(best, strategy) ? c : best),
        eligibleChoices[0],
      );

  return {
    eventId: event.id,
    choiceId: chosen.id,
    outcome: chosen.outcome,
    narrativeText: chosen.outcome.narrativeText || event.description,
    timeSpentSeconds: calcEventTime(chosen.outcome, rng),
  };
}

// ── Private: time cost per outcome type ──────────────────────────────────────

function calcEventTime(outcome: EventOutcome, rng: RNG): number {
  switch (outcome.type) {
    case 'combat':
      // Multi-round combat: 3–10× a single round
      return rollInt(TIME_COSTS.combat_round_min * 3, TIME_COSTS.combat_round_max * 10, rng);
    case 'loot_box':
      return rollInt(600, 1200, rng);   // 10–20 min to search/open
    case 'skill_offer':
    case 'companion_gain':
    case 'sponsor_offer':
      return rollInt(1200, 2400, rng);  // 20–40 min of conversation/negotiation
    default:
      return rollInt(900, 1800, rng);   // 15–30 min for everything else
  }
}
