/**
 * Analytical solution for the Morse potential.
 * V(x) = D_e * (1 - exp(-(x - x_e)/a))^2
 *
 * The Morse potential describes molecular vibrations more accurately than the harmonic oscillator
 * by including anharmonic effects and bond dissociation.
 *
 * REFERENCES:
 * - Morse, P. M. (1929). "Diatomic Molecules According to the Wave Mechanics. II. Vibrational Levels".
 *   Physical Review, 34(1), 57-64.
 *   https://doi.org/10.1103/PhysRev.34.57
 *   ORIGINAL PAPER: Introduced the Morse potential and derived exact solutions.
 *
 * - Flügge, S. (1999). "Practical Quantum Mechanics". Springer.
 *   Problem 38, pp. 94-95. https://doi.org/10.1007/978-3-642-61995-3
 *   Detailed solution procedure using associated Laguerre polynomials.
 *
 * - Cooper, I. L. (1993). "An Accurate Analytic Solution of the Morse Oscillator Problem".
 *   Journal of Chemical Education, 70(11), 887.
 *   https://doi.org/10.1021/ed070p887
 *   Pedagogical treatment with explicit wavefunctions.
 *
 * - Dahl, J. P., & Springborg, M. (1988). "The Morse oscillator in position space, momentum space,
 *   and phase space". Journal of Chemical Physics, 88(7), 4535-4547.
 *   https://doi.org/10.1063/1.453761
 *   Complete phase-space analysis of Morse oscillator.
 *
 * ENERGY EIGENVALUES:
 *   E_n = ℏω(n + 1/2) - (ℏω)²(n + 1/2)²/(4D_e) - D_e,  n = 0, 1, 2, ..., n_max
 *   where ω = (1/a)√(2D_e/m) and n_max = floor(a√(2mD_e)/ℏ - 1/2)
 *
 * WAVEFUNCTIONS:
 *   ψ_n(z) = N_n · z^(λ-n-1/2) · exp(-z/2) · L_n^(2λ-2n-1)(z)
 *   where z = 2λ exp(-(x-x_e)/a), λ = a√(2mD_e)/ℏ
 */

import { NoBoundStatesError } from "../NoBoundStatesError.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { createLogAssociatedLaguerre, logGamma } from "./math-utilities.ts";

/**
 * Class-based implementation of Morse potential analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class MorsePotentialSolution extends AnalyticalSolution {
  private readonly dissociationEnergy: number;
  private readonly wellWidth: number;
  private readonly equilibriumPosition: number;

  constructor(dissociationEnergy: number, wellWidth: number, equilibriumPosition: number, mass: number) {
    super(mass);
    this.dissociationEnergy = dissociationEnergy;
    this.wellWidth = wellWidth;
    this.equilibriumPosition = equilibriumPosition;
  }

  protected override createEigenstates(numStates: number): Eigenstate[] {
    const { HBAR } = QuantumConstants;
    const De = this.dissociationEnergy;
    const a = this.wellWidth;
    const lambda = (a * Math.sqrt(2 * this.mass * De)) / HBAR;

    // Bound states are n = 0, 1, … with s = λ − n − 1/2 > 0 (s = 0 would sit exactly at the dissociation limit)
    const count = Math.min(numStates, Math.ceil(lambda - 0.5 - 1e-9));
    if (count <= 0) {
      throw new NoBoundStatesError("Morse potential too shallow to support bound states");
    }

    return Array.from({ length: count }, (_, n) => {
      const s = lambda - n - 0.5;
      return {
        // E_n = −(ℏ²/2ma²)(λ − n − 1/2)², the same as ℏω(n + 1/2) − (ℏω)²(n + 1/2)²/(4D_e) − D_e
        energy: (-De * s * s) / (lambda * lambda),
        wavefunction: createMorseWavefunction(n, lambda, a, this.equilibriumPosition),
      };
    });
  }

  createPotential(): PotentialFunction {
    return createMorsePotential(this.dissociationEnergy, this.wellWidth, this.equilibriumPosition);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [
      calculateMorsePotentialTurningPoints(this.dissociationEnergy, this.wellWidth, this.equilibriumPosition, energy),
    ];
  }
}

/**
 * ψ_n(x) = N_n z^s · exp(-z/2) · L_n^(2s)(z) with s = λ − n − 1/2 and z = 2λ exp(-(x − x_e)/a), evaluated in log
 * space: λ grows as √m, so for heavy particles z^s overflows while exp(-z/2) underflows (∞ · 0 = NaN).
 *
 * With dx = −a dz/z, ∫ψ² dx = N² a ∫ z^(2s−1) e^(−z) [L_n^(2s)(z)]² dz = N² a Γ(n + 2s + 1)/(n! 2s), which gives N_n.
 */
function createMorseWavefunction(n: number, lambda: number, a: number, xe: number): (x: number) => number {
  const s = lambda - n - 0.5;
  const logNormalization = (Math.log((2 * s) / a) + logGamma(n + 1) - logGamma(n + 2 * s + 1)) / 2;

  const laguerre = createLogAssociatedLaguerre(n, 2 * s);

  // The left turning point of every state has z < 4λ. Far beyond it ψ underflows, and so would the recurrence.
  const maxZ = 8 * lambda + 3000;

  return (x) => {
    const logZ = Math.log(2 * lambda) - (x - xe) / a;
    const z = Math.exp(logZ);
    if (z > maxZ) {
      return 0;
    }
    const { sign, logAbs } = laguerre(z);
    return sign * Math.exp(logNormalization + s * logZ - z / 2 + logAbs);
  };
}

/**
 * Analytical solution for the Morse potential.
 * V(x) = D_e * (1 - exp(-(x - x_e)/a))^2 - D_e
 *
 * @param dissociationEnergy - Dissociation energy D_e in Joules
 * @param wellWidth - Width parameter a in meters
 * @param equilibriumPosition - Equilibrium position x_e in meters
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solveMorsePotential(
  dissociationEnergy: number,
  wellWidth: number,
  equilibriumPosition: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new MorsePotentialSolution(dissociationEnergy, wellWidth, equilibriumPosition, mass).solve(
    numStates,
    gridConfig,
  );
}

/**
 * Create the potential function for a Morse potential.
 * V(x) = D_e * (1 - exp(-(x - x_e)/a))^2 - D_e
 *
 * @param dissociationEnergy - Dissociation energy D_e in Joules
 * @param wellWidth - Width parameter a in meters
 * @param equilibriumPosition - Equilibrium position x_e in meters
 * @returns Potential function V(x) in Joules
 */
function createMorsePotential(
  dissociationEnergy: number,
  wellWidth: number,
  equilibriumPosition: number,
): (x: number) => number {
  const De = dissociationEnergy;
  const a = wellWidth;
  const xe = equilibriumPosition;

  return (x: number) => {
    const exponent = Math.exp(-(x - xe) / a);
    return De * (1 - exponent) ** 2 - De;
  };
}

/**
 * Calculate the classical turning points for a Morse potential.
 * Solve E = D_e * (1 - exp(-(x - x_e)/a))^2 - D_e for x
 *
 * @param dissociationEnergy - Dissociation energy D_e in Joules
 * @param wellWidth - Width parameter a in meters
 * @param equilibriumPosition - Equilibrium position x_e in meters
 * @param energy - Energy of the particle in Joules
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateMorsePotentialTurningPoints(
  dissociationEnergy: number,
  wellWidth: number,
  equilibriumPosition: number,
  energy: number,
): { left: number; right: number } {
  const De = dissociationEnergy;
  const a = wellWidth;
  const xe = equilibriumPosition;

  // Solve: E = De * (1 - exp(-(x - xe)/a))^2 - De
  // => (E + De) / De = (1 - exp(-(x - xe)/a))^2
  // => sqrt((E + De) / De) = |1 - exp(-(x - xe)/a)|
  // => 1 - exp(-(x - xe)/a) = ±sqrt((E + De) / De)

  const ratio = Math.sqrt((energy + De) / De);

  // Two solutions:
  // exp(-(x - xe)/a) = 1 - ratio  (right turning point, x > xe)
  // exp(-(x - xe)/a) = 1 + ratio  (left turning point, x < xe)

  const left = xe + a * Math.log(1 / (1 + ratio));
  const right = xe + a * Math.log(1 / (1 - ratio));

  return { left, right };
}
