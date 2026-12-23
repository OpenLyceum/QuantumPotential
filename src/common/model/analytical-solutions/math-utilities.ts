/**
 * Mathematical utility functions for analytical solutions.
 * These are used by various potential solvers for special functions and polynomials.
 */

import { defined } from "../../utils/defined.ts";

/**
 * Calculate factorial n!
 */
function factorial(n: number): number {
  if (n <= 1) {
    return 1;
  }
  let result = 1;
  for (let i = 2; i <= n; i++) {
    result *= i;
  }
  return result;
}

/**
 * The normalized Hermite functions φ_0(ξ) … φ_(count−1)(ξ), where φ_n(ξ) = H_n(ξ) e^(−ξ²/2) / √(2ⁿ n! √π) and
 * ∫φ_n² dξ = 1. Uses the recurrence φ_(k+1) = √(2/(k+1)) ξ φ_k − √(k/(k+1)) φ_(k−1), keeping the Gaussian and
 * any rescaling as a separate logarithm: the direct form overflows (2ⁿ n!, H_n) for n beyond ~150.
 */
export function hermiteFunctions(count: number, xi: number): number[] {
  const RESCALE = 1e150;
  let logScale = -(xi * xi) / 2 - 0.25 * Math.log(Math.PI);
  let previous = 0;
  let current = 1;
  const values: number[] = [];
  for (let k = 0; k < count; k++) {
    values.push(current * Math.exp(logScale));
    const next = Math.sqrt(2 / (k + 1)) * xi * current - Math.sqrt(k / (k + 1)) * previous;
    previous = current;
    current = next;
    if (Math.abs(current) > RESCALE) {
      current /= RESCALE;
      previous /= RESCALE;
      logScale += Math.log(RESCALE);
    }
  }
  return values;
}

/**
 * Calculate the associated Laguerre polynomial L_n^α(x) using recurrence relation.
 */
export function associatedLaguerre(n: number, alpha: number, x: number): number {
  if (n === 0) {
    return 1;
  }
  if (n === 1) {
    return 1 + alpha - x;
  }

  let LPrev = 1;
  let LCurr = 1 + alpha - x;

  for (let k = 1; k < n; k++) {
    const LNext = ((2 * k + 1 + alpha - x) * LCurr - (k + alpha) * LPrev) / (k + 1);
    LPrev = LCurr;
    LCurr = LNext;
  }

  return LCurr;
}

/** The logarithm of a value's magnitude, with its sign, for values that overflow or underflow a double. */
export type SignedLogarithm = { sign: number; logAbs: number };

// Amplitude at which the scaled recurrences below divide their running values, and its logarithm
const RECURRENCE_RESCALE = 1e150;
const LOG_RECURRENCE_RESCALE = Math.log(RECURRENCE_RESCALE);

/**
 * L_n^α(x) as a function of x, in logarithmic form: the same recurrence as associatedLaguerre but rescaled as it
 * goes, so it stays finite where L_n^α(x) itself would overflow (large n, α or x).
 */
export function createLogAssociatedLaguerre(n: number, alpha: number): (x: number) => SignedLogarithm {
  const inverse = Float64Array.from({ length: n + 1 }, (_, k) => 1 / k);
  return (x) => {
    let logScale = 0;
    let previous = 1;
    let current = n === 0 ? 1 : 1 + alpha - x;
    for (let k = 1; k < n; k++) {
      const next = ((2 * k + 1 + alpha - x) * current - (k + alpha) * previous) * (inverse[k + 1] ?? 0);
      previous = current;
      current = next;
      if (Math.abs(current) > RECURRENCE_RESCALE) {
        current /= RECURRENCE_RESCALE;
        previous /= RECURRENCE_RESCALE;
        logScale += LOG_RECURRENCE_RESCALE;
      }
    }
    return { sign: Math.sign(current), logAbs: Math.log(Math.abs(current)) + logScale };
  };
}

/**
 * The Jacobi polynomial P_n^(α,β)(x) as a function of x, in logarithmic form. The three-term recurrence
 * P_(k+1) = (A_k + B_k x) P_k − C_k P_(k−1) has its coefficients computed once, and is rescaled as it goes.
 */
export function createLogJacobiPolynomial(n: number, alpha: number, beta: number): (x: number) => SignedLogarithm {
  const constants = new Float64Array(n);
  const slopes = new Float64Array(n);
  const previousWeights = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const c = 2 * k + alpha + beta;
    const denominator = 2 * (k + 1) * (k + alpha + beta + 1) * c;
    constants[k] = ((c + 1) * (alpha * alpha - beta * beta)) / denominator;
    slopes[k] = (c * (c + 1) * (c + 2)) / denominator;
    previousWeights[k] = (2 * (k + alpha) * (k + beta) * (c + 2)) / denominator;
  }
  return (x) => {
    let logScale = 0;
    let previous = 1;
    let current = n === 0 ? 1 : 0.5 * (alpha - beta + (alpha + beta + 2) * x);
    for (let k = 1; k < n; k++) {
      // ?? 0 only satisfies the type checker; this is the innermost loop of the solve, so there is no call here
      const next = ((constants[k] ?? 0) + (slopes[k] ?? 0) * x) * current - (previousWeights[k] ?? 0) * previous;
      previous = current;
      current = next;
      if (Math.abs(current) > RECURRENCE_RESCALE) {
        current /= RECURRENCE_RESCALE;
        previous /= RECURRENCE_RESCALE;
        logScale += LOG_RECURRENCE_RESCALE;
      }
    }
    return { sign: Math.sign(current), logAbs: Math.log(Math.abs(current)) + logScale };
  };
}

/**
 * Log-gamma function for better numerical stability.
 * Uses Stirling's series with Bernoulli number corrections for high accuracy.
 */
export function logGamma(x: number): number {
  if (x <= 0) {
    throw new Error("logGamma undefined for non-positive arguments");
  }

  // For small integers, use log(factorial)
  if (x === Math.floor(x) && x < 20) {
    return Math.log(factorial(x - 1));
  }

  // For small x, use recurrence relation to shift to larger values
  // logGamma(x) = logGamma(x+1) - log(x)
  if (x < 7) {
    return logGamma(x + 1) - Math.log(x);
  }

  // Stirling's series with Bernoulli number corrections:
  // log(Γ(x)) ≈ (x-0.5)*log(x) - x + 0.5*log(2π) + Σ B_{2k}/(2k(2k-1)x^{2k-1})
  // Bernoulli coefficients: B_2/2 = 1/12, B_4/12 = -1/360, B_6/30 = 1/1260, etc.
  const x2 = x * x;
  const x4 = x2 * x2;
  const x6 = x4 * x2;
  const x8 = x6 * x2;
  const x10 = x8 * x2;
  const x12 = x10 * x2;

  // Coefficients from Bernoulli numbers: B_{2k}/(2k*(2k-1))
  const correction =
    1 / (12 * x) - // B_2/(1*2) = 1/12
    1 / (360 * x2 * x) + // B_4/(3*4) = -1/360
    1 / (1260 * x4 * x) - // B_6/(5*6) = 1/1260
    1 / (1680 * x6 * x) + // B_8/(7*8) = -1/1680
    1 / (1188 * x8 * x) - // B_10/(9*10) = 1/1188 (approx 5/5940)
    691 / (360360 * x10 * x) + // B_12/(11*12) = -691/360360
    1 / (156 * x12 * x); // B_14/(13*14) = 1/156 (approx 7/1092)

  return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + correction;
}

/** The Airy functions and their derivatives at one point. */
export type AiryValues = { ai: number; bi: number; aiPrime: number; biPrime: number };

// Ai(0), −Ai′(0) and √3, which fix both solutions of y″ = xy in terms of its two power series
const AIRY_AI_0 = 0.3550280538878172;
const AIRY_MINUS_AI_PRIME_0 = 0.2588194037928068;
const SQRT_3 = Math.sqrt(3);

// Where the power series hands over to the asymptotic series. The first loses digits to cancellation as |x| grows and
// the second gains them, so these limits keep both sides accurate to ~1e-8 (relative) and the join smooth.
const AIRY_SERIES_MAX = 5.75;
const AIRY_SERIES_MIN = -7;

const MAX_ASYMPTOTIC_TERMS = 40;

/** Coefficients u_k and v_k of the asymptotic series (DLMF 9.7.2). */
const { AIRY_U, AIRY_V } = (() => {
  const u = [1];
  const v = [1];
  for (let k = 1; k < MAX_ASYMPTOTIC_TERMS; k++) {
    const next = (defined(u[k - 1]) * (6 * k - 5) * (6 * k - 3) * (6 * k - 1)) / ((2 * k - 1) * 216 * k);
    u.push(next);
    v.push((next * (6 * k + 1)) / (1 - 6 * k));
  }
  return { AIRY_U: u, AIRY_V: v };
})();

/**
 * Airy functions Ai(x), Bi(x) and their derivatives: the solutions of y″ = xy that decay and grow for x > 0.
 * Power series near the origin, asymptotic series with their correction terms (DLMF 9.7) beyond.
 */
export function airy(x: number): AiryValues {
  if (x > AIRY_SERIES_MIN && x < AIRY_SERIES_MAX) {
    return airySeries(x);
  }
  return x > 0 ? airyAsymptoticPositive(x) : airyAsymptoticNegative(-x);
}

function airySeries(x: number): AiryValues {
  // f = 1 + x³/(2·3) + x⁶/(2·3·5·6) + … and g = x + x⁴/(3·4) + x⁷/(3·4·6·7) + …
  const cube = x * x * x;
  let termF = 1;
  let termG = x;
  let f = termF;
  let g = termG;
  let fPrime = 0;
  let gPrime = 1;
  for (let k = 1; k <= 100; k++) {
    // The k-th terms of f′ and g′, from the (k−1)-th terms of f and g
    const slopeF = (termF * x * x) / (3 * k - 1);
    const slopeG = (termG * x * x) / (3 * k);
    termF *= cube / ((3 * k - 1) * (3 * k));
    termG *= cube / (3 * k * (3 * k + 1));
    f += termF;
    g += termG;
    fPrime += slopeF;
    gPrime += slopeG;
    if (Math.abs(termF) + Math.abs(termG) + Math.abs(slopeF) + Math.abs(slopeG) < 1e-17) {
      break;
    }
  }
  return {
    ai: AIRY_AI_0 * f - AIRY_MINUS_AI_PRIME_0 * g,
    bi: SQRT_3 * (AIRY_AI_0 * f + AIRY_MINUS_AI_PRIME_0 * g),
    aiPrime: AIRY_AI_0 * fPrime - AIRY_MINUS_AI_PRIME_0 * gPrime,
    biPrime: SQRT_3 * (AIRY_AI_0 * fPrime + AIRY_MINUS_AI_PRIME_0 * gPrime),
  };
}

/**
 * The even- and odd-order parts of Σ c_k/ζ^k, with alternating signs within each part when `alternate` is set.
 * The series diverges in the end, so it is cut at its smallest term.
 */
function asymptoticSums(
  coefficients: readonly number[],
  zeta: number,
  alternate: boolean,
): { even: number; odd: number } {
  let even = 0;
  let odd = 0;
  let power = 1;
  let previous = Number.POSITIVE_INFINITY;
  for (let k = 0; k < coefficients.length; k++) {
    const term = defined(coefficients[k]) * power;
    const size = Math.abs(term);
    if (size > previous || size < 1e-17) {
      break;
    }
    previous = size;
    const signed = alternate && k % 4 >= 2 ? -term : term;
    if (k % 2 === 0) {
      even += signed;
    } else {
      odd += signed;
    }
    power /= zeta;
  }
  return { even, odd };
}

function airyAsymptoticPositive(x: number): AiryValues {
  const zeta = (2 / 3) * x ** 1.5;
  const root = x ** 0.25;
  const u = asymptoticSums(AIRY_U, zeta, false);
  const v = asymptoticSums(AIRY_V, zeta, false);
  const decay = Math.exp(-zeta) / (2 * Math.sqrt(Math.PI));
  const growth = Math.exp(zeta) / Math.sqrt(Math.PI);
  return {
    ai: (decay / root) * (u.even - u.odd),
    bi: (growth / root) * (u.even + u.odd),
    aiPrime: -decay * root * (v.even - v.odd),
    biPrime: growth * root * (v.even + v.odd),
  };
}

/** The Airy functions at −x, for large x > 0. */
function airyAsymptoticNegative(x: number): AiryValues {
  const zeta = (2 / 3) * x ** 1.5;
  const root = x ** 0.25;
  const u = asymptoticSums(AIRY_U, zeta, true);
  const v = asymptoticSums(AIRY_V, zeta, true);
  const cos = Math.cos(zeta - Math.PI / 4);
  const sin = Math.sin(zeta - Math.PI / 4);
  const scale = 1 / Math.sqrt(Math.PI);
  return {
    ai: (scale / root) * (cos * u.even + sin * u.odd),
    bi: (scale / root) * (-sin * u.even + cos * u.odd),
    aiPrime: scale * root * (sin * v.even - cos * v.odd),
    biPrime: scale * root * (cos * v.even + sin * v.odd),
  };
}
