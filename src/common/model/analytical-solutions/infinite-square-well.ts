/**
 * Analytical solution for an infinite square well (particle in a box).
 * V(x) = 0 for -L/2 < x < L/2, V(x) = ∞ otherwise
 * The well is centered at x=0.
 *
 * REFERENCES:
 * - Griffiths, D. J., & Schroeter, D. F. (2018). "Introduction to Quantum Mechanics" (3rd ed.).
 *   Cambridge University Press. Section 2.2, pp. 31-39.
 *   https://doi.org/10.1017/9781316995433
 *
 * - Liboff, R. L. (2003). "Introductory Quantum Mechanics" (4th ed.).
 *   Addison-Wesley. Section 4.2, pp. 138-145.
 *
 * - Original formulation: Schrödinger, E. (1926). "Quantisierung als Eigenwertproblem"
 *   (Quantization as an Eigenvalue Problem). Annalen der Physik, 384(4), 361-376.
 *   https://doi.org/10.1002/andp.19263840404
 *
 * ENERGY EIGENVALUES:
 *   E_n = (n² π² ℏ²) / (2 m L²),  n = 1, 2, 3, ...
 *
 * WAVEFUNCTIONS:
 *   ψ_n(x) = √(2/L) sin(nπ(x + L/2)/L),  -L/2 ≤ x ≤ L/2
 *   ψ_n(x) = 0,  |x| > L/2
 */

import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";

/**
 * Create the potential function for an infinite square well.
 * V(x) = 0 for -L/2 < x < L/2, V(x) = ∞ otherwise
 *
 * @param wellWidth - Width of the well (L) in meters
 * @returns Potential function V(x) in Joules
 */
function createInfiniteWellPotential(wellWidth: number): PotentialFunction {
  const halfWidth = wellWidth / 2;
  return (x: number) => {
    if (x >= -halfWidth && x <= halfWidth) {
      return 0;
    } else {
      return 1e100; // Very large value to approximate infinity
    }
  };
}

/**
 * Calculate classical probability density for an infinite square well.
 * For a particle in a box with constant potential inside, the classical velocity
 * is constant, so the probability density is uniform: P(x) = 1/L for |x| < L/2
 *
 * This is one of the cases where the renormalization can be computed analytically.
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param energy - Energy of the particle in Joules (unused for infinite well)
 * @param mass - Particle mass in kg (unused for infinite well)
 * @param xGrid - Array of x positions in meters
 * @returns Array of normalized classical probability density values (in 1/meters)
 */
function calculateInfiniteWellClassicalProbability(
  wellWidth: number,
  _energy: number,
  _mass: number,
  xGrid: number[],
): number[] {
  const halfWidth = wellWidth / 2;
  const probability: number[] = [];

  // Classical probability is uniform inside the well: P(x) = 1/L
  // This is already normalized: ∫P(x)dx = 1
  const uniformProbability = 1 / wellWidth;

  for (const x of xGrid) {
    if (x >= -halfWidth && x <= halfWidth) {
      probability.push(uniformProbability);
    } else {
      probability.push(0);
    }
  }

  return probability;
}

/**
 * Calculate the classical turning points for an infinite square well.
 * For an infinite well, the turning points are always at the walls: x = ±L/2
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param _energy - Energy of the particle in Joules (unused for infinite well)
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateInfiniteWellTurningPoints(wellWidth: number, _energy: number): { left: number; right: number } {
  const halfWidth = wellWidth / 2;
  return {
    left: -halfWidth,
    right: halfWidth,
  };
}

/**
 * Class-based implementation of infinite square well analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class InfiniteSquareWellSolution extends AnalyticalSolution {
  private readonly wellWidth: number;

  constructor(wellWidth: number, mass: number) {
    super(mass);
    this.wellWidth = wellWidth;
  }

  protected override hasInfiniteSpectrum(): boolean {
    return true;
  }

  /** E_n = n²π²ℏ²/(2mL²) and ψ_n(x) = √(2/L) sin(nπ(x + L/2)/L) for n = 1, 2, 3, … */
  protected override createEigenstates(numStates: number): Eigenstate[] {
    const L = this.wellWidth;
    const halfWidth = L / 2;
    const normalization = Math.sqrt(2 / L);
    return Array.from({ length: numStates }, (_, index) => {
      const k = ((index + 1) * Math.PI) / L;
      return {
        energy: (k * k * QuantumConstants.HBAR * QuantumConstants.HBAR) / (2 * this.mass),
        wavefunction: (x) => (Math.abs(x) <= halfWidth ? normalization * Math.sin(k * (x + halfWidth)) : 0),
      };
    });
  }

  createPotential(): PotentialFunction {
    return createInfiniteWellPotential(this.wellWidth);
  }

  override calculateClassicalProbability(energy: number, mass: number, xGrid: number[]): number[] {
    return calculateInfiniteWellClassicalProbability(this.wellWidth, energy, mass, xGrid);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateInfiniteWellTurningPoints(this.wellWidth, energy)];
  }
}

/**
 * Analytical solution for an infinite square well (particle in a box), centered at x = 0.
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solveInfiniteWell(
  wellWidth: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new InfiniteSquareWellSolution(wellWidth, mass).solve(numStates, gridConfig);
}
