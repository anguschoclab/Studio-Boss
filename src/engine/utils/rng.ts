/**
 * Studio Boss - Seeded Random Number Generator (Mulberry32)
 *
 * Provides a 100% deterministic source of randomness for the engine.
 * To ensure determinism, do NOT use Math.random() or crypto.randomUUID()
 * within engine core modules.
 */

export class RandomGenerator {
  private state: number;

  constructor(seed: number) {
    // Ensure seed is a 32-bit integer
    this.state = seed >>> 0;
  }

  /**
   * Returns a float between 0 and 1.
   */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns a random element from an array.
   */
  pick<T>(arr: T[]): T {
    // Callers must not pass an empty array; returning arr[0] yields undefined
    // at runtime in that case, matching the historical behavior without a cast.
    return arr[arr.length === 0 ? 0 : Math.floor(this.next() * arr.length)];
  }

  /**
   * Returns a random float between min and max.
   */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /**
   * Returns a random integer between min and max (inclusive).
   */
  rangeInt(min: number, max: number): number {
    return Math.floor(min + this.next() * (max - min + 1));
  }

  /**
   * Returns a deterministic UUID-like string.
   */
  uuid(prefix: string = ""): string {
    const part = () =>
      Math.floor(this.next() * 0xffffffff)
        .toString(16)
        .padStart(8, "0");
    const p1 = part();
    const p2 = part();
    const p3 = part();
    const p4 = part();
    const p5 = part();
    // Canonical shape needs 32 hex chars; p2's otherwise-discarded tail supplies
    // the final segment's extra 4, so no additional RNG draws are consumed and
    // the stream position after uuid() is unchanged.
    const id = `${p1}-${p2.slice(0, 4)}-${p3.slice(0, 4)}-${p4.slice(0, 4)}-${p5}${p2.slice(4)}`;
    return prefix ? `${prefix}-${id}` : id;
  }

  /**
   * Returns the current internal state (useful for snapshotting).
   */
  getState(): number {
    return this.state;
  }
}

/**
 * Domain-separated seed derivation.
 *
 * Combines a base seed with a domain tag and an optional numeric
 * discriminator through FNV-1a-style mixing, so the world-generation,
 * weekly-tick, and player-action streams never correlate with or reproduce
 * one another — and none ever collapses onto the raw base seed.
 *
 * Deterministic across processes and JSON round trips: depends only on the
 * numeric value of the inputs.
 */
export function deriveSeed(baseSeed: number, domain: string, discriminator?: number): number {
  let h = 0x811c9dc5; // FNV offset basis

  const mix32 = (v: number) => {
    h ^= v & 0xffff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xffff;
    h = Math.imul(h, 0x01000193);
  };

  mix32(baseSeed >>> 0);

  // Domain tag, length-prefixed so no concatenation of tag + discriminator
  // representation can collide across domains.
  h ^= domain.length & 0xffff;
  h = Math.imul(h, 0x01000193);
  for (let i = 0; i < domain.length; i++) {
    h ^= domain.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }

  // Presence of the discriminator is itself mixed in, keeping the
  // undiscriminated stream distinct from every discriminated one.
  if (discriminator === undefined) {
    h ^= 0x9e3779b9;
    h = Math.imul(h, 0x01000193);
  } else {
    h ^= 0x85ebca6b;
    h = Math.imul(h, 0x01000193);
    mix32(discriminator >>> 0);
  }

  // Final avalanche so nearby inputs decorrelate fully.
  h ^= h >>> 16;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;

  return h >>> 0;
}
