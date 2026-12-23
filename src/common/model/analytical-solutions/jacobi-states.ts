/**
 * Normalized eigenfunctions of the Jacobi-polynomial family, shared by the Pöschl–Teller and Rosen–Morse solutions
 * (and, through the latter, Eckart):
 *   ψ_n(x) = N_n (1 − y)^(α/2) (1 + y)^(β/2) P_n^(α, β)(y),   y = tanh(x/a)
 * where α and β are the decay rates towards +∞ and −∞ in units of 1/a.
 *
 * With dx = a dy/(1 − y²) and 1/(1 − y²) = ½[1/(1 − y) + 1/(1 + y)], the normalization integral is
 *   ∫ψ² dx = N² a 2^(α+β−1) (1/α + 1/β) Γ(n+α+1) Γ(n+β+1) / [n! Γ(n+α+β+1)].
 * For heavy particles in wide wells the envelope underflows where the polynomial overflows, so their product is
 * formed from logarithms.
 */

import { createLogJacobiPolynomial, logGamma } from "./math-utilities.ts";

export function createJacobiWavefunction(n: number, alpha: number, beta: number, a: number): (x: number) => number {
  const logIntegral =
    Math.log(a) +
    (alpha + beta - 1) * Math.LN2 +
    Math.log(1 / alpha + 1 / beta) +
    logGamma(n + alpha + 1) +
    logGamma(n + beta + 1) -
    logGamma(n + 1) -
    logGamma(n + alpha + beta + 1);
  const polynomial = createLogJacobiPolynomial(n, alpha, beta);

  return (x) => {
    // ln(1 ∓ tanh u) = ln 2 − ln(1 + e^(±2u))
    const u = x / a;
    const logEnvelope = (alpha * (Math.LN2 - softplus(2 * u)) + beta * (Math.LN2 - softplus(-2 * u))) / 2;
    const { sign, logAbs } = polynomial(Math.tanh(u));
    return sign * Math.exp(logEnvelope + logAbs - logIntegral / 2);
  };
}

/** ln(1 + eˣ), without overflow for large x */
function softplus(x: number): number {
  return Math.max(x, 0) + Math.log1p(Math.exp(-Math.abs(x)));
}
