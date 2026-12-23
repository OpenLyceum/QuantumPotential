/**
 * OneWellModel represents the physics model for a single quantum potential well, with superpositions and time
 * evolution. The potentials, bound states, turning points and classical probability are shared with Intro in
 * SingleWellModel; this class adds the superposition presets.
 */

import { NumberProperty } from "scenerystack/axon";
import { Range } from "scenerystack/dot";
import { calculateCoherentStateCoefficients } from "../../common/model/analytical-solutions/harmonic-oscillator.js";
import { type BoundStateResult, PotentialType } from "../../common/model/PotentialFunction.js";
import QuantumConstants from "../../common/model/QuantumConstants.js";
import type { OneWellScreenModel } from "../../common/model/ScreenModels.js";
import { SingleWellModel } from "../../common/model/SingleWellModel.js";
import { type SuperpositionConfig, SuperpositionType } from "../../common/model/SuperpositionType.js";
import { defined } from "../../common/utils/defined.js";

export class OneWellModel extends SingleWellModel implements OneWellScreenModel {
  // ==================== CONSTANTS ====================

  /** Default coherent-state displacement from the centre, in nm. */
  private static readonly DEFAULT_COHERENT_DISPLACEMENT = 0.5;
  private static readonly COHERENT_DISPLACEMENT_RANGE = new Range(-4, 4);

  /** Width, in eigenstate index, of the Gaussian envelope of the coherent-like packet (non-oscillator wells). */
  private static readonly COHERENT_GAUSSIAN_SIGMA = 3.0;

  /** Eigenstate index the coherent-like packet is centred on. */
  private static readonly COHERENT_CENTER_EIGENSTATE = 5;

  /** Phase step per eigenstate that gives the coherent-like packet its momentum toward the centre. */
  private static readonly COHERENT_PHASE_GRADIENT = 0.1;

  // ==================== PROPERTIES ====================

  public readonly coherentDisplacementProperty: NumberProperty; // nm

  public constructor() {
    super({ screenKind: "oneWell", wellWidth: 5.5, wellDepth: 12, analyticalGridPoints: 1000 });

    this.coherentDisplacementProperty = new NumberProperty(OneWellModel.DEFAULT_COHERENT_DISPLACEMENT, {
      range: OneWellModel.COHERENT_DISPLACEMENT_RANGE,
    });

    // Update superposition coefficients when superposition type or coherent displacement changes
    this.superpositionTypeProperty.lazyLink(() => this.updateSuperpositionCoefficients());
    this.coherentDisplacementProperty.link(() => {
      if (this.superpositionTypeProperty.value === SuperpositionType.COHERENT) {
        this.updateSuperpositionCoefficients();
      }
    });

    // Setup cache invalidation after all properties are initialized
    this.setupCacheInvalidation();
  }

  protected override resetSingleWellProperties(): void {
    super.resetSingleWellProperties();
    this.coherentDisplacementProperty.reset();
  }

  /**
   * Records the coefficients of the chosen preset on the current states in superpositionConfigProperty, for the
   * superposition dialog. Views read getSuperpositionConfigForBoundStates, which follows the potential.
   */
  public updateSuperpositionCoefficients(): void {
    // The single state follows the selected level, and custom coefficients are set by the user
    const type = this.superpositionTypeProperty.value;
    if (type === SuperpositionType.SINGLE || type === SuperpositionType.CUSTOM) {
      return;
    }
    const states = this.getBoundStates();
    if (states) {
      this.superpositionConfigProperty.value = this.createSuperpositionConfig(states);
    }
  }

  protected override getSuperpositionKey(): string {
    return `${super.getSuperpositionKey()}:${this.coherentDisplacementProperty.value}`;
  }

  protected override createSuperpositionConfig(states: BoundStateResult): SuperpositionConfig {
    if (this.superpositionTypeProperty.value !== SuperpositionType.COHERENT) {
      return super.createSuperpositionConfig(states);
    }
    const displacement = this.coherentDisplacementProperty.value;
    const displacementM = displacement * QuantumConstants.NM_TO_M;
    const coefficients =
      this.potentialTypeProperty.value === PotentialType.HARMONIC_OSCILLATOR
        ? // True coherent state of the oscillator being solved
          calculateCoherentStateCoefficients(
            displacementM,
            this.getSpringConstant(),
            this.particleMassProperty.value * QuantumConstants.ELECTRON_MASS,
            states.energies.length,
          )
        : OneWellModel.createCoherentLikeCoefficients(states, displacementM);
    return { type: SuperpositionType.COHERENT, ...coefficients, displacement };
  }

  /**
   * A packet localized near the displacement (m) for wells without true coherent states: each eigenstate is weighted
   * by its value there and by a Gaussian envelope in eigenstate index, with a phase gradient towards the center.
   */
  private static createCoherentLikeCoefficients(
    states: BoundStateResult,
    displacement: number,
  ): { amplitudes: number[]; phases: number[] } {
    const nearest = states.xGrid.reduce(
      (best, x, i) => (Math.abs(x - displacement) < Math.abs(defined(states.xGrid[best]) - displacement) ? i : best),
      0,
    );
    const count = states.energies.length;
    const center = Math.min(OneWellModel.COHERENT_CENTER_EIGENSTATE, Math.floor(count / 2));
    const weights = states.wavefunctions.map(
      (psi, n) =>
        defined(psi[nearest]) * Math.exp(-((n - center) ** 2) / (2 * OneWellModel.COHERENT_GAUSSIAN_SIGMA ** 2)),
    );
    const norm = Math.sqrt(weights.reduce((sum, weight) => sum + weight * weight, 0));
    const momentumDirection = displacement > 0 ? -1 : 1;
    return {
      // The ground state when every state vanishes at the displacement
      amplitudes: weights.map((weight, n) => (norm > 0 ? weight / norm : n === 0 ? 1 : 0)),
      phases: weights.map((_, n) => momentumDirection * n * OneWellModel.COHERENT_PHASE_GRADIENT),
    };
  }
}
