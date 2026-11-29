// Seeded random numbers for Girder Grove. Every random draw in the game
// comes from one of these generators, so a fixed seed replays the same world.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  return mulberry32(seed);
}

// Pick a deterministic value in [min, max) from a generator.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// Pick a deterministic integer in [min, max] from a generator.
export function intRange(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}
