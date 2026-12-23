import { defined } from "../../utils/defined.ts";

// Maximum bisections for one state. This is a backstop only: the loop normally exits on the bracket tolerance, or
// when the endpoints of an unresolvable pair are adjacent doubles.
const MAX_BISECTIONS = 200;

// Stop bisecting when the bracket is this small relative to the energy window and the upper endpoint has crossed
// only the requested state. EnergyRefiner then uses the continuous mismatch within the bracket.
//
// This must be well below the intra-band level spacing of the densest multi-well miniband the sim solves, so that a
// bracket holds one state wherever double precision can tell the states apart.
const BRACKET_RELATIVE_TOLERANCE = 1e-7;

/**
 * Isolates the eigenvalues in an energy window by bisecting on the number of states below a trial energy. The count
 * for one trial energy bounds every state, so each is remembered for all of them: the states share the early
 * bisections, which would otherwise be repeated for each.
 */
export class EigenvalueBrackets {
  /** Index of the lowest state in the window */
  public readonly firstIndex: number;

  /** One past the index of the highest state in the window */
  public readonly endIndex: number;

  private readonly countStatesBelow: (energy: number) => number;
  private readonly tolerance: number;

  // For state firstIndex + i: the highest energy known to be at or below it, the lowest known to be above it, and
  // the number of states below that upper energy
  private readonly lowerEnergies: number[];
  private readonly upperEnergies: number[];
  private readonly upperCounts: number[];

  /**
   * @param countStatesBelow - the number of eigenvalues strictly below a trial energy
   * @param energyMin - lower end of the window
   * @param energyMax - upper end of the window
   */
  public constructor(countStatesBelow: (energy: number) => number, energyMin: number, energyMax: number) {
    this.countStatesBelow = countStatesBelow;
    this.firstIndex = countStatesBelow(energyMin);
    this.endIndex = Math.max(this.firstIndex, countStatesBelow(energyMax));
    this.tolerance = BRACKET_RELATIVE_TOLERANCE * (energyMax - energyMin);

    const count = this.endIndex - this.firstIndex;
    this.lowerEnergies = new Array<number>(count).fill(energyMin);
    this.upperEnergies = new Array<number>(count).fill(energyMax);
    this.upperCounts = new Array<number>(count).fill(this.endIndex);
  }

  /**
   * Energies on either side of the given state, with count(lower) ≤ stateIndex < count(upper).
   */
  public getBracket(stateIndex: number): { lowerEnergy: number; upperEnergy: number } {
    const i = stateIndex - this.firstIndex;
    for (let step = 0; step < MAX_BISECTIONS; step++) {
      const lower = defined(this.lowerEnergies[i]);
      const upper = defined(this.upperEnergies[i]);
      const middle = 0.5 * (lower + upper);
      const isIsolated = upper - lower <= this.tolerance && this.upperCounts[i] === stateIndex + 1;
      if (isIsolated || middle <= lower || middle >= upper) {
        break;
      }
      this.record(middle, this.countStatesBelow(middle));
    }
    return { lowerEnergy: defined(this.lowerEnergies[i]), upperEnergy: defined(this.upperEnergies[i]) };
  }

  private record(energy: number, count: number): void {
    for (let i = 0; i < this.lowerEnergies.length; i++) {
      if (this.firstIndex + i >= count) {
        this.lowerEnergies[i] = Math.max(defined(this.lowerEnergies[i]), energy);
      } else if (energy < defined(this.upperEnergies[i])) {
        this.upperEnergies[i] = energy;
        this.upperCounts[i] = count;
      }
    }
  }
}
