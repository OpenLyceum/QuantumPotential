/**
 * Analytical solution for the asymmetric triangle potential.
 * V(x) = ∞ for x < 0 (infinite wall)
 * V(x) = F·x for x ≥ 0 (linear increasing potential)
 *
 * This is the standard triangular well problem with an infinite wall at x=0.
 * The eigenvalues are related to the zeros of the Airy function Ai(z).
 *
 * REFERENCES:
 * - Griffiths, D. J., & Schroeter, D. F. (2018). "Introduction to Quantum Mechanics" (3rd ed.).
 *   Cambridge University Press. Problem 2.43, p. 89.
 *   https://doi.org/10.1017/9781316995433
 *   Linear potential with hard wall boundary condition.
 *
 * - Schiff, L. I. (1968). "Quantum Mechanics" (3rd ed.). McGraw-Hill.
 *   Problem 14, pp. 269-270.
 *   Exact solution using Airy functions.
 *
 * - Vallée, O., & Soares, M. (2004). "Airy Functions and Applications to Physics".
 *   Imperial College Press. Chapter 5, pp. 115-145.
 *   https://doi.org/10.1142/p345
 *   Comprehensive treatment of Airy functions in quantum mechanics.
 *
 * - Abramowitz, M., & Stegun, I. A. (1964). "Handbook of Mathematical Functions".
 *   National Bureau of Standards. Section 10.4, pp. 446-452; Table 10.13, p. 478.
 *   https://doi.org/10.1119/1.15378
 *   Zeros of Airy function Ai(z): z_n for n = 1, 2, 3, ...
 *
 *
 * ENERGY EIGENVALUES (exact):
 *   E_n = (ℏ²/2m)^(1/3) · F^(2/3) · |z_n|
 * where z_n is the n-th zero of the Airy function Ai(z) (all negative):
 *   z_1 ≈ -2.338107, z_2 ≈ -4.087949, z_3 ≈ -5.520560, ...
 *
 * WAVEFUNCTIONS (exact):
 *   ψ_n(x) = N_n · Ai(α(x - x_n))
 * where α = (2mF/ℏ²)^(1/3), x_n = E_n/F is the classical turning point,
 * and N_n is the normalization constant.
 *
 * Boundary condition: ψ(0) = 0 leads to Ai(-αx_n) = 0, giving αx_n = -z_n.
 */

import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { calculateAiryAlpha, calculateTriangularWellEnergy, getAiryZero } from "./airy-utilities.ts";
import { airy } from "./math-utilities.ts";

/**
 * Class-based implementation of asymmetric triangle potential analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class AsymmetricTrianglePotentialSolution extends AnalyticalSolution {
  private readonly slope: number;

  constructor(slope: number, mass: number) {
    super(mass);
    this.slope = slope;
  }

  protected override hasInfiniteSpectrum(): boolean {
    return true;
  }

  /** ψ_n(x) = N_n Ai(αx + z_n) for x ≥ 0. Since ∫Ai² dz = z Ai² − Ai′², N_n = √α / |Ai′(z_n)|. */
  protected override createEigenstates(numStates: number): Eigenstate[] {
    const alpha = calculateAiryAlpha(this.mass, this.slope);
    return Array.from({ length: numStates }, (_, n) => {
      const zero = getAiryZero(n);
      const normalization = Math.sqrt(alpha) / Math.abs(airy(zero).aiPrime);
      return {
        energy: calculateTriangularWellEnergy(zero, this.mass, this.slope),
        wavefunction: (x) => (x < 0 ? 0 : normalization * airy(alpha * x + zero).ai),
      };
    });
  }

  createPotential(): PotentialFunction {
    return createAsymmetricTrianglePotential(this.slope);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateAsymmetricTriangleTurningPoints(this.slope, energy)];
  }
}

/**
 * Analytical solution for the asymmetric triangle potential with infinite wall.
 *
 * @param slope - Slope parameter F in Joules/meter (field strength)
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solveAsymmetricTrianglePotential(
  slope: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new AsymmetricTrianglePotentialSolution(slope, mass).solve(numStates, gridConfig);
}

/**
 * Create the potential function for an asymmetric triangle potential.
 * V(x) = ∞ for x < 0 (infinite wall), V(x) = F·x for x ≥ 0
 *
 * @param slope - Slope parameter F in Joules/meter (field strength)
 * @returns Potential function V(x) in Joules
 */
function createAsymmetricTrianglePotential(slope: number): (x: number) => number {
  const F = slope;

  return (x: number) => {
    if (x < 0) {
      return 1e100; // Very large value to approximate infinity
    } else {
      return F * x;
    }
  };
}

/**
 * Calculate the classical turning points for an asymmetric triangle potential.
 * For this potential, there is one turning point at x = E/F (right side).
 * The left boundary is the infinite wall at x = 0.
 *
 * @param slope - Slope parameter F in Joules/meter (field strength)
 * @param energy - Energy of the particle in Joules
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateAsymmetricTriangleTurningPoints(slope: number, energy: number): { left: number; right: number } {
  const F = slope;

  // Classical turning point where E = F·x => x = E/F
  const turningPoint = energy / F;

  return {
    left: 0, // Infinite wall at x = 0
    right: turningPoint,
  };
}
