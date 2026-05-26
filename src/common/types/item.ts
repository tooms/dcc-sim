// ─── Item types ───────────────────────────────────────────────────────────────

import type { DamageType } from './encounter.js';

export type ItemTier =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'platinum';  // floor-boss drops only; may contain unique mechanics

export type ItemSlot =
  | 'head' | 'chest' | 'legs' | 'hands' | 'feet'
  | 'neck' | 'ring' | 'weapon' | 'offhand' | 'companion'
  | 'consumable' | 'material' | 'scroll';

/** An enchantment applied to an equipment slot. */
export interface Enchantment {
  id: string;
  name: string;
  /** e.g. { STR: 2, 'damage%': 10 } */
  statModifiers: Record<string, number>;
  specialEffect: string | null;     // engine key for special proc effects
  broadcastEffect: string | null;   // viewer impact description
}

/** An item instance owned by a crawler in a run. */
export interface Item {
  id: string;
  runId: string;
  definitionId: string;
  tier: ItemTier;
  slot: ItemSlot;
  enchantments: Enchantment[];
  quantity: number;               // >1 only for consumables/materials
  equippedBy: string | null;      // crawler id or companion id
  foundAt: {
    floorNum: number;
    encounterId: string;
    source: 'box' | 'drop' | 'merchant' | 'quest' | 'sponsor' | 'craft';
  };
}

/** Item definition loaded from content/items/*.json */
export interface ItemDefinition {
  id: string;
  name: string;
  slot: ItemSlot;
  tiersAvailable: ItemTier[];
  floorRange: [number, number];
  baseStats: Record<string, number>;
  damageType: DamageType | null;
  /** Number of enchantment slots per tier */
  enchantmentSlots: Partial<Record<ItemTier, number>>;
  description: string;
  flavourText: string;
  classAffinity: string[];        // class IDs that benefit; empty = any
  broadcastEffect: string | null;
  isConsumable: boolean;
  maxStack: number;               // 1 for equipment; >1 for consumables/materials
  craftable: boolean;
}

/** Enchantment definition loaded from content — describes what can be rolled. */
export interface EnchantmentDefinition {
  id: string;
  name: string;
  /** Which equipment slots this enchantment can appear on. Empty = any non-consumable slot. */
  eligibleSlots: ItemSlot[];
  statModifiers: Record<string, number>;
  specialEffect: string | null;
  broadcastEffect: string | null;
  /** Minimum item tier required for this enchantment to be offered. */
  minTier: ItemTier;
  /** Relative draw weight (higher = more common). */
  weight: number;
}

/** A loot box — rolled against an item table when opened. */
export interface LootBox {
  id: string;
  runId: string;
  tier: ItemTier;
  floorNum: number;
  tableId: string;
  openedAt: number | null;        // null = not yet opened
  resultItemIds: string[];        // populated after opening
}
