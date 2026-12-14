// Shared timing primitives (from video-shotcraft demos/_fixtures/Motion.tsx).
// Pure functions of the frame: deterministic, no Date/Math.random.
import { interpolate, type EasingFunction } from 'remotion';

export const E = {
  linear: (t: number) => t,
  outQuad: (t: number) => t * (2 - t),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
  outBack: (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};

export const lerp = (t: number, a: number, b: number) => a + (b - a) * t;

/** Normalised progress of t inside [t0, t1], eased and clamped. */
export const seg = (t: number, t0: number, t1: number, ease: (x: number) => number = E.linear) =>
  ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));

/** Clamped interpolate shorthand. */
export const ip = (
  frame: number,
  input: number[],
  output: number[],
  easing?: EasingFunction,
) =>
  interpolate(frame, input, output, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing,
  });

/** Deterministic PRNG (mulberry32). */
export const mulberry32 = (seed: number) => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
