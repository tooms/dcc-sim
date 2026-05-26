/**
 * Loot resolution tests.
 *
 * All tests use seeded RNGs for deterministic results.
 * Mock item/enchantment pools are defined inline — no content files needed.
 */
import { describe, it, expect } from 'vitest';
import {
  drawBoxTier,
  generateBox,
  openBox,
  rollEnchantments,
  generateAndOpenBox,
  type LootContext,
  type BoxTierModifiers,
} from './loot.js';
import { makeSeedRng } from './rng.js';
import type { ItemDefinition, EnchantmentDefinition, LootBox } from '../../common/types/item.js';

// ── Mock content pools ────────────────────────────────────────────────────────

/** Small item pool covering Floor 1, tiers common and uncommon. */
const FLOOR1_ITEMS: ItemDefinition[] = [
  {
    id: 'rusty_knife',
    name: 'Rusty Knife',
    slot: 'weapon',
    tiersAvailable: ['common'],
    floorRange: [1, 3],
    baseStats: { attack: 3 },
    damageType: 'physical_slash',
    enchantmentSlots: {},                // no enchantment slots at common
    description: 'A rusty knife.',
    flavourText: 'It has seen better days.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: false,
    maxStack: 1,
    craftable: false,
  },
  {
    id: 'torn_shirt',
    name: 'Torn Shirt',
    slot: 'chest',
    tiersAvailable: ['common'],
    floorRange: [1, 2],
    baseStats: { armour: 1 },
    damageType: null,
    enchantmentSlots: {},
    description: 'A shirt.',
    flavourText: 'Barely covers your torso.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: false,
    maxStack: 1,
    craftable: false,
  },
  {
    id: 'scavenged_boots',
    name: 'Scavenged Boots',
    slot: 'feet',
    tiersAvailable: ['common', 'uncommon'],
    floorRange: [1, 4],
    baseStats: { armour: 1, DEX: 1 },
    damageType: null,
    enchantmentSlots: { uncommon: 1 },
    description: 'Boots that mostly stay on.',
    flavourText: 'The left one squeaks.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: false,
    maxStack: 1,
    craftable: false,
  },
  {
    id: 'health_potion',
    name: 'Health Potion',
    slot: 'consumable',
    tiersAvailable: ['common', 'uncommon', 'rare'],
    floorRange: [1, 18],
    baseStats: { heal: 30 },
    damageType: null,
    enchantmentSlots: {},
    description: 'Heals 30 HP.',
    flavourText: 'Tastes of copper and hope.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: true,
    maxStack: 10,
    craftable: true,
  },
  {
    id: 'worn_gloves',
    name: 'Worn Gloves',
    slot: 'hands',
    tiersAvailable: ['common'],
    floorRange: [1, 2],
    baseStats: { armour: 1 },
    damageType: null,
    enchantmentSlots: {},
    description: 'Gloves.',
    flavourText: 'Still better than nothing.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: false,
    maxStack: 1,
    craftable: false,
  },
  {
    id: 'decent_sword',
    name: 'Decent Sword',
    slot: 'weapon',
    tiersAvailable: ['uncommon', 'rare'],
    floorRange: [1, 6],
    baseStats: { attack: 8 },
    damageType: 'physical_slash',
    enchantmentSlots: { uncommon: 1, rare: 2 },
    description: 'A reasonably sharp sword.',
    flavourText: 'Functional.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: false,
    maxStack: 1,
    craftable: false,
  },
  {
    id: 'reinforced_chest',
    name: 'Reinforced Chest Plate',
    slot: 'chest',
    tiersAvailable: ['rare', 'epic'],
    floorRange: [2, 8],
    baseStats: { armour: 15, CON: 2 },
    damageType: null,
    enchantmentSlots: { rare: 2, epic: 3 },
    description: 'Solid armour.',
    flavourText: 'Not pretty but effective.',
    classAffinity: [],
    broadcastEffect: null,
    isConsumable: false,
    maxStack: 1,
    craftable: false,
  },
];

/** Items only available on later floors — should never appear in Floor 1 boxes. */
const HIGH_FLOOR_ITEM: ItemDefinition = {
  id: 'ancient_relic',
  name: 'Ancient Relic',
  slot: 'neck',
  tiersAvailable: ['legendary', 'platinum'],
  floorRange: [10, 18],
  baseStats: { allStats: 5 },
  damageType: null,
  enchantmentSlots: { legendary: 3, platinum: 4 },
  description: 'Powerful relic.',
  flavourText: 'From before the collapse.',
  classAffinity: [],
  broadcastEffect: null,
  isConsumable: false,
  maxStack: 1,
  craftable: false,
};

const ALL_ITEMS: ItemDefinition[] = [...FLOOR1_ITEMS, HIGH_FLOOR_ITEM];

/** Small enchantment pool. */
const ENCHANTMENTS: EnchantmentDefinition[] = [
  {
    id: 'minor_str',
    name: 'Minor Strength',
    eligibleSlots: ['weapon', 'hands', 'chest'],
    statModifiers: { STR: 2 },
    specialEffect: null,
    broadcastEffect: null,
    minTier: 'uncommon',
    weight: 10,
  },
  {
    id: 'minor_dex',
    name: 'Minor Dexterity',
    eligibleSlots: ['feet', 'legs', 'hands'],
    statModifiers: { DEX: 2 },
    specialEffect: null,
    broadcastEffect: null,
    minTier: 'uncommon',
    weight: 10,
  },
  {
    id: 'minor_armour',
    name: 'Minor Armour Bonus',
    eligibleSlots: ['head', 'chest', 'legs', 'feet'],
    statModifiers: { armour: 3 },
    specialEffect: null,
    broadcastEffect: null,
    minTier: 'uncommon',
    weight: 12,
  },
  {
    id: 'damage_boost',
    name: 'Damage Boost',
    eligibleSlots: ['weapon'],
    statModifiers: { 'damage%': 10 },
    specialEffect: null,
    broadcastEffect: null,
    minTier: 'rare',
    weight: 6,
  },
  {
    id: 'viewers_delight',
    name: "Viewer's Delight",
    eligibleSlots: [],                  // any slot
    statModifiers: { CHA: 1 },
    specialEffect: null,
    broadcastEffect: 'small_viewer_boost',
    minTier: 'uncommon',
    weight: 5,
  },
];

/** Convenience context for Floor 1 tests. */
const CTX: LootContext = { floorNum: 1, runId: 'run-test', sourceId: 'enc-test' };

// ── Tests: drawBoxTier ────────────────────────────────────────────────────────

describe('drawBoxTier', () => {
  it('always returns a valid ItemTier', () => {
    const valid = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'platinum']);
    for (let seed = 1; seed <= 50; seed++) {
      const tier = drawBoxTier({}, makeSeedRng(seed));
      expect(valid.has(tier)).toBe(true);
    }
  });

  it('common is most frequent with default weights', () => {
    const counts: Record<string, number> = {};
    const N = 1000;
    for (let i = 0; i < N; i++) {
      const tier = drawBoxTier({}, makeSeedRng(i));
      counts[tier] = (counts[tier] ?? 0) + 1;
    }
    // With base weights (common=500, uncommon=250, ...), common should dominate
    expect(counts['common']).toBeGreaterThan(counts['uncommon'] ?? 0);
    expect(counts['uncommon'] ?? 0).toBeGreaterThan(counts['rare'] ?? 0);
    expect(counts['rare'] ?? 0).toBeGreaterThan(counts['epic'] ?? 0);
  });

  it('a large bonus shifts probability toward that tier', () => {
    const mods: BoxTierModifiers = { rare: 5000 }; // massively favour rare
    const counts: Record<string, number> = {};
    for (let i = 0; i < 200; i++) {
      const tier = drawBoxTier(mods, makeSeedRng(i));
      counts[tier] = (counts[tier] ?? 0) + 1;
    }
    // Rare should now dominate
    expect(counts['rare'] ?? 0).toBeGreaterThan(counts['common'] ?? 0);
  });

  it('is deterministic for the same seed', () => {
    const a = drawBoxTier({}, makeSeedRng(777));
    const b = drawBoxTier({}, makeSeedRng(777));
    expect(a).toBe(b);
  });

  it('negative modifier for a tier reduces but does not crash', () => {
    // Setting common bonus to -500 makes it ~zero; should not throw
    const mods: BoxTierModifiers = { common: -500 };
    expect(() => drawBoxTier(mods, makeSeedRng(1))).not.toThrow();
  });
});

// ── Tests: generateBox ────────────────────────────────────────────────────────

describe('generateBox', () => {
  it('creates a box with the specified tier', () => {
    const box = generateBox('rare', CTX);
    expect(box.tier).toBe('rare');
  });

  it('creates an unopened box (openedAt is null)', () => {
    const box = generateBox('common', CTX);
    expect(box.openedAt).toBeNull();
  });

  it('result item IDs are empty before opening', () => {
    const box = generateBox('common', CTX);
    expect(box.resultItemIds).toHaveLength(0);
  });

  it('has a non-empty ID', () => {
    const box = generateBox('common', CTX);
    expect(box.id.length).toBeGreaterThan(0);
  });

  it('stamps the correct floorNum', () => {
    const box = generateBox('uncommon', { ...CTX, floorNum: 5 });
    expect(box.floorNum).toBe(5);
  });

  it('tableId includes floor number and tier', () => {
    const box = generateBox('epic', { ...CTX, floorNum: 4 });
    expect(box.tableId).toContain('4');
    expect(box.tableId).toContain('epic');
  });
});

// ── Tests: openBox — pool filtering ──────────────────────────────────────────

describe('openBox — pool filtering', () => {
  it('only returns items within floor range', () => {
    const box = generateBox('legendary', CTX); // floor 1
    const { items } = openBox(box, ALL_ITEMS, ENCHANTMENTS, makeSeedRng(1));
    for (const item of items) {
      const def = ALL_ITEMS.find(d => d.id === item.definitionId)!;
      expect(def.floorRange[0]).toBeLessThanOrEqual(1);
      expect(def.floorRange[1]).toBeGreaterThanOrEqual(1);
    }
  });

  it('never returns an item whose floor range excludes the current floor', () => {
    // high_floor_item only valid on floors 10–18; should never appear at floor 1
    const pool: ItemDefinition[] = [HIGH_FLOOR_ITEM];
    const box = generateBox('legendary', CTX);
    const { items } = openBox(box, pool, ENCHANTMENTS, makeSeedRng(1));
    // Nothing valid in pool for floor 1 → items should be empty
    expect(items).toHaveLength(0);
  });

  it('falls back to a lower tier when pool has no items of the requested tier', () => {
    // Pool only has common items; box is uncommon
    const commonOnlyPool = FLOOR1_ITEMS.filter(d => d.tiersAvailable.includes('common'));
    const box = generateBox('uncommon', CTX);
    const { items } = openBox(box, commonOnlyPool, ENCHANTMENTS, makeSeedRng(5));
    // Should still produce items (fallen back to common)
    expect(items.length).toBeGreaterThan(0);
  });

  it('produces items whose definitionId exists in the provided pool', () => {
    const box = generateBox('common', CTX);
    const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(42));
    for (const item of items) {
      const def = FLOOR1_ITEMS.find(d => d.id === item.definitionId);
      expect(def).toBeDefined();
    }
  });
});

// ── Tests: openBox — item count ───────────────────────────────────────────────

describe('openBox — item count', () => {
  it('common box produces exactly 1 item', () => {
    const box = generateBox('common', CTX);
    for (let seed = 1; seed <= 20; seed++) {
      const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(seed));
      expect(items).toHaveLength(1);
    }
  });

  it('rare box produces 1 or 2 items', () => {
    const box = generateBox('rare', CTX);
    for (let seed = 1; seed <= 20; seed++) {
      const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(seed));
      expect(items.length).toBeGreaterThanOrEqual(1);
      expect(items.length).toBeLessThanOrEqual(2);
    }
  });

  it('platinum box produces 1–3 items', () => {
    const box = generateBox('platinum', CTX);
    for (let seed = 1; seed <= 30; seed++) {
      const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(seed));
      expect(items.length).toBeGreaterThanOrEqual(1);
      expect(items.length).toBeLessThanOrEqual(3);
    }
  });
});

// ── Tests: openBox — enchantments ─────────────────────────────────────────────

describe('openBox — enchantments', () => {
  it('common items get no enchantments', () => {
    const box = generateBox('common', CTX);
    for (let seed = 1; seed <= 20; seed++) {
      const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        expect(item.enchantments).toHaveLength(0);
      }
    }
  });

  it('uncommon scavenged_boots get at most 1 enchantment', () => {
    // scavenged_boots has enchantmentSlots: { uncommon: 1 }
    const pool = [FLOOR1_ITEMS.find(d => d.id === 'scavenged_boots')!];
    const box = generateBox('uncommon', CTX);
    for (let seed = 1; seed <= 20; seed++) {
      const { items } = openBox(box, pool, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        expect(item.enchantments.length).toBeLessThanOrEqual(1);
      }
    }
  });

  it('rare decent_sword can get up to 2 enchantments', () => {
    // decent_sword has enchantmentSlots: { rare: 2 }
    const pool = [FLOOR1_ITEMS.find(d => d.id === 'decent_sword')!];
    const box = generateBox('rare', { ...CTX, floorNum: 3 }); // floor 3 for floor range
    const enchantmentCounts = new Set<number>();

    for (let seed = 1; seed <= 30; seed++) {
      const { items } = openBox(box, pool, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        enchantmentCounts.add(item.enchantments.length);
      }
    }
    // Should see 2 enchantments (the max for rare) in at least some runs
    expect(enchantmentCounts.has(2)).toBe(true);
  });

  it('enchantments respect the minTier requirement', () => {
    // damage_boost has minTier: 'rare'; should never appear on uncommon item
    const pool = [FLOOR1_ITEMS.find(d => d.id === 'decent_sword')!]; // available uncommon
    const box = generateBox('uncommon', CTX);
    for (let seed = 1; seed <= 30; seed++) {
      const { items } = openBox(box, pool, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        for (const enc of item.enchantments) {
          expect(enc.id).not.toBe('damage_boost');
        }
      }
    }
  });

  it('no duplicate enchantments on the same item', () => {
    const pool = [FLOOR1_ITEMS.find(d => d.id === 'decent_sword')!];
    const box = generateBox('rare', { ...CTX, floorNum: 3 });
    for (let seed = 1; seed <= 30; seed++) {
      const { items } = openBox(box, pool, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        const ids = item.enchantments.map(e => e.id);
        const unique = new Set(ids);
        expect(unique.size).toBe(ids.length);
      }
    }
  });
});

// ── Tests: openBox — item metadata ───────────────────────────────────────────

describe('openBox — item metadata', () => {
  it('all items have the correct runId', () => {
    const box = generateBox('common', CTX);
    const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(1));
    for (const item of items) {
      expect(item.runId).toBe(CTX.runId);
    }
  });

  it('all items record the correct floorNum in foundAt', () => {
    const box = generateBox('common', { ...CTX, floorNum: 3 });
    const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(1));
    for (const item of items) {
      expect(item.foundAt.floorNum).toBe(3);
    }
  });

  it('all items record source as "box"', () => {
    const box = generateBox('uncommon', CTX);
    const { items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(1));
    for (const item of items) {
      expect(item.foundAt.source).toBe('box');
    }
  });

  it('non-consumable items have quantity 1', () => {
    const nonConsumablePool = FLOOR1_ITEMS.filter(d => !d.isConsumable);
    const box = generateBox('common', CTX);
    for (let seed = 1; seed <= 10; seed++) {
      const { items } = openBox(box, nonConsumablePool, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        expect(item.quantity).toBe(1);
      }
    }
  });

  it('consumable items have quantity >= 1 and <= maxStack', () => {
    const consumablePool = FLOOR1_ITEMS.filter(d => d.isConsumable);
    const box = generateBox('common', CTX);
    for (let seed = 1; seed <= 20; seed++) {
      const { items } = openBox(box, consumablePool, ENCHANTMENTS, makeSeedRng(seed));
      for (const item of items) {
        const def = consumablePool.find(d => d.id === item.definitionId)!;
        expect(item.quantity).toBeGreaterThanOrEqual(1);
        expect(item.quantity).toBeLessThanOrEqual(def.maxStack);
      }
    }
  });

  it('opened box has openedAt timestamp and resultItemIds populated', () => {
    const box = generateBox('common', CTX);
    const { box: opened, items } = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(1));
    expect(opened.openedAt).not.toBeNull();
    expect(opened.resultItemIds).toHaveLength(items.length);
  });
});

// ── Tests: rollEnchantments ───────────────────────────────────────────────────

describe('rollEnchantments', () => {
  it('returns empty array when enchantmentSlots[tier] is 0 or missing', () => {
    const def = FLOOR1_ITEMS.find(d => d.id === 'rusty_knife')!;
    const result = rollEnchantments(def, 'common', ENCHANTMENTS, makeSeedRng(1));
    expect(result).toHaveLength(0);
  });

  it('returns up to slotCount enchantments', () => {
    const def = FLOOR1_ITEMS.find(d => d.id === 'decent_sword')!;
    const result = rollEnchantments(def, 'rare', ENCHANTMENTS, makeSeedRng(1));
    expect(result.length).toBeLessThanOrEqual(def.enchantmentSlots['rare']!);
  });

  it('only returns enchantments valid for the item slot', () => {
    const def = FLOOR1_ITEMS.find(d => d.id === 'decent_sword')!; // weapon slot
    const result = rollEnchantments(def, 'rare', ENCHANTMENTS, makeSeedRng(7));
    for (const enc of result) {
      const def2 = ENCHANTMENTS.find(e => e.id === enc.id)!;
      // eligibleSlots empty = any slot is fine; otherwise must include 'weapon'
      const valid = def2.eligibleSlots.length === 0 || def2.eligibleSlots.includes('weapon');
      expect(valid).toBe(true);
    }
  });

  it('is deterministic for same seed', () => {
    const def = FLOOR1_ITEMS.find(d => d.id === 'decent_sword')!;
    const a = rollEnchantments(def, 'rare', ENCHANTMENTS, makeSeedRng(99));
    const b = rollEnchantments(def, 'rare', ENCHANTMENTS, makeSeedRng(99));
    expect(a.map(e => e.id)).toEqual(b.map(e => e.id));
  });
});

// ── Tests: generateAndOpenBox ─────────────────────────────────────────────────

describe('generateAndOpenBox', () => {
  it('produces items inline without a separate open step', () => {
    const { items, box } = generateAndOpenBox(
      'common', CTX, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(42)
    );
    expect(items.length).toBeGreaterThan(0);
    expect(box.openedAt).not.toBeNull();
  });
});

// ── Tests: determinism ────────────────────────────────────────────────────────

describe('loot — determinism', () => {
  it('openBox produces identical items for same seed', () => {
    const box = generateBox('rare', CTX);
    const a = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(123));
    const b = openBox(box, FLOOR1_ITEMS, ENCHANTMENTS, makeSeedRng(123));
    expect(a.items.length).toBe(b.items.length);
    for (let i = 0; i < a.items.length; i++) {
      expect(a.items[i].definitionId).toBe(b.items[i].definitionId);
      expect(a.items[i].tier).toBe(b.items[i].tier);
      expect(a.items[i].enchantments.map(e => e.id)).toEqual(
        b.items[i].enchantments.map(e => e.id)
      );
    }
  });
});
