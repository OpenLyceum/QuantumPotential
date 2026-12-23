/**
 * Analytical solution for a quantum harmonic oscillator.
 * V(x) = (1/2) * k * x^2 = (1/2) * m * ω^2 * x^2
 *
 * REFERENCES:
 * - Griffiths, D. J., & Schroeter, D. F. (2018). "Introduction to Quantum Mechanics" (3rd ed.).
 *   Cambridge University Press. Section 2.3, pp. 40-55.
 *   https://doi.org/10.1017/9781316995433
 *   Complete derivation using operator methods and Hermite polynomials.
 *
 * - Shankar, R. (1994). "Principles of Quantum Mechanics" (2nd ed.). Springer.
 *   Section 7.3, pp. 164-182. https://doi.org/10.1007/978-1-4757-0576-8
 *   Algebraic method using ladder operators.
 *
 * - Dirac, P. A. M. (1927). "The Quantum Theory of the Emission and Absorption of Radiation".
 *   Proceedings of the Royal Society A, 114(767), 243-265.
 *   https://doi.org/10.1098/rspa.1927.0039
 *   Introduction of creation and annihilation operators.
 *
 * - Abramowitz, M., & Stegun, I. A. (1964). "Handbook of Mathematical Functions".
 *   National Bureau of Standards. Section 22, pp. 773-802.
 *   https://doi.org/10.1119/1.15378
 *   Properties of Hermite polynomials used in wavefunctions.
 *
 * ENERGY EIGENVALUES:
 *   E_n = ℏω(n + 1/2),  n = 0, 1, 2, ...
 *   where ω = √(k/m)
 *
 * WAVEFUNCTIONS:
 *   ψ_n(x) = (1/√(2^n n!)) · (mω/πℏ)^(1/4) · exp(-mωx²/(2ℏ)) · H_n(√(mω/ℏ) x)
 *   where H_n are the Hermite polynomials
 */

import { defined } from "../../utils/defined.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { hermiteFunctions } from "./math-utilities.ts";

/**
 * Create the potential function for a harmonic oscillator.
 * V(x) = (1/2) * k * x^2
 *
 * @param springConstant - Spring constant k in N/m
 * @returns Potential function V(x) in Joules
 */
function createHarmonicOscillatorPotential(springConstant: number): PotentialFunction {
  return (x: number) => {
    return 0.5 * springConstant * x * x;
  };
}

/**
 * Calculate the classical turning points for a harmonic oscillator.
 * Turning points occur where E = V(x) = (1/2)kx², so x = ±√(2E/k)
 *
 * @param springConstant - Spring constant k in N/m
 * @param energy - Energy of the particle in Joules
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateHarmonicOscillatorTurningPoints(
  springConstant: number,
  energy: number,
): { left: number; right: number } {
  // E = (1/2)kx² => x = ±√(2E/k)
  const amplitude = Math.sqrt((2 * energy) / springConstant);

  return {
    left: -amplitude,
    right: amplitude,
  };
}

/**
 * Class-based implementation of harmonic oscillator analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class HarmonicOscillatorSolution extends AnalyticalSolution {
  private readonly springConstant: number;

  constructor(springConstant: number, mass: number) {
    super(mass);
    this.springConstant = springConstant;
  }

  protected override hasInfiniteSpectrum(): boolean {
    return true;
  }

  /** Inverse length α = √(mω/ℏ) that makes x dimensionless, ξ = αx */
  private getAlpha(): number {
    const omega = Math.sqrt(this.springConstant / this.mass);
    return Math.sqrt((this.mass * omega) / QuantumConstants.HBAR);
  }

  /** E_n = ℏω(n + 1/2) and ψ_n(x) = √α φ_n(αx), with φ_n the normalized Hermite function */
  protected override createEigenstates(numStates: number): Eigenstate[] {
    const omega = Math.sqrt(this.springConstant / this.mass);
    const alpha = this.getAlpha();
    return Array.from({ length: numStates }, (_, n) => ({
      energy: QuantumConstants.HBAR * omega * (n + 0.5),
      wavefunction: (x) => Math.sqrt(alpha) * defined(hermiteFunctions(n + 1, alpha * x)[n]),
    }));
  }

  /** One Hermite recurrence per position gives every state. */
  protected override sampleEigenstates(states: readonly Eigenstate[], xGrid: readonly number[]): number[][] {
    const alpha = this.getAlpha();
    const wavefunctions: number[][] = states.map(() => []);
    for (const x of xGrid) {
      const phi = hermiteFunctions(states.length, alpha * x);
      wavefunctions.forEach((wavefunction, n) => {
        wavefunction.push(Math.sqrt(alpha) * defined(phi[n]));
      });
    }
    return wavefunctions;
  }

  createPotential(): PotentialFunction {
    return createHarmonicOscillatorPotential(this.springConstant);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateHarmonicOscillatorTurningPoints(this.springConstant, energy)];
  }
}

/**
 * Analytical solution for a quantum harmonic oscillator.
 * V(x) = (1/2) * k * x^2 = (1/2) * m * ω^2 * x^2
 *
 * @param springConstant - Spring constant k in N/m
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solveHarmonicOscillator(
  springConstant: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new HarmonicOscillatorSolution(springConstant, mass).solve(numStates, gridConfig);
}

/**
 * Calculate coherent state coefficients for harmonic oscillator.
 * Coherent states are eigenstates of the annihilation operator and represent
 * the most classical-like quantum states (Glauber states).
 *
 * For a real displacement x₀, the coherent state is:
 * |α⟩ = e^(-α²/2) Σ (α^n/√n!) |n⟩
 * where α = √(mω/2ℏ) * x₀
 *
 * All coefficients are positive for real α (pure displacement, no momentum).
 *
 * @param displacement - Displacement from equilibrium in meters
 * @param springConstant - Spring constant k in N/m
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy eigenstates to include
 * @returns Object with amplitudes and phases arrays
 */
export function calculateCoherentStateCoefficients(
  displacement: number,
  springConstant: number,
  mass: number,
  numStates: number,
): { amplitudes: number[]; phases: number[] } {
  const { HBAR } = QuantumConstants;
  const omega = Math.sqrt(springConstant / mass);

  // Calculate α = √(mω/2ℏ) * x₀
  const alpha = Math.sqrt((mass * omega) / (2 * HBAR)) * displacement;

  // Coefficients c_n = e^(−α²/2) α^n / √n!, computed in log space: for large α or n the direct form
  // overflows (α^n, n!) or underflows (the prefactor) to ∞/∞ = NaN. The common prefactor cancels in
  // the normalization, so only log|c_n| = n ln|α| − ½ ln n! is needed, shifted by its maximum.
  const logAbsAlpha = Math.log(Math.abs(alpha));
  const logMagnitudes: number[] = [];
  let logFactorial = 0;
  for (let n = 0; n < numStates; n++) {
    if (n > 0) {
      logFactorial += Math.log(n);
    }
    logMagnitudes.push(alpha === 0 ? (n === 0 ? 0 : -Infinity) : n * logAbsAlpha - logFactorial / 2);
  }
  const maxLog = Math.max(...logMagnitudes);
  const amplitudes = logMagnitudes.map((logMagnitude, n) => {
    const sign = alpha < 0 && n % 2 === 1 ? -1 : 1;
    return sign * Math.exp(logMagnitude - maxLog);
  });

  // Normalize over the states kept (the truncated Poisson distribution)
  const norm = Math.sqrt(amplitudes.reduce((sum, a) => sum + a * a, 0));
  for (let i = 0; i < amplitudes.length; i++) {
    amplitudes[i] = defined(amplitudes[i]) / norm;
  }

  // All phases are zero for a real coherent state (pure displacement)
  const phases = new Array(numStates).fill(0);

  return { amplitudes, phases };
}
