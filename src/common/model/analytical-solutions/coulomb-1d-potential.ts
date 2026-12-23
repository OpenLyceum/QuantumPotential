/**
 * Analytical solution for the 1D Coulomb potential.
 * V(x) = -α/|x|
 *
 * This potential has a singularity at x=0 and describes a 1D hydrogen-like atom.
 *
 * We use the regular Dirichlet extension ψ(0) = 0, extended with odd parity to the full line.
 * Its bound-state spectrum is the Rydberg spectrum, with principal number N = 1, 2, ...:
 *   E_N = -mα²/(2ℏ²N²)
 *   ψ_N(x) = C_N sign(x) ρ exp(-ρ/2) L_(N-1)^1(ρ),
 *   ρ = 2|x|/(N a₀), a₀ = ℏ²/(mα), C_N = 1/sqrt(2 N³ a₀).
 *
 * The half-integer spectrum belongs to a different, singular boundary condition; it must
 * not be combined with these regular Laguerre wavefunctions. See Abramovici and Avishai,
 * "The one-dimensional Coulomb Problem" (2009), arXiv:0905.3978, section 4; and
 * Totality Quantum Bound States, CoulombSolution.ts / Sam McKagan's Coulomb potential.pdf.
 */

import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { associatedLaguerre } from "./math-utilities.ts";

// Grid points on each side of the origin (see createGrid): one per CELL_PHASE radians of the wave, within limits
const CELL_PHASE = 0.2;
const MIN_POINTS_PER_SIDE = 1000;
const MAX_POINTS_PER_SIDE = 2000;

/**
 * Class-based implementation of 1D Coulomb potential analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class Coulomb1DPotentialSolution extends AnalyticalSolution {
  private readonly coulombStrength: number;

  constructor(coulombStrength: number, mass: number) {
    super(mass);
    this.coulombStrength = coulombStrength;
  }

  protected override hasInfiniteSpectrum(): boolean {
    return true;
  }

  /** a₀ = ℏ²/(mα) in meters */
  private getBohrRadius(): number {
    return QuantumConstants.HBAR ** 2 / (this.mass * this.coulombStrength);
  }

  /**
   * E_N = -mα²/(2ℏ²N²) and ψ_N(x) = C_N sign(x) ρ e^(-ρ/2) L_(N-1)^1(ρ), with ρ = 2|x|/(N a₀) and a₀ = ℏ²/(mα).
   * ∫₀^∞ ρ² e^(-ρ) [L_(N-1)^1(ρ)]² dρ = 2N², so ∫|ψ|² dx = C_N² N a₀ · 2N² = 1 gives C_N.
   */
  protected override createEigenstates(numStates: number): Eigenstate[] {
    const { HBAR } = QuantumConstants;
    const a0 = this.getBohrRadius();
    return Array.from({ length: numStates }, (_, n) => {
      const principal = n + 1;
      const aN = principal * a0;
      const normalization = 1 / Math.sqrt(2 * aN * principal * principal);
      return {
        energy: -(this.mass * this.coulombStrength ** 2) / (2 * HBAR * HBAR * principal * principal),
        wavefunction: (x) => {
          const rho = (2 * Math.abs(x)) / aN;
          const envelope = rho * Math.exp(-rho / 2);
          return envelope === 0 ? 0 : Math.sign(x) * normalization * envelope * associatedLaguerre(n, 1, rho);
        },
      };
    });
  }

  /**
   * The local wavelength shrinks as √|x| towards the origin, and the Bohr radius as 1/m, so for a heavy particle a
   * uniform grid would miss the innermost lobes. A grid centred on x = 0 that solve() may widen is
   * spaced as x ∝ u|u| for uniform u, which gives every lobe about the same number of points: near E = 0 the phase
   * accumulated from the origin to x is ∫√(2/(a₀x)) dx = √(8x/a₀).
   */
  protected override createGrid(gridConfig: GridConfig): number[] {
    const { xMax, maxHalfWidth } = gridConfig;
    if (maxHalfWidth === undefined) {
      return super.createGrid(gridConfig);
    }
    const phase = Math.sqrt((8 * xMax) / this.getBohrRadius());
    const pointsPerSide = Math.min(MAX_POINTS_PER_SIDE, Math.max(MIN_POINTS_PER_SIDE, Math.ceil(phase / CELL_PHASE)));
    return Array.from({ length: 2 * pointsPerSide + 1 }, (_, i) => {
      const u = i / pointsPerSide - 1;
      return xMax * u * Math.abs(u);
    });
  }

  createPotential(): PotentialFunction {
    return createCoulomb1DPotential(this.coulombStrength);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateCoulomb1DTurningPoints(this.coulombStrength, energy)];
  }
}

/**
 * Analytical solution for the 1D Coulomb potential.
 * V(x) = -α/|x|
 *
 * @param coulombStrength - Coulomb strength parameter α in J·m
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with exact energies and wavefunctions
 */
export function solveCoulomb1DPotential(
  coulombStrength: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new Coulomb1DPotentialSolution(coulombStrength, mass).solve(numStates, gridConfig);
}

/**
 * Create the potential function for a 1D Coulomb potential.
 * V(x) = -α/|x|
 *
 * @param coulombStrength - Coulomb strength parameter α in J·m
 * @returns Potential function V(x) in Joules
 */
function createCoulomb1DPotential(coulombStrength: number): (x: number) => number {
  const alpha = coulombStrength;

  return (x: number) => {
    if (x === 0) {
      return -Infinity; // Singularity at x=0
    }
    return -alpha / Math.abs(x);
  };
}

/**
 * Calculate the classical turning points for a 1D Coulomb potential.
 * Solve E = -α/|x| for x: |x| = -α/E => x = ±α/|E|
 *
 * @param coulombStrength - Coulomb strength parameter α in J·m
 * @param energy - Energy of the particle in Joules (negative for bound states)
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateCoulomb1DTurningPoints(coulombStrength: number, energy: number): { left: number; right: number } {
  const alpha = coulombStrength;

  // For bound states (E < 0): E = -α/|x| => |x| = -α/E
  const turningRadius = -alpha / energy;

  return {
    left: -turningRadius,
    right: turningRadius,
  };
}
