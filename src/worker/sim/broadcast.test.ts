import { describe, it, expect } from 'vitest';
import { calcViewerDelta, applyViewerDelta, createBroadcastTick } from './broadcast.js';

// ── calcViewerDelta ───────────────────────────────────────────────────────────

describe('calcViewerDelta', () => {
  it('returns 0 when not publicly broadcast (Floor 1)', () => {
    expect(calcViewerDelta('boss_kill', 100_000, false)).toBe(0);
    expect(calcViewerDelta('boredom_decay', 0, false)).toBe(0);
  });

  it('returns positive delta for boss_kill at unknown tier', () => {
    // 999 viewers → unknown tier → multiplier 1.0 → 2000 * 1.0 = 2000
    const delta = calcViewerDelta('boss_kill', 999, true);
    expect(delta).toBe(2000);
  });

  it('returns negative delta for boredom_decay', () => {
    const delta = calcViewerDelta('boredom_decay', 500, true);
    expect(delta).toBeLessThan(0);
  });

  it('scales with viewer tier — higher tier = larger magnitude', () => {
    const deltaUnknown    = calcViewerDelta('boss_kill',   999, true); // tier: unknown    ×1.0
    const deltaRising     = calcViewerDelta('boss_kill',  1000, true); // tier: rising_star ×1.2
    const deltaFavourite  = calcViewerDelta('boss_kill', 50_000, true); // tier: fan_favourite ×1.5
    const deltaCelebrity  = calcViewerDelta('boss_kill', 500_000, true); // tier: celebrity ×2.0
    const deltaLegendary  = calcViewerDelta('boss_kill', 5_000_000, true); // tier: legendary ×3.0

    expect(deltaRising).toBeGreaterThan(deltaUnknown);
    expect(deltaFavourite).toBeGreaterThan(deltaRising);
    expect(deltaCelebrity).toBeGreaterThan(deltaFavourite);
    expect(deltaLegendary).toBeGreaterThan(deltaCelebrity);
  });

  it('recap_bonus is the largest positive delta', () => {
    const recap = calcViewerDelta('recap_bonus', 500, true);
    const boss  = calcViewerDelta('boss_kill',   500, true);
    expect(recap).toBeGreaterThan(boss);
  });

  it('stunt_failure produces a positive (entertaining) delta', () => {
    expect(calcViewerDelta('stunt_failure', 1000, true)).toBeGreaterThan(0);
  });
});

// ── applyViewerDelta ──────────────────────────────────────────────────────────

describe('applyViewerDelta', () => {
  it('adds delta to current viewers', () => {
    expect(applyViewerDelta(1000, 500)).toBe(1500);
  });

  it('clamps at 0 — viewer count can never go negative', () => {
    expect(applyViewerDelta(100, -500)).toBe(0);
    expect(applyViewerDelta(0, -100)).toBe(0);
  });

  it('handles zero delta', () => {
    expect(applyViewerDelta(5000, 0)).toBe(5000);
  });
});

// ── createBroadcastTick ───────────────────────────────────────────────────────

describe('createBroadcastTick', () => {
  it('stamps all required fields', () => {
    const tick = createBroadcastTick(
      'run-1', 3, 'enc-1', 1000, 500, 'boss_kill', ['sp-1'], 'The boss falls!'
    );
    expect(tick.runId).toBe('run-1');
    expect(tick.floorNum).toBe(3);
    expect(tick.encounterId).toBe('enc-1');
    expect(tick.viewerCountBefore).toBe(1000);
    expect(tick.viewerCountAfter).toBe(1500);
    expect(tick.viewerDelta).toBe(500);
    expect(tick.deltaReason).toBe('boss_kill');
    expect(tick.activeSponsorIds).toEqual(['sp-1']);
    expect(tick.narrativeText).toBe('The boss falls!');
    expect(tick.id).toBeTruthy();
    expect(typeof tick.timestamp).toBe('number');
  });

  it('calculates deltaPercent correctly', () => {
    // delta=500 on 1000 viewers = 50.00%
    const tick = createBroadcastTick('r', 1, null, 1000, 500, 'floor_entry', [], '');
    expect(tick.deltaPercent).toBe(50);
  });

  it('deltaPercent is 0 when viewersBefore is 0', () => {
    const tick = createBroadcastTick('r', 1, null, 0, 200, 'floor_entry', [], '');
    expect(tick.deltaPercent).toBe(0);
  });

  it('clamps viewerCountAfter at 0 for negative deltas', () => {
    const tick = createBroadcastTick('r', 2, null, 50, -200, 'boredom_decay', [], '');
    expect(tick.viewerCountAfter).toBe(0);
  });

  it('accepts null encounterId', () => {
    const tick = createBroadcastTick('r', 1, null, 500, 100, 'floor_entry', [], '');
    expect(tick.encounterId).toBeNull();
  });
});
