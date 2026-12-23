/**
 * Analytical solution for the finite triangular potential well.
 *
 * V(x) = height + offset    for x < 0
 * V(x) = offset             at x = 0
 * V(x) = offset + (height/width) * x    for 0 < x < width
 * V(x) = height + offset    for x > width
 *
 * This creates a triangular well with minimum at x = 0.
 * The solution involves Airy functions Ai(z) and Bi(z).
 *
 * Bound states exist when: offset < E < height + offset
 *
 * REFERENCES:
 * - Griffiths, D. J., & Schroeter, D. F. (2018). "Introduction to Quantum Mechanics" (3rd ed.).
 *   Cambridge University Press. Problem 2.44, pp. 89-90.
 *   https://doi.org/10.1017/9781316995433
 *   Triangular well using Airy function solutions.
 *
 * - Landau, L. D., & Lifshitz, E. M. (1977). "Quantum Mechanics: Non-Relativistic Theory" (3rd ed.).
 *   Pergamon Press. Section 25, pp. 78-81.
 *   Quasi-classical approximation for linear potential.
 *
 * - Miller, S. C., & Good, R. H. (1953). "A WKB-Type Approximation to the Schrödinger Equation"
 *   Physical Review, 91(1), 174-179.
 *   https://doi.org/10.1103/PhysRev.91.174
 *   Connection formulas at linear turning points.
 *
 * - Vallée, O., & Soares, M. (2004). "Airy Functions and Applications to Physics".
 *   Imperial College Press. Chapter 5, pp. 115-145.
 *   https://doi.org/10.1142/p345
 *   Comprehensive treatment of Airy functions in quantum mechanics.
 *
 * - Abramowitz, M., & Stegun, I. A. (1964). "Handbook of Mathematical Functions".
 *   National Bureau of Standards. Section 10.4, pp. 446-452.
 *   https://doi.org/10.1119/1.15378
 *   Properties and zeros of Airy functions.
 *
 * SOLUTION USING AIRY FUNCTIONS:
 * For linear potential V(x) = F·x + V₀, the Schrödinger equation becomes:
 *   ψ''(x) + (2m/ℏ²)[E - F·x - V₀]ψ(x) = 0
 * This is the Airy equation with solution:
 *   ψ(x) = A·Ai(α(x - x₀)) + B·Bi(α(x - x₀))
 * where α = (2mF/ℏ²)^(1/3), x₀ = (E - V₀)/F is the classical turning point
 *
 * TRANSCENDENTAL EQUATION (from boundary matching):
 * Boundary conditions at x=0 and x=width lead to a transcendental equation
 * that determines allowed energies. Must be solved numerically.
 */

import { defined } from "../../utils/defined.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { calculateAiryAlpha, refineBisection } from "./airy-utilities.ts";
import { airy } from "./math-utilities.ts";

/** Energies sampled between the floor and the barrier top to bracket the bound states. */
const NUM_SEARCH_POINTS = 1000;

/** Relative precision (of the well depth) to which each energy is refined. */
const ENERGY_RELATIVE_TOLERANCE = 1e-14;

/**
 * Class-based implementation of triangular potential analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class TriangularPotentialSolution extends AnalyticalSolution {
  private readonly height: number;
  private readonly width: number;
  private readonly offset: number;

  constructor(height: number, width: number, offset: number, mass: number) {
    super(mass);
    this.height = height;
    this.width = width;
    this.offset = offset;
  }

  protected override createEigenstates(numStates: number): Eigenstate[] {
    // Bound energies lie strictly between the floor of the ramp and the barrier top
    const margin = 1e-6 * this.height;
    const energyMin = this.offset + margin;
    const energyMax = this.offset + this.height - margin;
    const step = (energyMax - energyMin) / NUM_SEARCH_POINTS;
    const mismatch = (energy: number): number => this.match(energy).mismatch;

    const states: Eigenstate[] = [];
    let previous = mismatch(energyMin);
    for (let i = 1; i <= NUM_SEARCH_POINTS && states.length < numStates; i++) {
      const upper = energyMin + i * step;
      const current = mismatch(upper);
      if (previous * current < 0) {
        const tolerance = ENERGY_RELATIVE_TOLERANCE * this.height;
        const energy = defined(refineBisection(mismatch, upper - step, upper, tolerance, 100));
        states.push({ energy, wavefunction: this.createWavefunction(energy, states.length) });
      }
      previous = current;
    }
    return states;
  }

  /**
   * On the ramp, ψ ∝ y(z) = Ai(z) − r Bi(z) with z = α(x − x₀) and x₀ = (E − offset)/F. The ratio r is fixed by
   * joining y to e^(−κx) at the right edge, where Bi grows: matching there keeps y accurate on the whole ramp.
   * The energy is an eigenvalue when y also joins e^(κx) at x = 0, i.e. when κ y − α y′ vanishes there.
   */
  private match(energy: number): { alpha: number; kappa: number; z0: number; zW: number; r: number; mismatch: number } {
    const slope = this.height / this.width;
    const alpha = calculateAiryAlpha(this.mass, slope);
    const kappa = Math.sqrt(2 * this.mass * (this.offset + this.height - energy)) / QuantumConstants.HBAR;
    const z0 = (-alpha * (energy - this.offset)) / slope;
    const zW = z0 + alpha * this.width;
    const right = airy(zW);
    const r = (kappa * right.ai + alpha * right.aiPrime) / (kappa * right.bi + alpha * right.biPrime);
    const left = airy(z0);
    const mismatch = kappa * (left.ai - r * left.bi) - alpha * (left.aiPrime - r * left.biPrime);
    return { alpha, kappa, z0, zW, r, mismatch };
  }

  private createWavefunction(energy: number, n: number): (x: number) => number {
    const { alpha, kappa, z0, zW, r } = this.match(energy);
    const ramp = (z: number): { y: number; yPrime: number } => {
      const { ai, bi, aiPrime, biPrime } = airy(z);
      return { y: ai - r * bi, yPrime: aiPrime - r * biPrime };
    };
    const atLeft = ramp(z0);
    const atRight = ramp(zW);

    // y″ = zy gives ∫y² dz = zy² − y′², and each exponential tail contributes y²/(2κ)
    const integral =
      (zW * atRight.y ** 2 - atRight.yPrime ** 2 - z0 * atLeft.y ** 2 + atLeft.yPrime ** 2) / alpha +
      (atLeft.y ** 2 + atRight.y ** 2) / (2 * kappa);

    // y > 0 in the outermost lobe, the largest one. The sim's convention makes that lobe alternate in sign with n.
    const scale = (n % 2 === 0 ? 1 : -1) / Math.sqrt(integral);

    return (x) => {
      if (x < 0) {
        return scale * atLeft.y * Math.exp(kappa * x);
      }
      if (x <= this.width) {
        return scale * ramp(z0 + alpha * x).y;
      }
      return scale * atRight.y * Math.exp(-kappa * (x - this.width));
    };
  }

  createPotential(): PotentialFunction {
    return createTriangularPotential(this.height, this.width, this.offset);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateTriangularPotentialTurningPoints(this.height, this.width, this.offset, energy)];
  }
}

/**
 * Analytical solution for the finite triangular potential well.
 *
 * @param height - Height of the potential barrier (Joules)
 * @param width - Width of the triangular region (meters)
 * @param offset - Energy offset/minimum of the well (Joules)
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with energies and wavefunctions
 */
export function solveTriangularPotential(
  height: number,
  width: number,
  offset: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new TriangularPotentialSolution(height, width, offset, mass).solve(numStates, gridConfig);
}

/**
 * Create the potential function for a finite triangular potential well.
 * V(x) = height + offset for x < 0
 * V(x) = offset + (height/width) * x for 0 ≤ x ≤ width
 * V(x) = height + offset for x > width
 *
 * @param height - Height of the potential barrier (Joules)
 * @param width - Width of the triangular region (meters)
 * @param offset - Energy offset/minimum of the well (Joules)
 * @returns Potential function V(x) in Joules
 */
function createTriangularPotential(height: number, width: number, offset: number): (x: number) => number {
  const F = height / width;
  const V0 = height + offset;

  return (x: number) => {
    if (x < 0) {
      return V0;
    } else if (x <= width) {
      return offset + F * x;
    } else {
      return V0;
    }
  };
}

/**
 * Calculate the classical turning points for a finite triangular potential well.
 * Left turning point is at x = 0, right turning point is where E = offset + F*x
 *
 * @param height - Height of the potential barrier (Joules)
 * @param width - Width of the triangular region (meters)
 * @param offset - Energy offset/minimum of the well (Joules)
 * @param energy - Energy of the particle in Joules
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateTriangularPotentialTurningPoints(
  height: number,
  width: number,
  offset: number,
  energy: number,
): { left: number; right: number } {
  const F = height / width;

  // Left turning point is at x = 0 (start of linear region)
  const left = 0;

  // Right turning point where E = offset + F*x => x = (E - offset)/F
  const right = Math.min((energy - offset) / F, width);

  return { left, right };
}
