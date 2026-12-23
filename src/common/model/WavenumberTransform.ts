import { defined } from "../utils/defined.js";

/**
 * Wavenumber-space wavefunction of a solved bound state, by direct quadrature of
 *
 *   φ(k) = (1/√(2π)) ∫ ψ(x) e^(−ikx) dx
 *
 * on the solver's own grid, so every potential (analytical or Numerov) goes through the same
 * transform of the same ψ that the position charts show.
 *
 * The k range is chosen per state from ⟨k²⟩ = ∫ |ψ'(x)|² dx: a window of several RMS wavenumbers
 * holds the whole distribution, including the slow 1/k⁴ tails of states with a kink (infinite well
 * walls, 1D Coulomb cusp). A fixed range either truncates highly excited states or leaves the
 * ground state as a spike a few grid points wide.
 */

/** Half-width of the k window, in units of the state's RMS wavenumber √⟨k²⟩. */
const K_WINDOW_IN_RMS = 4;

/** Relative spread of the grid spacing below which a grid counts as uniform. */
const UNIFORM_TOLERANCE = 1e-6;

/** Samples across the k window (odd, so k = 0 is on the grid). */
const NUMBER_OF_K_POINTS = 801;

export type WavenumberTransform = {
  /** Angular wavenumber k in rad/m. */
  kGrid: number[];
  /** |φ(k)|² in m, normalized so that ∫ |φ(k)|² dk = 1. */
  density: number[];
};

/**
 * Transforms one position-space wavefunction ψ(x) (SI units, ∫|ψ|² dx = 1).
 * Returns null when the state carries no curvature information (flat or single-point grid).
 */
export function computeWavenumberTransform(
  xGrid: readonly number[],
  psi: readonly number[],
): WavenumberTransform | null {
  const n = xGrid.length;
  if (n < 3 || psi.length !== n) {
    return null;
  }
  const dx = defined(xGrid[1]) - defined(xGrid[0]);

  // ⟨k²⟩ = ∫ |ψ'|² dx, from forward differences
  let meanKSquared = 0;
  let isUniform = true;
  for (let j = 0; j < n - 1; j++) {
    const step = defined(xGrid[j + 1]) - defined(xGrid[j]);
    const slope = (defined(psi[j + 1]) - defined(psi[j])) / step;
    meanKSquared += slope * slope * step;
    isUniform &&= Math.abs(step - dx) < UNIFORM_TOLERANCE * dx;
  }
  const kMax = K_WINDOW_IN_RMS * Math.sqrt(meanKSquared);
  if (!(kMax > 0 && Number.isFinite(kMax))) {
    return null;
  }

  const dk = (2 * kMax) / (NUMBER_OF_K_POINTS - 1);
  const kGrid: number[] = [];
  const density: number[] = [];

  for (let i = 0; i < NUMBER_OF_K_POINTS; i++) {
    const k = -kMax + i * dk;
    kGrid.push(k);
    density.push(
      (isUniform ? integrateUniform(xGrid, psi, k, dx) : integratePiecewiseLinear(xGrid, psi, k)) / (2 * Math.PI),
    );
  }

  return { kGrid, density };
}

/** |∫ψ e^(−ikx) dx|² by the trapezoidal rule on a uniform grid of spacing dx. */
function integrateUniform(xGrid: readonly number[], psi: readonly number[], k: number, dx: number): number {
  // e^(−ikx_j) by complex rotation from x0 (trapezoidal weights: half at both ends)
  const n = psi.length;
  const x0 = defined(xGrid[0]);
  const stepReal = Math.cos(k * dx);
  const stepImaginary = -Math.sin(k * dx);
  let phaseReal = Math.cos(k * x0);
  let phaseImaginary = -Math.sin(k * x0);
  let sumReal = 0;
  let sumImaginary = 0;
  for (let j = 0; j < n; j++) {
    const weight = j === 0 || j === n - 1 ? 0.5 * defined(psi[j]) : defined(psi[j]);
    sumReal += weight * phaseReal;
    sumImaginary += weight * phaseImaginary;
    const nextReal = phaseReal * stepReal - phaseImaginary * stepImaginary;
    phaseImaginary = phaseReal * stepImaginary + phaseImaginary * stepReal;
    phaseReal = nextReal;
  }
  return (sumReal * sumReal + sumImaginary * sumImaginary) * dx * dx;
}

/**
 * |∫ψ e^(−ikx) dx|² for ψ taken as linear between grid points, integrated exactly. A graded grid is coarse where ψ
 * varies slowly, so e^(−ikx) can turn many times within one cell, which the trapezoidal rule cannot follow.
 *
 * Integrating by parts twice leaves the changes of slope Δsⱼ at the grid points: ∫ψ e^(−ikx) dx = −k⁻² Σ Δsⱼ e^(−ikxⱼ),
 * for ψ = 0 at both ends of the grid.
 */
function integratePiecewiseLinear(xGrid: readonly number[], psi: readonly number[], k: number): number {
  let sumReal = 0;
  let sumImaginary = 0;
  if (Math.abs(k) * (defined(xGrid[xGrid.length - 1]) - defined(xGrid[0])) < 0.1) {
    // k ≈ 0: e^(−ikx) is nearly constant, and the form below would be 0/0
    for (let j = 1; j < psi.length - 1; j++) {
      const weight = (defined(psi[j]) * (defined(xGrid[j + 1]) - defined(xGrid[j - 1]))) / 2;
      sumReal += weight * Math.cos(k * defined(xGrid[j]));
      sumImaginary -= weight * Math.sin(k * defined(xGrid[j]));
    }
    return sumReal * sumReal + sumImaginary * sumImaginary;
  }
  let slopeBefore = 0;
  for (let j = 0; j < psi.length; j++) {
    const x = defined(xGrid[j]);
    const slopeAfter = j < psi.length - 1 ? (defined(psi[j + 1]) - defined(psi[j])) / (defined(xGrid[j + 1]) - x) : 0;
    const change = slopeAfter - slopeBefore;
    sumReal += change * Math.cos(k * x);
    sumImaginary -= change * Math.sin(k * x);
    slopeBefore = slopeAfter;
  }
  return (sumReal * sumReal + sumImaginary * sumImaginary) / k ** 4;
}
