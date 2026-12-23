/**
 * Utilities for Airy function-based quantum well solutions.
 * Used by asymmetric-triangle-potential and triangular-potential solvers.
 */

import QuantumConstants from "../QuantumConstants.ts";
import { airy } from "./math-utilities.ts";

/**
 * Calculate the Airy scaling parameter α = (2mF/ℏ²)^(1/3)
 *
 * @param mass - Particle mass in kg
 * @param slope - Potential slope F in Joules/meter
 * @returns Scaling parameter alpha in m^(-1)
 */
export function calculateAiryAlpha(mass: number, slope: number): number {
  const { HBAR } = QuantumConstants;
  return ((2 * mass * slope) / (HBAR * HBAR)) ** (1 / 3);
}

/** Zeros of Ai found so far, by index. */
const airyZeros: number[] = [];

/** Newton steps from the asymptotic estimate; it is good to 3 digits for the first zero and converges quadratically. */
const AIRY_ZERO_NEWTON_STEPS = 4;

/**
 * Get the n-th zero of Ai: the asymptotic series (DLMF 9.9.6 and 9.9.18) refined by Newton's method.
 *
 * @param n - Zero index (0-indexed)
 * @returns Value of the n-th Airy zero (negative)
 */
export function getAiryZero(n: number): number {
  let zero = airyZeros[n];
  if (zero === undefined) {
    const t = (3 * Math.PI * (4 * n + 3)) / 8;
    zero = -(t ** (2 / 3)) * (1 + 5 / (48 * t ** 2) - 5 / (36 * t ** 4));
    for (let i = 0; i < AIRY_ZERO_NEWTON_STEPS; i++) {
      const { ai, aiPrime } = airy(zero);
      zero -= ai / aiPrime;
    }
    airyZeros[n] = zero;
  }
  return zero;
}

/**
 * Calculate energy eigenvalue for an infinite triangular well.
 * E_n = -z_n · (ℏ²/2m)^(1/3) · F^(2/3)
 *
 * @param airyZero - The n-th Airy zero (negative value)
 * @param mass - Particle mass in kg
 * @param slope - Potential slope F in Joules/meter
 * @returns Energy eigenvalue in Joules
 */
export function calculateTriangularWellEnergy(airyZero: number, mass: number, slope: number): number {
  const { HBAR } = QuantumConstants;
  // Since z_n < 0, we have -z_n > 0, so E > 0
  return -airyZero * ((HBAR * HBAR) / (2 * mass)) ** (1 / 3) * slope ** (2 / 3);
}

/**
 * Refine a root using bisection method.
 *
 * @param f - Function to find root of
 * @param a - Left bracket
 * @param b - Right bracket
 * @param tolerance - Absolute tolerance on the root, in the units of a and b
 * @param maxIterations - Maximum iterations
 * @returns Refined root value, or null if no sign change
 */
export function refineBisection(
  f: (x: number) => number,
  a: number,
  b: number,
  tolerance: number,
  maxIterations: number,
): number | null {
  let lo = a;
  let hi = b;
  let fa = f(lo);
  const fb = f(hi);

  if (fa * fb > 0) {
    return null; // No sign change
  }

  for (let iter = 0; iter < maxIterations; iter++) {
    const c = (lo + hi) / 2;
    const fc = f(c);

    if (fc === 0 || (hi - lo) / 2 < tolerance) {
      return c;
    }

    if (fa * fc < 0) {
      hi = c;
    } else {
      lo = c;
      fa = fc;
    }
  }

  return (lo + hi) / 2;
}
