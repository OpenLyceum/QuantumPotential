/**
 * Abstract base class for analytical solutions to quantum mechanical potentials.
 *
 * A concrete solution supplies its potential V(x), its classical turning points and its eigenstates: for each
 * bound state an energy and ψ(x) as a function of position, normalized over the whole line and with a fixed sign.
 * Everything else (sampling on a grid, derivatives, extrema, the classical probability) is derived here from those,
 * so a derivative at one position always belongs to the same ψ as the plotted curve.
 */

import { defined } from "../../utils/defined.ts";
import { calculateClassicalProbabilityDensity } from "../ClassicalProbability.ts";
import type { BoundStateResult, GridConfig, PotentialFunction } from "../PotentialFunction.js";
import QuantumConstants from "../QuantumConstants.ts";

/** One bound state in closed form. */
export type Eigenstate = {
  /** Energy (J) */
  readonly energy: number;
  /** ψ(x) in m^(-1/2) at x (m), with ∫|ψ|² dx = 1 over the whole line */
  readonly wavefunction: (x: number) => number;
};

/** Step (m) for central differences of ψ: far below the shortest wavelength here, far above round-off in x. */
const DERIVATIVE_STEP = 1e-14;

/** V (J) at or above this stands for an infinite wall, where ψ has a kink. */
const INFINITE_WALL_ENERGY = 1e99;

// Beyond a turning point ψ falls as e^(−S), S = ∫κ dx. A grid is made to reach S = 6, past which the probability
// is ~e^(−12); past S = 30 ψ is ~1e-13 of its size in the well and is taken as zero without evaluating it.
const GRID_TAIL_ACTION = 6;
const NEGLIGIBLE_TAIL_ACTION = 30;

/** Steps used to integrate κ from a turning point out to the largest |x| considered. */
const TAIL_STEPS = 2000;

/** A state with less than this fraction of its probability on the widest grid is left out of the results. */
const MIN_PROBABILITY_ON_GRID = 0.99;

export abstract class AnalyticalSolution {
  /** Particle mass (kg) */
  protected readonly mass: number;

  private eigenstates: readonly Eigenstate[] = [];

  protected constructor(mass: number) {
    this.mass = mass;
  }

  /**
   * The lowest `numStates` bound states, in order of energy (fewer when fewer are bound).
   */
  protected abstract createEigenstates(numStates: number): Eigenstate[];

  /**
   * Create the potential function V(x).
   *
   * @returns Potential function V(x) in Joules
   */
  abstract createPotential(): PotentialFunction;

  /**
   * Whether the potential binds infinitely many states, so that any list of them has to stop somewhere.
   */
  protected hasInfiniteSpectrum(): boolean {
    return false;
  }

  /**
   * Solve the Schrödinger equation for this potential analytically.
   * Returns bound state energies and wavefunctions.
   *
   * When gridConfig.maxHalfWidth is given, the grid is widened (at the same spacing) up to that half-width, so
   * that every state fits on it including its evanescent tails. States that are still wider, which are barely
   * bound, are left out: their probabilities and spreads would be those of a fragment. For a finite spectrum the
   * result is then marked as truncated.
   *
   * @param numStates - Number of energy levels to calculate
   * @param gridConfig - Grid configuration for wavefunction evaluation
   * @returns Bound state results with exact energies and wavefunctions
   */
  public solve(numStates: number, gridConfig: GridConfig): BoundStateResult {
    // One extra state shows whether a finite spectrum goes on past the ones listed
    const found = this.createEigenstates(numStates + 1);
    let states = found.slice(0, numStates);
    if (states.length === 0) {
      this.eigenstates = states;
      return { energies: [], wavefunctions: [], xGrid: [], method: "analytical" };
    }

    const { maxHalfWidth } = gridConfig;
    let config = gridConfig;
    if (maxHalfWidth !== undefined) {
      const getHalfWidth = (state: Eigenstate): number => {
        const { left, right } = this.calculateExtent(state.energy, maxHalfWidth, GRID_TAIL_ACTION);
        return Math.max(-left, right);
      };
      if (this.hasInfiniteSpectrum()) {
        const firstTooWide = states.findIndex((state) => getHalfWidth(state) >= maxHalfWidth);
        states = firstTooWide > 0 ? states.slice(0, firstTooWide) : states;
      }
      const halfWidth = getHalfWidth(defined(states[states.length - 1]));
      if (halfWidth > gridConfig.xMax) {
        const dx = (gridConfig.xMax - gridConfig.xMin) / (gridConfig.numPoints - 1);
        const cells = Math.ceil(halfWidth / dx);
        config = { ...gridConfig, xMin: -cells * dx, xMax: cells * dx, numPoints: 2 * cells + 1 };
      }
    }

    const xGrid = this.createGrid(config);
    const wavefunctions = this.sampleEigenstates(states, xGrid);
    if (maxHalfWidth !== undefined && config.xMax >= maxHalfWidth) {
      while (
        wavefunctions.length > 1 &&
        integrateDensity(xGrid, defined(wavefunctions[wavefunctions.length - 1])) < MIN_PROBABILITY_ON_GRID
      ) {
        wavefunctions.pop();
      }
      states = states.slice(0, wavefunctions.length);
    }

    this.eigenstates = states;
    const isTruncated = states.length < found.length && !this.hasInfiniteSpectrum();
    return {
      energies: states.map((state) => state.energy),
      wavefunctions,
      xGrid,
      method: "analytical",
      ...(isTruncated && { isTruncated }),
    };
  }

  /** The positions (m) at which ψ is sampled: uniform, unless a potential needs finer sampling somewhere. */
  protected createGrid(gridConfig: GridConfig): number[] {
    const { xMin, xMax, numPoints } = gridConfig;
    const dx = (xMax - xMin) / (numPoints - 1);
    return Array.from({ length: numPoints }, (_, i) => xMin + i * dx);
  }

  /** ψ_n on the grid for each state. Override where one recurrence gives every state at once. */
  protected sampleEigenstates(states: readonly Eigenstate[], xGrid: readonly number[]): number[][] {
    const maxHalfWidth = Math.max(-defined(xGrid[0]), defined(xGrid[xGrid.length - 1]));
    return states.map(({ energy, wavefunction }) => {
      const { left, right } = this.calculateExtent(energy, maxHalfWidth, NEGLIGIBLE_TAIL_ACTION);
      return xGrid.map((x) => (x < left || x > right ? 0 : wavefunction(x)));
    });
  }

  /**
   * How far (m) a state of the given energy extends on each side: to where its WKB decay beyond the turning points
   * reaches e^(−tailAction), an infinite wall, or ±maxHalfWidth, whichever comes first.
   */
  private calculateExtent(energy: number, maxHalfWidth: number, tailAction: number): { left: number; right: number } {
    const potential = this.createPotential();
    const step = maxHalfWidth / TAIL_STEPS;
    const march = (turningPoint: number, direction: -1 | 1): number => {
      let x = turningPoint;
      let action = 0;
      while (Math.abs(x) < maxHalfWidth && action < tailAction) {
        const barrier = potential(x + (direction * step) / 2) - energy;
        if (barrier >= INFINITE_WALL_ENERGY) {
          break;
        }
        action += (Math.sqrt(2 * this.mass * Math.max(0, barrier)) / QuantumConstants.HBAR) * step;
        x += direction * step;
      }
      return Math.max(-maxHalfWidth, Math.min(maxHalfWidth, x));
    };
    const turningPoints = this.calculateTurningPoints(energy);
    return {
      left: Math.min(...turningPoints.map(({ left }) => march(left, -1))),
      right: Math.max(...turningPoints.map(({ right }) => march(right, 1))),
    };
  }

  /** The state solve() found, or a freshly computed one when solve() has not listed it. */
  private getEigenstate(stateIndex: number): Eigenstate {
    return this.eigenstates[stateIndex] ?? defined(this.createEigenstates(stateIndex + 1)[stateIndex]);
  }

  /**
   * ψ (m^(-1/2)) at each position, from the same normalized eigenstate that solve() samples.
   *
   * @param stateIndex - Index of the eigenstate (0 for ground state, 1 for first excited, etc.)
   * @param xGrid - Array of x positions in meters
   */
  public calculateWavefunction(stateIndex: number, xGrid: readonly number[]): number[] {
    return xGrid.map(this.getEigenstate(stateIndex).wavefunction);
  }

  /**
   * Calculate classical probability density for this potential.
   *
   * For a classical particle with total energy E moving in potential V(x),
   * the probability density is proportional to 1/v(x), where v(x) is the velocity:
   * P(x) ∝ 1/√(2m(E - V(x)))
   *
   * The result is normalized so that ∫P(x)dx = 1 over the classically allowed region. The default samples
   * createPotential(); override it only where a closed form is better (the square wells' uniform density).
   *
   * @param energy - Energy of the particle in Joules
   * @param mass - Particle mass in kg
   * @param xGrid - Array of x positions in meters
   * @returns Array of normalized classical probability density values (in 1/meters)
   */
  calculateClassicalProbability(energy: number, mass: number, xGrid: number[]): number[] {
    const potential = this.createPotential();
    return calculateClassicalProbabilityDensity(
      xGrid.map((x) => potential(x)),
      energy,
      mass,
      xGrid,
    );
  }

  /**
   * Calculate the classical turning points.
   *
   * Turning points occur where the particle's kinetic energy becomes zero,
   * i.e., where E = V(x). These mark the boundaries of the classically allowed regions.
   *
   * For simple potentials with a single well, there are two turning points (left and right).
   * For more complex potentials (e.g., double wells, periodic potentials), there can be
   * multiple pairs of turning points, creating multiple classically allowed regions.
   *
   * Some turning points may be infinite (±∞) for potentials that extend infinitely
   * in one or both directions.
   *
   * @param energy - Energy of the particle in Joules
   * @returns Array of turning point pairs, where each pair represents a classically
   *          allowed region: [{left: x1, right: x2}, {left: x3, right: x4}, ...]
   *          For simple single-well potentials, this will be a single-element array.
   */
  abstract calculateTurningPoints(energy: number): Array<{ left: number; right: number }>;

  /**
   * Calculate the first derivative of the wavefunction, by central differences of the closed form (one-sided at an
   * infinite wall, where the slope jumps to zero).
   *
   * @param stateIndex - Index of the eigenstate (0 for ground state, 1 for first excited, etc.)
   * @param xGrid - Array of x positions in meters where derivatives should be evaluated
   * @returns Array of first derivative values (m^(-3/2))
   */
  public calculateWavefunctionFirstDerivative(stateIndex: number, xGrid: readonly number[]): number[] {
    const { wavefunction } = this.getEigenstate(stateIndex);
    const potential = this.createPotential();
    const isWall = (x: number): boolean => potential(x) >= INFINITE_WALL_ENERGY;
    return xGrid.map((x) => {
      if (isWall(x)) {
        return 0;
      }
      const left = isWall(x - DERIVATIVE_STEP) ? x : x - DERIVATIVE_STEP;
      const right = isWall(x + DERIVATIVE_STEP) ? x : x + DERIVATIVE_STEP;
      return (wavefunction(right) - wavefunction(left)) / (right - left);
    });
  }

  /**
   * Calculate the second derivative of the wavefunction from the Schrödinger equation:
   * ψ''(x) = (2m/ℏ²)[V(x) - E]ψ(x)
   *
   * @param stateIndex - Index of the eigenstate (0 for ground state, 1 for first excited, etc.)
   * @param xGrid - Array of x positions in meters where derivatives should be evaluated
   * @returns Array of second derivative values (m^(-5/2))
   */
  public calculateWavefunctionSecondDerivative(stateIndex: number, xGrid: readonly number[]): number[] {
    const { energy, wavefunction } = this.getEigenstate(stateIndex);
    const potential = this.createPotential();
    const factor = (2 * this.mass) / (QuantumConstants.HBAR * QuantumConstants.HBAR);
    return xGrid.map((x) => {
      const psi = wavefunction(x);
      // ψ = 0 inside an infinite wall and at the 1D Coulomb singularity, where V itself is not usable
      return psi === 0 ? 0 : factor * (potential(x) - energy) * psi;
    });
  }

  /**
   * Calculate the minimum and maximum values of a wavefunction in a given region, by sampling it.
   *
   * @param stateIndex - Index of the eigenstate (0 for ground state, 1 for first excited, etc.)
   * @param xMin - Left boundary of the region in meters
   * @param xMax - Right boundary of the region in meters
   * @param numPoints - Number of points to sample
   * @returns Object containing min/max values and the positions of the local extrema (m)
   */
  public calculateWavefunctionMinMax(
    stateIndex: number,
    xMin: number,
    xMax: number,
    numPoints = 1000,
  ): { min: number; max: number; extremaPositions: number[] } {
    const { wavefunction } = this.getEigenstate(stateIndex);
    const dx = (xMax - xMin) / (numPoints - 1);
    const values = Array.from({ length: numPoints }, (_, i) => wavefunction(xMin + i * dx));

    const extremaPositions: number[] = [];
    for (let i = 1; i < numPoints - 1; i++) {
      const before = defined(values[i]) - defined(values[i - 1]);
      const after = defined(values[i + 1]) - defined(values[i]);
      if (before * after < 0) {
        extremaPositions.push(xMin + i * dx);
      }
    }
    return { min: Math.min(...values), max: Math.max(...values), extremaPositions };
  }
}

/** Trapezoidal ∫|ψ|² dx over the grid. */
function integrateDensity(xGrid: readonly number[], psi: readonly number[]): number {
  let sum = 0;
  for (let i = 1; i < psi.length; i++) {
    const dx = defined(xGrid[i]) - defined(xGrid[i - 1]);
    sum += ((defined(psi[i]) ** 2 + defined(psi[i - 1]) ** 2) / 2) * dx;
  }
  return sum;
}
