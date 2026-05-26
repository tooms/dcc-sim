/**
 * Loot resolution — pure simulation, no side effects.
 *
 * Responsibilities:
 *   1. drawBoxTier()   — pick a box tier from weighted odds
 *   2. generateBox()   — create an unopened LootBox record
 *   3. openBox()       — resolve box contents into Item instances
 *
 * All content (item pool, enchantment pool) is passed in as parameters.
 * No file I/O or DB access here — the caller loads content and passes it.
 */
import type { RNG } from './rng.js';
import type {
  Item,
  ItemTier,
  ItemDefinition,
  Enchantment,
  EnchantmentDefinition,
  LootBox,
} from '../../common/types/item.js';
import { BOX_TIER_BASE_WEIGHTS } from '../../common/constants.js';

// ── Types ─────────────────────────────────────────────────────────────────────

/** Optional per-tier probability bonuses stacked on top of base weights. */
export interface BoxTierModifiers {
  common?: number;
  uncommon?: number;
  rare?: number;
  epic?: number;
  legendary?: number;
  platinum?: number;
}

/** Contextual info needed to stamp foundAt on generated items. */
export interface LootContext {
  floorNum: number;
  runId: string;
  /** ID of the encounter or event that produced the box. */
  sourceId: string;
}

/** The result of opening a box. */
export interface OpenBoxResult {
  /** Updated LootBox with openedAt timestamp and resultItemIds populated. */
  box: LootBox;
  /** Fully resolved Item instances. */
  items: Item[];
}

// ── Tier ordering ─────────────────────────────────────────────────────────────

const TIER_ORDER: ItemTier[] = [
  'common', 'uncommon', 'rare', 'epic', 'legendary', 'platinum',
];

/** Index of a tier in the order (higher = better). */
function tierRank(tier: ItemTier): number {
  return TIER_ORDER.indexOf(tier);
}

/** Step down to the next lower tier, or null if already at common. */
function tierBelow(tier: ItemTier): ItemTier | null {
  const rank = tierRank(tier);
  return rank > 0 ? TIER_ORDER[rank - 1] : null;
}

// ── Item count per box tier ───────────────────────────────────────────────────

/**
 * How many items a box of this tier produces.
 * [fan-canon] — based on the feel of DCC loot distribution.
 */
function rollItemCount(tier: ItemTier, rng: RNG): number {
  switch (tier) {
    case 'common':    return 1;
    case 'uncommon':  return rng() < 0.15 ? 2 : 1;
    case 'rare':      return rng() < 0.50 ? 2 : 1;
    case 'epic':      return rng() < 0.75 ? 2 : 1;
    case 'legendary': return 1 + (rng() < 0.50 ? 1 : 0) + (rng() < 0.20 ? 1 : 0); // 1–3
    case 'platinum':  return 1 + (rng() < 0.60 ? 1 : 0) + (rng() < 0.30 ? 1 : 0); // 1–3
  }
}

// ── Weighted random pick ──────────────────────────────────────────────────────

function weightedPick<T>(items: T[], weights: number[], rng: RNG): T | null {
  if (items.length === 0) return null;
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return null;
  let threshold = rng() * total;
  for (let i = 0; i < items.length; i++) {
    threshold -= weights[i];
    if (threshold <= 0) return items[i];
  }
  return items[items.length - 1]; // floating-point fallback
}

// ── Pool filtering ────────────────────────────────────────────────────────────

/**
 * Filter an item pool to items eligible for this tier and floor.
 * Falls back to one tier lower if nothing matches — keeps going until common.
 */
function eligibleItems(
  pool: readonly ItemDefinition[],
  tier: ItemTier,
  floorNum: number
): { items: ItemDefinition[]; resolvedTier: ItemTier } {
  let currentTier: ItemTier | null = tier;
  while (currentTier !== null) {
    const matches = pool.filter(
      def =>
        def.tiersAvailable.includes(currentTier!) &&
        def.floorRange[0] <= floorNum &&
        floorNum <= def.floorRange[1]
    );
    if (matches.length > 0) return { items: matches, resolvedTier: currentTier };
    currentTier = tierBelow(currentTier);
  }
  return { items: [], resolvedTier: 'common' };
}

/**
 * Filter enchantment pool for a given slot and minimum tier requirement.
 */
function eligibleEnchantments(
  pool: readonly EnchantmentDefinition[],
  slot: string,
  itemTier: ItemTier
): EnchantmentDefinition[] {
  return pool.filter(
    enc =>
      (enc.eligibleSlots.length === 0 || enc.eligibleSlots.includes(slot as import('../../common/types/item.js').ItemSlot)) &&
      tierRank(enc.minTier) <= tierRank(itemTier)
  );
}

// ── Core: draw box tier ───────────────────────────────────────────────────────

/**
 * Draw a box tier using weighted random selection.
 *
 * Base weights come from BOX_TIER_BASE_WEIGHTS. Optional modifiers
 * (e.g. from skills, sponsor bonuses, floor events) are added on top.
 */
export function drawBoxTier(modifiers: BoxTierModifiers = {}, rng: RNG): ItemTier {
  const tiers: ItemTier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'platinum'];
  const weights = tiers.map(t => {
    const base = BOX_TIER_BASE_WEIGHTS[t];
    const bonus = modifiers[t] ?? 0;
    return Math.max(0, base + bonus);
  });
  return weightedPick(tiers, weights, rng) ?? 'common';
}

// ── Core: generate an unopened box ───────────────────────────────────────────

/**
 * Create an unopened LootBox record.
 * Does not pick any items yet — call openBox() when the player opens it.
 */
export function generateBox(
  tier: ItemTier,
  context: LootContext
): LootBox {
  return {
    id: crypto.randomUUID(),
    runId: context.runId,
    tier,
    floorNum: context.floorNum,
    tableId: `floor-${context.floorNum}-${tier}`,
    openedAt: null,
    resultItemIds: [],
  };
}

// ── Core: open a box ─────────────────────────────────────────────────────────

/**
 * Resolve a LootBox into items.
 *
 * @param box               The box to open (must have openedAt === null)
 * @param itemPool          All available item definitions (pre-loaded from content/)
 * @param enchantmentPool   All available enchantment definitions
 * @param rng               Seeded RNG for deterministic results
 */
export function openBox(
  box: LootBox,
  itemPool: readonly ItemDefinition[],
  enchantmentPool: readonly EnchantmentDefinition[],
  rng: RNG
): OpenBoxResult {
  const itemCount = rollItemCount(box.tier, rng);
  const items: Item[] = [];
  const seenDefinitions = new Set<string>(); // avoid exact duplicates within one box

  for (let i = 0; i < itemCount; i++) {
    const { items: pool, resolvedTier } = eligibleItems(
      itemPool,
      box.tier,
      box.floorNum
    );

    // Prefer items we haven't already picked from this box
    const unpicked = pool.filter(def => !seenDefinitions.has(def.id));
    const candidatePool = unpicked.length > 0 ? unpicked : pool;

    const picked = weightedPick(
      candidatePool,
      candidatePool.map(() => 1), // equal weight for now
      rng
    );

    if (!picked) continue; // no eligible items — skip this slot

    seenDefinitions.add(picked.id);

    const enchantments = rollEnchantments(picked, resolvedTier, enchantmentPool, rng);

    const item: Item = {
      id: crypto.randomUUID(),
      runId: box.runId,
      definitionId: picked.id,
      tier: resolvedTier,
      slot: picked.slot,
      enchantments,
      quantity: picked.isConsumable ? rollInt(1, picked.maxStack, rng) : 1,
      equippedBy: null,
      foundAt: {
        floorNum: box.floorNum,
        encounterId: box.id,
        source: 'box',
      },
    };

    items.push(item);
  }

  const openedBox: LootBox = {
    ...box,
    openedAt: Date.now(),
    resultItemIds: items.map(i => i.id),
  };

  return { box: openedBox, items };
}

// ── Core: roll enchantments ───────────────────────────────────────────────────

/**
 * Roll enchantments for an item based on its definition's slot count for the given tier.
 */
export function rollEnchantments(
  definition: ItemDefinition,
  tier: ItemTier,
  enchantmentPool: readonly EnchantmentDefinition[],
  rng: RNG
): Enchantment[] {
  const slotCount = definition.enchantmentSlots[tier] ?? 0;
  if (slotCount === 0) return [];

  const eligible = eligibleEnchantments(enchantmentPool, definition.slot, tier);
  if (eligible.length === 0) return [];

  const picked: Enchantment[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < slotCount; i++) {
    const candidates = eligible.filter(e => !usedIds.has(e.id));
    if (candidates.length === 0) break;

    const chosen = weightedPick(
      candidates,
      candidates.map(e => e.weight),
      rng
    );
    if (!chosen) break;

    usedIds.add(chosen.id);
    picked.push({
      id: chosen.id,
      name: chosen.name,
      statModifiers: chosen.statModifiers,
      specialEffect: chosen.specialEffect,
      broadcastEffect: chosen.broadcastEffect,
    });
  }

  return picked;
}

// ── Convenience: generate and immediately open a box ─────────────────────────

/**
 * Shorthand for generating then immediately opening a box.
 * Use when you want items now without storing the unopened box.
 */
export function generateAndOpenBox(
  tier: ItemTier,
  context: LootContext,
  itemPool: readonly ItemDefinition[],
  enchantmentPool: readonly EnchantmentDefinition[],
  rng: RNG
): OpenBoxResult {
  const box = generateBox(tier, context);
  return openBox(box, itemPool, enchantmentPool, rng);
}

// ── Private helpers ───────────────────────────────────────────────────────────

function rollInt(min: number, max: number, rng: RNG): number {
  if (min >= max) return min;
  return min + Math.floor(rng() * (max - min + 1));
}
