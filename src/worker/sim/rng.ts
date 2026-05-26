/**
 * Seeded pseudo-random number generator (mulberry32).
 *
 * All sim functions accept an RNG so tests can pass a seeded version
 * and get deterministic, reproducible results.
 */
export type RNG = () => number;

/** Create a seeded RNG. Returns values in [0, 1). */
export function makeSeedRng(seed: number): RNG {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roll a die with `sides` faces. Returns 1..sides. */
export function rollDie(sides: number, rng: RNG): number {
  return Math.floor(rng() * sides) + 1;
}

/** Roll a d20. Returns 1..20. */
export function rollD20(rng: RNG): number {
  return rollDie(20, rng);
}

/** Roll `count` dice of `sides` faces and sum them. */
export function rollDice(count: number, sides: number, rng: RNG): number {
  let total = 0;
  for (let i = 0; i < count; i++) total += rollDie(sides, rng);
  return total;
}

/** Return a float in [min, max). */
export function rollRange(min: number, max: number, rng: RNG): number {
  return min + rng() * (max - min);
}

/** Return a random integer in [min, max] inclusive. */
export function rollInt(min: number, max: number, rng: RNG): number {
  return Math.floor(rollRange(min, max + 1, rng));
}
