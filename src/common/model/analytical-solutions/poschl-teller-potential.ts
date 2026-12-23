/**
 * Analytical solution for the Pöschl-Teller potential.
 * V(x) = -V_0 / cosh²(x/a)
 *
 * This potential is useful for modeling quantum wells and has exact solutions.
 *
 * REFERENCES:
 * - Pöschl, G., & Teller, E. (1933). "Bemerkungen zur Quantenmechanik des anharmonischen Oszillators"
 *   Zeitschrift für Physik, 83(3-4), 143-151.
 *   https://doi.org/10.1007/BF01331132
 *   ORIGINAL PAPER: Introduced this potential and its exact solutions.
 *
 * - Flügge, S. (1999). "Practical Quantum Mechanics". Springer.
 *   Problem 39, pp. 95-97. https://doi.org/10.1007/978-3-642-61995-3
 *   Detailed solution using Jacobi polynomials.
 *
 * - Cooper, F., Khare, A., & Sukhatme, U. (1995). "Supersymmetry and quantum mechanics"
 *   Physics Reports, 251(5-6), 267-385.
 *   https://doi.org/10.1016/0370-1573(94)00080-M
 *   Section 3.2, pp. 281-283: Pöschl-Teller as a shape-invariant potential.
 *
 * - Natanzon, G. A. (1979). "General properties of potentials for which the Schrödinger equation
 *   can be solved by means of hypergeometric functions". Theoretical and Mathematical Physics, 38(2), 146-153.
 *   https://doi.org/10.1007/BF01016836
 *   Classification of exactly solvable potentials including Pöschl-Teller.
 *
 * ENERGY EIGENVALUES:
 *   E_n = -V_0 [(s - n)/λ]²,  n = 0, 1, 2, ... < s
 *   where λ = a√(2mV_0)/ℏ and s(s + 1) = λ²
 *
 * WAVEFUNCTIONS:
 *   ψ_n(x) = N_n · sech^α(x/a) · P_n^(α,α)(tanh(x/a))
 *   where α = s - n and P_n^(α,α) are Jacobi polynomials
 */

import { NoBoundStatesError } from "../NoBoundStatesError.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { createJacobiWavefunction } from "./jacobi-states.ts";

/**
 * The Pöschl-Teller index s, defined by s(s + 1) = λ² with λ = a√(2mV₀)/ℏ. Energies are
 * E_n = -(ℏ²/2ma²)(s - n)² and ψ_n ∝ sech^(s-n)(x/a) · P_n^(s-n, s-n)(tanh(x/a)).
 * (s ≈ λ - ½ only for deep wells; using that approximation put shallow-well energies off by several %.)
 */
function poschlTellerS(lambda: number): number {
  return (Math.sqrt(1 + 4 * lambda * lambda) - 1) / 2;
}

/**
 * Class-based implementation of Pöschl-Teller potential analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class PoschlTellerPotentialSolution extends AnalyticalSolution {
  private readonly potentialDepth: number;
  private readonly wellWidth: number;

  constructor(potentialDepth: number, wellWidth: number, mass: number) {
    super(mass);
    this.potentialDepth = potentialDepth;
    this.wellWidth = wellWidth;
  }

  protected override createEigenstates(numStates: number): Eigenstate[] {
    const V0 = this.potentialDepth;
    const a = this.wellWidth;
    const lambda = (a * Math.sqrt(2 * this.mass * V0)) / QuantumConstants.HBAR;
    const s = poschlTellerS(lambda);

    // Bound states are n = 0, 1, … with n < s (n = s would sit exactly at E = 0, which is not bound;
    // the tolerance keeps round-off in s from admitting that state when s is an integer)
    const count = Math.min(numStates, Math.ceil(s - 1e-9));
    if (count <= 0) {
      throw new NoBoundStatesError("Pöschl-Teller potential too shallow to support bound states");
    }

    return Array.from({ length: count }, (_, n) => {
      const alpha = s - n;
      return {
        energy: (-V0 * alpha * alpha) / (lambda * lambda),
        wavefunction: createJacobiWavefunction(n, alpha, alpha, a),
      };
    });
  }

  createPotential(): PotentialFunction {
    return createPoschlTellerPotential(this.potentialDepth, this.wellWidth);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculatePoschlTellerTurningPoints(this.potentialDepth, this.wellWidth, energy)];
  }
}

/**
 * Analytical solution for the Pöschl-Teller potential.
 * V(x) = -V_0 / cosh²(x/a)
 *
 * @param potentialDepth - Potential depth V_0 in Joules (positive value)
 * @param wellWidth - Width parameter a in meters
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solvePoschlTellerPotential(
  potentialDepth: number,
  wellWidth: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new PoschlTellerPotentialSolution(potentialDepth, wellWidth, mass).solve(numStates, gridConfig);
}

/**
 * Create the potential function for a Pöschl-Teller potential.
 * V(x) = -V_0 / cosh²(x/a)
 *
 * @param potentialDepth - Potential depth V_0 in Joules (positive value)
 * @param wellWidth - Width parameter a in meters
 * @returns Potential function V(x) in Joules
 */
function createPoschlTellerPotential(potentialDepth: number, wellWidth: number): (x: number) => number {
  const V0 = potentialDepth;
  const a = wellWidth;

  return (x: number) => {
    const coshVal = Math.cosh(x / a);
    return -V0 / (coshVal * coshVal);
  };
}

/**
 * Calculate the classical turning points for a Pöschl-Teller potential.
 * Solve E = -V_0 / cosh²(x/a) for x
 *
 * @param potentialDepth - Potential depth V_0 in Joules (positive value)
 * @param wellWidth - Width parameter a in meters
 * @param energy - Energy of the particle in Joules
 * @returns Object with left and right turning point positions (in meters)
 */
function calculatePoschlTellerTurningPoints(
  potentialDepth: number,
  wellWidth: number,
  energy: number,
): { left: number; right: number } {
  const V0 = potentialDepth;
  const a = wellWidth;

  // Solve: E = -V0 / cosh²(x/a)
  // => cosh²(x/a) = -V0 / E
  // => cosh(x/a) = sqrt(-V0 / E)
  // => x/a = ±acosh(sqrt(-V0 / E))
  // => x = ±a * acosh(sqrt(-V0 / E))

  const ratio = Math.sqrt(-V0 / energy);
  const turning = a * Math.acosh(ratio);

  return {
    left: -turning,
    right: turning,
  };
}
