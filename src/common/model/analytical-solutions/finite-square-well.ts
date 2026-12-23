/**
 * Analytical solution for a finite square well.
 * V(x) = -V₀ for |x| < L/2, V(x) = 0 for |x| > L/2
 *
 * REFERENCES FOR TRANSCENDENTAL EQUATIONS:
 * - Griffiths, D. J., & Schroeter, D. F. (2018). "Introduction to Quantum Mechanics" (3rd ed.).
 *   Cambridge University Press. Section 2.6, pp. 68-75.
 *   https://doi.org/10.1017/9781316995433
 *   Derivation of transcendental equations from boundary condition matching.
 *
 * - Flügge, S. (1999). "Practical Quantum Mechanics". Springer.
 *   Section I.3, pp. 17-22. https://doi.org/10.1007/978-3-642-61995-3
 *   Detailed graphical and algebraic solutions of the transcendental equations.
 *
 * - Robinett, R. W. (1996). "Visualizing the solutions for the circular infinite well in
 *   quantum and classical mechanics". American Journal of Physics, 64(4), 440-446.
 *   https://doi.org/10.1119/1.18188
 *   Graphical interpretation of transcendental equation solutions.
 *
 * - Lima, F. M. S. (2020). "A simpler graphical solution and an approximate formula for
 *   energy eigenvalues in finite square quantum wells." American Journal of Physics, 88(11), 1019.
 *   https://doi.org/10.1119/10.0001881
 *   Novel approximation method used in this implementation for initial guesses.
 *
 * TRANSCENDENTAL EQUATIONS (from boundary condition matching):
 * Define dimensionless parameters:
 *   ξ = (L/2)√(2mE/ℏ²)         (wave number inside well)
 *   η = (L/2)√(2m(V₀-E)/ℏ²)    (decay constant outside well)
 *   ξ₀ = (L/2)√(2mV₀/ℏ²)       (maximum value, ξ² + η² = ξ₀²)
 *
 * Even parity solutions: tan(ξ) = η/ξ
 * Odd parity solutions: -cot(ξ) = η/ξ
 *
 * These transcendental equations have no closed-form solution and must be solved numerically.
 * The derivation follows from requiring wavefunction and derivative continuity at x = ±L/2.
 */

import Logger from "../../utils/Logger.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";
import { AnalyticalSolution, type Eigenstate } from "./AnalyticalSolution.ts";
import { findRootHybrid } from "./root-finding-utils.ts";

/**
 * Create the potential function for a finite square well.
 * V(x) = -V₀ for |x| < L/2, V(x) = 0 for |x| > L/2
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param wellDepth - Depth of the well (V₀) in Joules (positive value)
 * @returns Potential function V(x) in Joules
 */
function createFiniteWellPotential(wellWidth: number, wellDepth: number): PotentialFunction {
  const halfWidth = wellWidth / 2;
  return (x: number) => {
    if (Math.abs(x) <= halfWidth) {
      return -wellDepth;
    } else {
      return 0;
    }
  };
}

/**
 * Calculate classical probability density for a finite square well.
 * Inside the well, the kinetic energy is constant (E + V₀), so the velocity is constant.
 * Therefore, the classical probability density is uniform: P(x) = 1/L for |x| < L/2
 *
 * This is one of the cases where the renormalization can be computed analytically.
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param wellDepth - Depth of the well (V₀) in Joules (positive value)
 * @param energy - Energy of the particle in Joules (must be > -V₀)
 * @param mass - Particle mass in kg (unused for finite well)
 * @param xGrid - Array of x positions in meters
 * @returns Array of normalized classical probability density values (in 1/meters)
 */
function calculateFiniteWellClassicalProbability(
  wellWidth: number,
  wellDepth: number,
  energy: number,
  _mass: number,
  xGrid: number[],
): number[] {
  const halfWidth = wellWidth / 2;
  const probability: number[] = [];

  // Classical probability is uniform inside the well: P(x) = 1/L
  // This is already normalized: ∫P(x)dx = 1
  const uniformProbability = 1 / wellWidth;

  for (const x of xGrid) {
    if (Math.abs(x) <= halfWidth && energy > -wellDepth) {
      probability.push(uniformProbability);
    } else {
      probability.push(0);
    }
  }

  return probability;
}

/**
 * Calculate the classical turning points for a finite square well.
 * For bound states with E < 0, the turning points are at the well boundaries x = ±L/2
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param wellDepth - Depth of the well (V₀) in Joules (positive value)
 * @param energy - Energy of the particle in Joules (should be -V₀ < E < 0 for bound states)
 * @returns Object with left and right turning point positions (in meters)
 */
function calculateFiniteWellTurningPoints(
  wellWidth: number,
  _wellDepth: number,
  _energy: number,
): { left: number; right: number } {
  const halfWidth = wellWidth / 2;

  // For bound states (E < 0), the turning points are at the well edges
  // since V = -V₀ inside and V = 0 outside
  // The particle can classically exist where E > V(x)
  // Inside: E > -V₀ (always true for bound states)
  // Outside: E > 0 (never true for bound states E < 0)

  return {
    left: -halfWidth,
    right: halfWidth,
  };
}

/**
 * Class-based implementation of finite square well analytical solution.
 * Extends the AnalyticalSolution abstract base class.
 */
export class FiniteSquareWellSolution extends AnalyticalSolution {
  private readonly wellWidth: number;
  private readonly wellDepth: number;

  constructor(wellWidth: number, wellDepth: number, mass: number) {
    super(mass);
    this.wellWidth = wellWidth;
    this.wellDepth = wellDepth;
  }

  /**
   * Bound states from the transcendental equations, alternating between even (n = 0, 2, …) and odd parity:
   * - Even parity: tan(ξ) = η/ξ
   * - Odd parity: -cot(ξ) = η/ξ
   * where ξ = (L/2)√(2m(E+V₀)/ℏ²) and η = √(ξ₀² − ξ²), ξ₀ = (L/2)√(2mV₀/ℏ²).
   */
  protected override createEigenstates(numStates: number): Eigenstate[] {
    const { HBAR } = QuantumConstants;
    const halfWidth = this.wellWidth / 2;
    const xi0 = (halfWidth * Math.sqrt(2 * this.mass * this.wellDepth)) / HBAR;
    const count = Math.min(numStates, Math.floor(xi0 / (Math.PI / 2)) + 1);

    const states: Eigenstate[] = [];
    for (let n = 0; n < count; n++) {
      const isEven = n % 2 === 0;
      const parityIndex = Math.floor(n / 2);
      const xi = isEven ? findEvenParityState(xi0, parityIndex) : findOddParityState(xi0, parityIndex);
      if (xi === null) {
        Logger.warn(`Could not find ${isEven ? "even" : "odd"} parity state ${n} for xi0=${xi0}`);
        continue;
      }
      const energy = (HBAR * HBAR * xi * xi) / (2 * this.mass * halfWidth * halfWidth) - this.wellDepth;
      states.push({ energy, wavefunction: this.createWavefunction(energy, isEven) });
    }
    return states;
  }

  /** N cos(kx) or N sin(kx) inside the well, joined to exponential tails e^(−κ|x|) outside. */
  private createWavefunction(energy: number, isEven: boolean): (x: number) => number {
    const { HBAR } = QuantumConstants;
    const halfWidth = this.wellWidth / 2;
    const k = Math.sqrt(2 * this.mass * (energy + this.wellDepth)) / HBAR; // Inside well
    const kappa = Math.sqrt(-2 * this.mass * energy) / HBAR; // Outside well (decay constant)
    const inside = isEven ? Math.cos : Math.sin;
    const edge = inside(k * halfWidth);

    // Inside: ∫ cos²(kx) dx = L/2 + sin(kL)/(2k) or ∫ sin²(kx) dx = L/2 − sin(kL)/(2k); tails: edge²/κ
    const integral = halfWidth + ((isEven ? 1 : -1) * Math.sin(2 * k * halfWidth)) / (2 * k) + (edge * edge) / kappa;
    const normalization = 1 / Math.sqrt(integral);

    return (x) => {
      if (Math.abs(x) <= halfWidth) {
        return normalization * inside(k * x);
      }
      const tail = normalization * edge * Math.exp(kappa * (halfWidth - Math.abs(x)));
      return isEven ? tail : Math.sign(x) * tail;
    };
  }

  createPotential(): PotentialFunction {
    return createFiniteWellPotential(this.wellWidth, this.wellDepth);
  }

  override calculateClassicalProbability(energy: number, mass: number, xGrid: number[]): number[] {
    return calculateFiniteWellClassicalProbability(this.wellWidth, this.wellDepth, energy, mass, xGrid);
  }

  calculateTurningPoints(energy: number): Array<{ left: number; right: number }> {
    return [calculateFiniteWellTurningPoints(this.wellWidth, this.wellDepth, energy)];
  }
}

/**
 * Analytical solution for a finite square well.
 * V(x) = -V₀ for |x| < L/2, V(x) = 0 for |x| > L/2
 *
 * @param wellWidth - Width of the well (L) in meters
 * @param wellDepth - Depth of the well (V₀) in Joules (positive value)
 * @param mass - Particle mass in kg
 * @param numStates - Number of energy levels to calculate
 * @param gridConfig - Grid configuration for wavefunction evaluation
 * @returns Bound state results with energies and wavefunctions
 */
export function solveFiniteSquareWell(
  wellWidth: number,
  wellDepth: number,
  mass: number,
  numStates: number,
  gridConfig: GridConfig,
): BoundStateResult {
  return new FiniteSquareWellSolution(wellWidth, wellDepth, mass).solve(numStates, gridConfig);
}

/**
 * Find even parity bound state by solving tan(ξ) = √((ξ₀/ξ)² - 1)
 * Uses multiple numerical methods with fallbacks for robustness.
 *
 * @returns The ξ value for the bound state, or null if not found
 */
function findEvenParityState(xi0: number, stateIndex: number): number | null {
  // Search in the interval [(n*π/2), ((n+1)*π/2)] where n is even
  const n = stateIndex * 2;
  const xiMin = (n * Math.PI) / 2 + 0.001;
  const xiMax = Math.min(((n + 1) * Math.PI) / 2 - 0.001, xi0);

  if (xiMin >= xiMax) {
    // Well is not deep enough for this state
    return null;
  }

  const f = (xi: number) => {
    const eta = Math.sqrt(xi0 * xi0 - xi * xi);
    return Math.tan(xi) - eta / xi;
  };

  const fDerivative = (xi: number) => {
    const eta = Math.sqrt(xi0 * xi0 - xi * xi);
    const tanXi = Math.tan(xi);
    const sec2Xi = 1 + tanXi * tanXi; // sec²(ξ) = 1 + tan²(ξ)
    return sec2Xi + eta / (xi * xi) + xi / eta;
  };

  // An unconverged hybrid result falls through to the secant method.
  const root = findRootHybrid(xiMin, xiMax, 1e-10, f, fDerivative);
  if (Math.abs(f(root)) < 1e-8) {
    return root;
  }

  // Try the secant method with a midpoint initial guess.
  const midpoint = (xiMin + xiMax) / 2;
  const secantResult = solveSecant(f, xiMin, midpoint, 1e-10, 50);
  if (secantResult !== null && secantResult >= xiMin && secantResult <= xiMax) {
    return secantResult;
  }

  // All methods failed
  Logger.warn(`All methods failed to find even parity state ${stateIndex}`);
  return null;
}

/**
 * Find odd parity bound state by solving -cot(ξ) = √((ξ₀/ξ)² - 1)
 * Uses multiple numerical methods with fallbacks for robustness.
 *
 * @returns The ξ value for the bound state, or null if not found
 */
function findOddParityState(xi0: number, stateIndex: number): number | null {
  // Search in the interval [(n*π/2), ((n+1)*π/2)] where n is odd
  const n = stateIndex * 2 + 1;
  const xiMin = (n * Math.PI) / 2 + 0.001;
  const xiMax = Math.min(((n + 1) * Math.PI) / 2 - 0.001, xi0);

  if (xiMin >= xiMax) {
    // Well is not deep enough for this state
    return null;
  }

  const f = (xi: number) => {
    const eta = Math.sqrt(xi0 * xi0 - xi * xi);
    return -1 / Math.tan(xi) - eta / xi;
  };

  const fDerivative = (xi: number) => {
    const eta = Math.sqrt(xi0 * xi0 - xi * xi);
    const sinXi = Math.sin(xi);
    const csc2Xi = 1 / (sinXi * sinXi); // csc²(ξ) = 1/sin²(ξ)
    return csc2Xi + eta / (xi * xi) + xi / eta;
  };

  // An unconverged hybrid result falls through to the secant method.
  const root = findRootHybrid(xiMin, xiMax, 1e-10, f, fDerivative);
  if (Math.abs(f(root)) < 1e-8) {
    return root;
  }

  // Try the secant method with a midpoint initial guess.
  const midpoint = (xiMin + xiMax) / 2;
  const secantResult = solveSecant(f, xiMin, midpoint, 1e-10, 50);
  if (secantResult !== null && secantResult >= xiMin && secantResult <= xiMax) {
    return secantResult;
  }

  // All methods failed
  Logger.warn(`All methods failed to find odd parity state ${stateIndex}`);
  return null;
}

/**
 * Solve equation f(x) = 0 using secant method.
 * Like Newton-Raphson but doesn't require derivative.
 *
 * @returns Root if found, null otherwise
 */
function solveSecant(
  f: (x: number) => number,
  x0: number,
  x1: number,
  tolerance: number,
  maxIterations: number,
): number | null {
  let xPrev = x0;
  let x = x1;

  for (let iter = 0; iter < maxIterations; iter++) {
    const fx = f(x);
    const fxPrev = f(xPrev);

    // Check for same function values (would cause division by zero)
    if (Math.abs(fx - fxPrev) < 1e-15) {
      return null;
    }

    const xNew = x - (fx * (x - xPrev)) / (fx - fxPrev);

    // Check convergence
    if (Math.abs(xNew - x) < tolerance || Math.abs(fx) < tolerance) {
      return xNew;
    }

    // Check for divergence
    if (!Number.isFinite(xNew) || Math.abs(xNew) > 1e10) {
      return null;
    }

    xPrev = x;
    x = xNew;
  }

  // Check if we're close enough even without full convergence
  if (Math.abs(f(x)) < tolerance * 10) {
    return x;
  }

  return null;
}
