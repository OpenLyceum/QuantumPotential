/**
 * Analytical solution for the (hyperbolic) Rosen-Morse potential.
 * V(x) = -V_0 / cosh²(x/a) + V_1 * tanh(x/a)
 *
 * REFERENCES:
 * - Rosen, N., & Morse, P. M. (1932). "On the Vibrations of Polyatomic Molecules"
 *   Physical Review, 42(2), 210-217. https://doi.org/10.1103/PhysRev.42.210
 * - Cooper, F., Khare, A., & Sukhatme, U. (1995). "Supersymmetry and quantum mechanics"
 *   Physics Reports, 251(5-6), 267-385. Section 3.4 (Rosen-Morse II as a shape-invariant potential).
 *
 * With the energy unit ε₀ = ℏ²/(2ma²) and the dimensionless parameters
 *   s(s + 1) = V_0/ε₀      (well strength)
 *   v = V_1/ε₀             (tilt)
 * the bound states are, for n = 0, 1, … with κ_n = s − n,
 *   E_n = −ε₀ [κ_n² + v²/(4κ_n²)]
 *   ψ_n(x) = N_n (1 − y)^(α_n/2) (1 + y)^(β_n/2) P_n^(α_n, β_n)(y),   y = tanh(x/a)
 *   α_n = κ_n + v/(2κ_n)   (decay rate towards +∞, where V → +V_1)
 *   β_n = κ_n − v/(2κ_n)   (decay rate towards −∞, where V → −V_1)
 * A state is bound while both decay rates are positive, i.e. κ_n² > |v|/2.
 *
 * (An earlier version used E_n = −ε₀(√(λ² − μ²) − n − ½)² with ψ ∝ sech^s · exp(μ tanh); that is
 * not an eigenfunction of this potential and was off by up to ~150 % for shallow wells.)
 *
 * The Eckart potential used by the sim is this potential with mapped parameters plus a constant —
 * see eckart-potential.ts.
 */

import { NoBoundStatesError } from "../NoBoundStatesError.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { createJacobiWavefunction } from "./jacobi-states.ts";

/** Parameters of one Rosen-Morse problem, in the dimensionless form used by every formula here. */
type RosenMorseSpectrum = {
  energyUnit: number; // ε₀ = ℏ²/(2ma²) (J)
  s: number; // s(s + 1) = V_0/ε₀
  v: number; // V_1/ε₀
  numBound: number; // number of bound states
};

function rosenMorseSpectrum(
  potentialDepth: number,
  barrierHeight: number,
  wellWidth: number,
  mass: number,
): RosenMorseSpectrum {
  const a = wellWidth;
  const energyUnit = (QuantumConstants.HBAR * QuantumConstants.HBAR) / (2 * mass * a * a);
  const strength = Math.max(0, potentialDepth / energyUnit);
  const s = (Math.sqrt(1 + 4 * strength) - 1) / 2;
  const v = barrierHeight / energyUnit;

  let numBound = 0;
  while (numBound < s && (s - numBound) ** 2 > Math.abs(v) / 2) {
    numBound++;
  }
  return { energyUnit, s, v, numBound };
}

/**
 * Class-based implementation of the Rosen-Morse analytical solution.
 */
export class RosenMorsePotentialSolution extends AnalyticalSolution {
  private readonly potentialDepth: number;
  private readonly barrierHeight: number;
  private readonly wellWidth: number;

  constructor(potentialDepth: number, barrierHeight: number, wellWidth: number, mass: number) {
    super(mass);
    this.potentialDepth = potentialDepth;
    this.barrierHeight = barrierHeight;
    this.wellWidth = wellWidth;
  }

  public override createEigenstates(numStates: number): Eigenstate[] {
    const spectrum = rosenMorseSpectrum(this.potentialDepth, this.barrierHeight, this.wellWidth, this.mass);
    const count = Math.min(numStates, spectrum.numBound);
    if (count <= 0) {
      throw new NoBoundStatesError(
        "Rosen-Morse potential: no bound states. Increase the well depth or decrease the barrier height.",
      );
    }
    return Array.from({ length: count }, (_, n) => {
      const kappa = spectrum.s - n;
      const tilt = spectrum.v / (2 * kappa);
      return {
        energy: -spectrum.energyUnit * (kappa * kappa + tilt * tilt),
        wavefunction: createJacobiWavefunction(n, kappa + tilt, kappa - tilt, this.wellWidth),
      };
    });
  }

  createPotential(): PotentialFunction {
    return createRosenMorsePotential(this.potentialDepth, this.barrierHeight, this.wellWidth);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateRosenMorsePotentialTurningPoints(this.potentialDepth, this.barrierHeight, this.wellWidth, energy)];
  }
}

/**
 * Bound states of V(x) = -V_0/cosh²(x/a) + V_1·tanh(x/a).
 *
 * @param potentialDepth - Potential depth V_0 in Joules (positive value)
 * @param barrierHeight - Tilt V_1 in Joules (either sign)
 * @param wellWidth - Width parameter a in meters
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solveRosenMorsePotential(
  potentialDepth: number,
  barrierHeight: number,
  wellWidth: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new RosenMorsePotentialSolution(potentialDepth, barrierHeight, wellWidth, mass).solve(numStates, gridConfig);
}

/**
 * Create the potential function V(x) = -V_0/cosh²(x/a) + V_1·tanh(x/a) (Joules; x in meters).
 * @internal Exported for unit tests; not part of the application API.
 */
export function createRosenMorsePotential(
  potentialDepth: number,
  barrierHeight: number,
  wellWidth: number,
): (x: number) => number {
  const V0 = potentialDepth;
  const V1 = barrierHeight;
  const a = wellWidth;

  return (x: number) => {
    const coshVal = Math.cosh(x / a);
    return -V0 / (coshVal * coshVal) + V1 * Math.tanh(x / a);
  };
}

/**
 * Classical turning points: the two solutions of V(x) = E around the minimum of the potential.
 * On a side where E lies above the asymptote the particle is not reflected; that side's point is
 * reported at the edge of the search range (±40a).
 */
function calculateRosenMorsePotentialTurningPoints(
  potentialDepth: number,
  barrierHeight: number,
  wellWidth: number,
  energy: number,
): { left: number; right: number } {
  const potentialFn = createRosenMorsePotential(potentialDepth, barrierHeight, wellWidth);
  const range = 40 * wellWidth;

  // Locate the minimum of V by golden-section search (V is unimodal for a bound well)
  let lo = -range;
  let hi = range;
  const ratio = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 200; i++) {
    const m1 = hi - ratio * (hi - lo);
    const m2 = lo + ratio * (hi - lo);
    if (potentialFn(m1) < potentialFn(m2)) {
      hi = m2;
    } else {
      lo = m1;
    }
  }
  const xMin = (lo + hi) / 2;

  // Bisection for V(x) = E between the minimum (V < E) and an outer point (V > E)
  const crossing = (inner: number, outer: number): number => {
    if (potentialFn(outer) <= energy) {
      return outer;
    }
    let below = inner;
    let above = outer;
    for (let i = 0; i < 100; i++) {
      const mid = (below + above) / 2;
      if (potentialFn(mid) < energy) {
        below = mid;
      } else {
        above = mid;
      }
    }
    return (below + above) / 2;
  };

  return { left: crossing(xMin, -range), right: crossing(xMin, range) };
}
