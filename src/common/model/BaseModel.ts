/**
 * BaseModel is an abstract base class for all physics models in QuantumPotential.
 * It provides common functionality for time evolution, simulation control, and solver configuration.
 */

import { NumberProperty, Property, stepTimer, type TimerListener, type TReadOnlyProperty } from "scenerystack/axon";
import { clamp, Range } from "scenerystack/dot";
import type { TModel } from "scenerystack/joist";
import quantumPotentialQueryParameters from "../../preferences/quantumPotentialQueryParameters.js";
import { defined } from "../utils/defined.js";
import { calculateClassicalProbabilityDensity } from "./ClassicalProbability.js";
import { calculateRMSStatistics } from "./DistributionStatistics.js";
import { createProjectedWavePacket, isSpatialPresetType } from "./LocalizedWavePacket.js";
import type { NumericalMethod } from "./NumericalMethod.js";
import { type BoundStateResult, PotentialType } from "./PotentialFunction.js";
import QuantumConstants from "./QuantumConstants.js";
import { Schrodinger1DSolver } from "./Schrodinger1DSolver.js";
import { type SuperpositionConfig, SuperpositionType } from "./SuperpositionType.js";
import { computeWavenumberTransform, type WavenumberTransform } from "./WavenumberTransform.js";

/**
 * Per-screen initial values. They are passed to the constructor (rather than assigned after
 * super()) so that each Property's reset() returns to the screen's own default.
 */
export type BaseModelOptions = {
  screenKind: "intro" | "oneWell" | "twoWells" | "manyWells";
  potentialType?: PotentialType;
  wellWidth?: number; // nm
  wellDepth?: number; // eV
  wellWidthRange?: Range; // nm
};

/** ψ(x,t) of the current superposition on the bound-state grid. Shared by every caller; do not mutate. */
export type TimeEvolvedSuperposition = {
  readonly realPart: readonly number[];
  readonly imagPart: readonly number[];
  readonly magnitude: readonly number[];
  readonly probabilityDensity: readonly number[];
  readonly maxMagnitude: number;
};

/** Marks the single state selected on the energy chart; its coefficients follow the selection. */
const SINGLE_STATE_CONFIG: SuperpositionConfig = { type: SuperpositionType.SINGLE, amplitudes: [1], phases: [0] };

/** Divides a wave function in m^-1/2 by this to get nm^-1/2, preserving ∫|ψ|² dx = 1. */
const WAVEFUNCTION_M_TO_NM_DIVISOR = Math.sqrt(QuantumConstants.M_TO_NM);

export abstract class BaseModel implements TModel {
  public readonly screenKind: BaseModelOptions["screenKind"];
  // ==================== CONSTANTS ====================

  /**
   * Default time step for manual stepping (in seconds).
   * Corresponds to approximately 1 frame at 60 FPS.
   */
  public static readonly MANUAL_STEP_SIZE = 0.016;

  /** The charts show −CHART_HALF_RANGE_NM ≤ x ≤ CHART_HALF_RANGE_NM (nm); the default solution grid spans it. */
  public static readonly CHART_HALF_RANGE_NM = 4;

  /**
   * Minimum value for well width in nanometers.
   * Ensures the well is large enough for meaningful quantum behavior.
   */
  private static readonly WELL_WIDTH_MIN = 0.1;

  /**
   * Maximum value for well width in nanometers.
   * Limits the computational domain to reasonable sizes.
   */
  private static readonly WELL_WIDTH_MAX = 6.0;

  /**
   * Minimum value for well depth in electron volts.
   * Ensures at least one bound state can exist.
   */
  private static readonly WELL_DEPTH_MIN = 0.1;

  /**
   * Maximum value for well depth in electron volts.
   * Limits energy to reasonable values for atomic-scale systems.
   */
  private static readonly WELL_DEPTH_MAX = 15.0;

  /**
   * Minimum value for well offset (normalized position).
   * Used for asymmetric potential configurations.
   */
  private static readonly WELL_OFFSET_MIN = 0.0;

  /**
   * Maximum value for well offset (normalized position).
   * Used for asymmetric potential configurations.
   */
  private static readonly WELL_OFFSET_MAX = 1.0;

  /**
   * Minimum particle mass in units of electron mass.
   * Allows lighter particles (e.g., 0.5 m_e).
   */
  private static readonly PARTICLE_MASS_MIN = 0.5;

  /**
   * Maximum particle mass in units of electron mass.
   * Allows heavy particles (e.g., 50 m_e).
   */
  private static readonly PARTICLE_MASS_MAX = 50;

  /**
   * Minimum energy level index (0 = ground state).
   * Energy levels are 0-indexed internally.
   */
  private static readonly ENERGY_LEVEL_INDEX_MIN = 0;

  /**
   * Maximum energy level index.
   * Caps the number of accessible quantum states.
   */
  private static readonly ENERGY_LEVEL_INDEX_MAX = 799;

  /** Animation rates for the five speed-slider notches (slow → very fast), relative to normal speed. */
  public static readonly TIME_SPEED_MULTIPLIERS = [0.1, 0.3, 1, 3, 10] as const;

  // ==================== PROPERTIES ====================

  // Simulation state properties
  public readonly isPlayingProperty: Property<boolean>;
  public readonly timeProperty: NumberProperty; // In femtoseconds
  public readonly timeSpeedProperty: NumberProperty;

  // Potential type selection
  public readonly potentialTypeProperty: Property<PotentialType>;
  /** Increments after any input that changes the potential or its eigenstates. */
  public readonly potentialRevisionProperty: TReadOnlyProperty<number>;
  private readonly _potentialRevisionProperty: NumberProperty;

  // Well parameters (used for different potential types)
  public readonly wellWidthProperty: NumberProperty;
  public readonly wellDepthProperty: NumberProperty;
  public readonly wellOffsetProperty: NumberProperty; // For asymmetric wells

  // Particle properties
  public readonly particleMassProperty: NumberProperty; // In units of electron mass

  // Energy level selection
  public readonly selectedEnergyLevelIndexProperty: NumberProperty; // 0-indexed

  // Superposition state
  public readonly superpositionTypeProperty: Property<SuperpositionType>;
  public readonly superpositionConfigProperty: Property<SuperpositionConfig>;

  // undefined means stale/uncomputed; null means a completed solve found no states.
  protected boundStateResult: BoundStateResult | null | undefined = undefined;
  // The coefficients of the chosen superposition on the current states, for the inputs they were computed from
  private superpositionProjection: {
    states: BoundStateResult;
    chosen: SuperpositionConfig;
    key: string;
    config: SuperpositionConfig;
  } | null = null;
  // Wavenumber transforms of the current bound states, by state index
  private readonly wavenumberTransforms = new Map<number, WavenumberTransform | null>();
  // ψ(x,t) for the last (bound states, superposition config, time) requested. Several views and tools ask for
  // the same frame, so this keeps it to one evaluation per frame.
  private superpositionCache: {
    states: BoundStateResult;
    config: SuperpositionConfig;
    timeInSeconds: number;
    si: TimeEvolvedSuperposition;
    nm: TimeEvolvedSuperposition | null;
  } | null = null;

  // Solver for quantum calculations
  protected readonly solver: Schrodinger1DSolver;

  // Guard flag to prevent reentry in step method
  private isStepping: boolean = false;

  // Whether the selected level is being changed by the model itself rather than by the user
  private isAdjustingSelection: boolean = false;

  protected constructor(options: BaseModelOptions) {
    this.screenKind = options.screenKind;
    // Initialize simulation state
    this.isPlayingProperty = new Property<boolean>(false);
    this.timeProperty = new NumberProperty(0); // in femtoseconds
    this.timeSpeedProperty = new NumberProperty(1, { range: new Range(0.1, 10) });

    // Initialize potential type
    this.potentialTypeProperty = new Property<PotentialType>(options.potentialType ?? PotentialType.INFINITE_WELL);
    this._potentialRevisionProperty = new NumberProperty(0);
    this.potentialRevisionProperty = this._potentialRevisionProperty;

    // Initialize well parameters with default values
    this.wellWidthProperty = new NumberProperty(options.wellWidth ?? 4.0, {
      range: options.wellWidthRange ?? new Range(BaseModel.WELL_WIDTH_MIN, BaseModel.WELL_WIDTH_MAX),
    }); // in nanometers
    this.wellDepthProperty = new NumberProperty(options.wellDepth ?? 5.0, {
      range: new Range(BaseModel.WELL_DEPTH_MIN, BaseModel.WELL_DEPTH_MAX),
    }); // in eV
    this.wellOffsetProperty = new NumberProperty(0.5, {
      range: new Range(BaseModel.WELL_OFFSET_MIN, BaseModel.WELL_OFFSET_MAX),
    }); // normalized position

    // Initialize particle mass (1.0 = electron mass)
    this.particleMassProperty = new NumberProperty(1.0, {
      range: new Range(BaseModel.PARTICLE_MASS_MIN, BaseModel.PARTICLE_MASS_MAX),
    }); // 0.5 to 50 times electron mass

    // Initialize energy level selection (ground state by default)
    this.selectedEnergyLevelIndexProperty = new NumberProperty(0, {
      numberType: "Integer",
      range: new Range(BaseModel.ENERGY_LEVEL_INDEX_MIN, BaseModel.ENERGY_LEVEL_INDEX_MAX),
    });

    // Initialize superposition state
    this.superpositionTypeProperty = new Property<SuperpositionType>(SuperpositionType.SINGLE);
    this.superpositionConfigProperty = new Property<SuperpositionConfig>(SINGLE_STATE_CONFIG);

    // Choosing an energy level shows that level, so it leaves a superposition
    this.selectedEnergyLevelIndexProperty.lazyLink(() => {
      if (!this.isAdjustingSelection) {
        this.showSingleState();
      }
    });

    // Numerov by default; ?numericalMethod=fgh selects the FGH cross-check
    this.solver = new Schrodinger1DSolver(quantumPotentialQueryParameters.numericalMethod as NumericalMethod);

    // Note: setupCacheInvalidation() must be called by subclasses
    // after all their properties are initialized
  }

  /**
   * Setup cache invalidation listeners for common properties.
   * Subclasses can override this to add additional invalidation listeners.
   */
  /**
   * Pending debounce handle for {@link invalidateBoundStates}. Driven by {@link stepTimer}, so it only
   * fires while the sim is stepping — unit tests must call {@link flushBoundStateInvalidation}.
   */
  private invalidateBoundStatesTimeoutId: TimerListener | null = null;

  protected setupCacheInvalidation(): void {
    const invalidateCache = () => this.invalidateBoundStates();

    this.potentialTypeProperty.lazyLink(invalidateCache);
    this.wellWidthProperty.lazyLink(invalidateCache);
    this.wellDepthProperty.lazyLink(invalidateCache);
    this.wellOffsetProperty.lazyLink(invalidateCache);
    this.particleMassProperty.lazyLink(invalidateCache);
  }

  /**
   * Clears cached bound states and bumps {@link potentialRevisionProperty}. Kept separate so the
   * debounced path and {@link flushBoundStateInvalidation} share one implementation.
   */
  private applyBoundStateInvalidation(): void {
    this.boundStateResult = undefined;
    this.superpositionProjection = null;
    this.wavenumberTransforms.clear();
    this.superpositionCache = null;
    this._potentialRevisionProperty.value++;
  }

  protected invalidateBoundStates(): void {
    // Debounce: fuzz / rapid slider motion would otherwise re-solve every
    // animation frame and wedge the main thread (Playwright fuzz timeouts).
    // The timer rides on stepTimer (sim dt), not wall-clock setTimeout.
    if (this.invalidateBoundStatesTimeoutId !== null) {
      stepTimer.clearTimeout(this.invalidateBoundStatesTimeoutId);
    }
    this.invalidateBoundStatesTimeoutId = stepTimer.setTimeout(() => {
      this.invalidateBoundStatesTimeoutId = null;
      this.applyBoundStateInvalidation();
    }, 50);
  }

  /**
   * Apply any pending debounced invalidation immediately. Call this after changing parameters in
   * unit tests (or any sync set-then-query path) before reading bound states or potential energy —
   * otherwise queries keep serving the previous solve until the sim has stepped ≥ 50 ms.
   */
  public flushBoundStateInvalidation(): void {
    if (this.invalidateBoundStatesTimeoutId !== null) {
      stepTimer.clearTimeout(this.invalidateBoundStatesTimeoutId);
      this.invalidateBoundStatesTimeoutId = null;
      this.applyBoundStateInvalidation();
    }
  }

  /**
   * Releases any listeners this model registered on global Properties, so a disposed model can be
   * garbage collected. The model currently links to no global Property; keep this in sync if one is added.
   */
  public dispose(): void {
    // Drop a pending debounce without applying it — the model is going away.
    if (this.invalidateBoundStatesTimeoutId !== null) {
      stepTimer.clearTimeout(this.invalidateBoundStatesTimeoutId);
      this.invalidateBoundStatesTimeoutId = null;
    }
  }

  /**
   * Resets all properties to their initial state.
   * Subclasses should override this method and call super.reset().
   */
  public reset(): void {
    this.isPlayingProperty.reset();
    this.timeProperty.reset();
    this.timeSpeedProperty.reset();
    this.potentialTypeProperty.reset();
    this.wellWidthProperty.reset();
    this.wellDepthProperty.reset();
    this.wellOffsetProperty.reset();
    this.particleMassProperty.reset();
    this.selectedEnergyLevelIndexProperty.reset();
    this.superpositionTypeProperty.reset();
    this.superpositionConfigProperty.reset();
  }

  /** The simulated time in seconds (timeProperty holds femtoseconds). */
  public getTimeInSeconds(): number {
    return this.timeProperty.value * QuantumConstants.FS_TO_S;
  }

  /**
   * Steps the model forward in time. At normal speed one second of wall-clock time advances the simulated
   * time by one femtosecond, so dt (seconds) is added to timeProperty (femtoseconds) unchanged.
   * @param dt - The wall-clock time step in seconds (can be negative for backward stepping)
   * @param forced - If true, steps even when paused (for manual stepping buttons)
   */
  public step(dt: number, forced = false): void {
    // Prevent reentry
    if (this.isStepping) {
      return;
    }

    this.isStepping = true;
    try {
      this.clampSelectedEnergyLevel();

      if (this.isPlayingProperty.value || forced) {
        // Apply the speed multiplier (only when playing normally); 1 s of wall-clock time is 1 fs
        const speedMultiplier = forced ? 1 : this.timeSpeedProperty.value;
        this.timeProperty.value += dt * speedMultiplier;
        // Time-dependent wavefunctions are evaluated by model queries when needed.
      }
    } finally {
      this.isStepping = false;
    }
  }

  /**
   * Keeps the selected energy level within the current bound states. Bound states are computed
   * lazily, often from inside a listener of selectedEnergyLevelIndexProperty itself, so the
   * calculation must not write the selection (that re-enters the Property's notification).
   * Instead the selection is clamped here, at the start of each step(); until then views treat an
   * out-of-range index as "no level selected".
   */
  private clampSelectedEnergyLevel(): void {
    if (this.boundStateResult) {
      const maxIndex = Math.max(0, this.boundStateResult.energies.length - 1);
      if (this.selectedEnergyLevelIndexProperty.value > maxIndex) {
        this.isAdjustingSelection = true;
        this.selectedEnergyLevelIndexProperty.value = maxIndex;
        this.isAdjustingSelection = false;
      }
    }
  }

  /**
   * Classical probability density (m⁻¹) for energy E (J) in the sampled potential V (J) on xGrid (m), for
   * potentials without a closed-form solution class. See ClassicalProbability.ts.
   */
  protected calculateClassicalProbabilityDensity(
    potential: number[],
    energy: number,
    mass: number,
    xGrid: number[],
  ): number[] {
    return calculateClassicalProbabilityDensity(potential, energy, mass, xGrid);
  }

  /**
   * Abstract method for calculating bound states.
   * Subclasses must implement this method to perform the actual bound state calculations.
   */
  protected abstract calculateBoundStates(): void;

  /**
   * Potential energy (J) at the given positions (m): exactly the potential the solver used. For closed-form
   * potentials that is the analytical solution's own V(x); otherwise the screen model's potential. Views draw
   * this and tools use it, so nothing re-derives a potential that could drift from the one being solved.
   */
  public getPotentialEnergy(xGrid: readonly number[]): number[] {
    if (this.boundStateResult === undefined) {
      this.calculateBoundStates();
    }
    const analyticalSolution = this.solver.getAnalyticalSolution();
    if (analyticalSolution) {
      const potential = analyticalSolution.createPotential();
      return xGrid.map((x) => potential(x));
    }
    return this.calculatePotentialEnergy(xGrid);
  }

  /**
   * The screen model's potential energy (J) at the given positions (m), for potentials without a closed-form
   * solution class (double and multi-well). Use getPotentialEnergy, which prefers the solver's own potential.
   */
  protected abstract calculatePotentialEnergy(xGrid: readonly number[]): number[];

  /**
   * Get all bound state energies and wavefunctions for the current well.
   * @returns BoundStateResult with energies in joules, or null when no states are available
   */
  public getBoundStates(): BoundStateResult | null {
    if (this.boundStateResult === undefined) {
      this.calculateBoundStates();
    }
    return this.boundStateResult ?? null;
  }

  /** Shows the state selected on the energy chart, leaving any superposition. */
  public showSingleState(): void {
    this.superpositionTypeProperty.value = SuperpositionType.SINGLE;
    this.superpositionConfigProperty.value = SINGLE_STATE_CONFIG;
  }

  /** Selects a level (0-indexed) and shows it, also when it was already selected behind a superposition. */
  public selectEnergyLevel(index: number): void {
    this.selectedEnergyLevelIndexProperty.value = index;
    this.showSingleState();
  }

  /**
   * The coefficients of the chosen superposition on the given states. superpositionConfigProperty records what was
   * chosen, for the states bound at that moment; this carries the choice over to the current ones, so that presets
   * keep their meaning and Σ|cₙ|² stays 1 when the potential, the mass or the number of states changes.
   */
  public getSuperpositionConfigForBoundStates(states: BoundStateResult): SuperpositionConfig {
    const chosen = this.superpositionConfigProperty.value;
    const key = this.getSuperpositionKey();
    const cached = this.superpositionProjection;
    if (cached && cached.states === states && cached.chosen === chosen && cached.key === key) {
      return cached.config;
    }
    const config = this.createSuperpositionConfig(states);
    this.superpositionProjection = { states, chosen, key, config };
    return config;
  }

  /** Identifies the Properties, other than superpositionConfigProperty, that createSuperpositionConfig reads. */
  protected getSuperpositionKey(): string {
    return `${this.superpositionTypeProperty.value}:${this.selectedEnergyLevelIndexProperty.value}`;
  }

  /** Computes getSuperpositionConfigForBoundStates. Subclasses extend it with presets of their own. */
  protected createSuperpositionConfig(states: BoundStateResult): SuperpositionConfig {
    const type = this.superpositionTypeProperty.value;
    const chosen = this.superpositionConfigProperty.value;
    if (isSpatialPresetType(type)) {
      return createProjectedWavePacket(states, { ...chosen, type });
    }
    const count = states.energies.length;
    if (type === SuperpositionType.SINGLE || count < 2) {
      return { ...createEqualSuperposition(count, [this.selectedEnergyLevelIndexProperty.value]), type };
    }
    if (type === SuperpositionType.PSI_I_PSI_J) {
      // A state that is no longer bound is replaced by the highest one that is
      const [first, second] = chosen.stateIndices ?? [0, 1];
      const firstIndex = clamp(first, 0, count - 1);
      const secondIndex = clamp(second, 0, count - 1);
      const stateIndices: [number, number] = [
        firstIndex,
        secondIndex !== firstIndex ? secondIndex : firstIndex > 0 ? firstIndex - 1 : 1,
      ];
      return { ...createEqualSuperposition(count, stateIndices), type, stateIndices };
    }
    return createNormalizedConfig(chosen, count);
  }

  /**
   * Wavenumber-space distribution of one eigenstate, the Fourier transform of the solved ψ(x).
   * @returns k in rad/m and |φ(k)|² in m, or null if the state does not exist
   */
  public getWavenumberTransform(energyIndex: number): WavenumberTransform | null {
    const boundStates = this.getBoundStates();
    const psi = boundStates?.wavefunctions[energyIndex];
    if (!(boundStates && psi)) {
      return null;
    }
    let transform = this.wavenumberTransforms.get(energyIndex);
    if (transform === undefined) {
      transform = computeWavenumberTransform(boundStates.xGrid, psi);
      this.wavenumberTransforms.set(energyIndex, transform);
    }
    return transform;
  }

  /** Distribution over the angular wavenumber k = 2π/λ in nm⁻¹, with the physical quantities used by its chart. */
  public getWavenumberDistribution(energyIndex: number): {
    gridNm: number[];
    density: number[];
    average: number;
    spread: number;
    averageMomentum: number;
    uncertaintyProduct: number | null;
  } | null {
    const transform = this.getWavenumberTransform(energyIndex);
    if (!transform) {
      return null;
    }
    // rad/m → nm⁻¹; the density is rescaled so it still integrates to 1 over k in nm⁻¹
    const gridNm = transform.kGrid.map((k) => k / QuantumConstants.M_TO_NM);
    const density = transform.density.map((value) => value * QuantumConstants.M_TO_NM);
    const stats = calculateRMSStatistics(gridNm, density);
    if (!stats) {
      return null;
    }
    const positionStats = this.getPositionStatistics(energyIndex);
    return {
      gridNm,
      density,
      average: stats.avg,
      spread: stats.rms,
      averageMomentum: stats.avg * QuantumConstants.M_TO_NM * QuantumConstants.HBAR,
      uncertaintyProduct: positionStats ? positionStats.rms * stats.rms : null,
    };
  }

  /** Position mean and spread in nm for an eigenstate or the current superposition. */
  public getPositionStatistics(energyIndex: number, isSuperposition = false): { avg: number; rms: number } | null {
    const density = isSuperposition
      ? this.getTimeEvolvedSuperpositionInNmUnits(this.getTimeInSeconds())?.probabilityDensity
      : this.getWavefunctionInNmUnits(energyIndex + 1)?.probabilityDensity;
    return density ? this.getPositionStatisticsForDensity(density) : null;
  }

  /** Moments of model-produced density data, avoiding a second wavefunction evaluation in charts. */
  public getPositionStatisticsForDensity(densityNm: readonly number[]): { avg: number; rms: number } | null {
    const states = this.getBoundStates();
    return states
      ? calculateRMSStatistics(
          states.xGrid.map((x) => x * QuantumConstants.M_TO_NM),
          densityNm,
        )
      : null;
  }

  /** Time phase of one eigenstate, in radians. */
  public getEigenstatePhase(energyIndex: number): number | null {
    const energy = this.getBoundStates()?.energies[energyIndex];
    return energy === undefined ? null : -(energy * this.getTimeInSeconds()) / QuantumConstants.HBAR;
  }

  /** Complex components of a time-evolved eigenstate in nm units. */
  public getTimeEvolvedEigenstateInNmUnits(energyIndex: number): {
    realPart: number[];
    imagPart: number[];
  } | null {
    const wavefunction = this.getWavefunctionInNmUnits(energyIndex + 1)?.wavefunction;
    const phase = this.getEigenstatePhase(energyIndex);
    if (!wavefunction || phase === null) {
      return null;
    }
    const realFactor = Math.cos(phase);
    const imaginaryFactor = Math.sin(phase);
    return {
      realPart: wavefunction.map((psi) => psi * realFactor),
      imagPart: wavefunction.map((psi) => psi * imaginaryFactor),
    };
  }

  /**
   * Calculates the energy eigenvalues for the current well parameters.
   * @param n - The quantum number (1, 2, 3, ...)
   * @returns The energy in eV, or null when the state is unavailable
   */
  public getEnergyLevel(n: number): number | null {
    // Ensure bound states are calculated
    if (this.boundStateResult === undefined) {
      this.calculateBoundStates();
    }

    // Return energy for quantum number n (1-indexed)
    if (this.boundStateResult && n > 0 && n <= this.boundStateResult.energies.length) {
      const energyJoules = defined(this.boundStateResult.energies[n - 1]);
      return energyJoules * QuantumConstants.JOULES_TO_EV;
    }

    return null;
  }

  /**
   * Get all energy levels in eV.
   * @returns Array of energy levels in eV
   */
  public getEnergyLevels(): number[] {
    // Ensure bound states are calculated
    if (this.boundStateResult === undefined) {
      this.calculateBoundStates();
    }

    if (!this.boundStateResult?.energies) {
      return [];
    }

    // Convert all energies from Joules to eV
    return this.boundStateResult.energies.map((energyJoules) => energyJoules * QuantumConstants.JOULES_TO_EV);
  }

  /**
   * Get the wavefunction for a specific quantum number.
   * @param n - The quantum number (1, 2, 3, ...)
   * @returns Array of wavefunction values at grid points, or null if unavailable
   */
  public getWavefunction(n: number): number[] | null {
    if (this.boundStateResult === undefined) {
      this.calculateBoundStates();
    }

    if (this.boundStateResult && n > 0 && n <= this.boundStateResult.wavefunctions.length) {
      return defined(this.boundStateResult.wavefunctions[n - 1]);
    }

    return null;
  }

  /**
   * Get the wavefunction and probability density in nanometer units.
   * Converts from SI units (m^-1/2 and m^-1) to nm units (nm^-1/2 and nm^-1).
   *
   * @param n - The quantum number (1, 2, 3, ...)
   * @returns Object containing:
   *   - wavefunction: Array of wavefunction values in nm^-1/2
   *   - probabilityDensity: Array of probability density values in nm^-1
   *   - null if unavailable
   */
  public getWavefunctionInNmUnits(n: number): {
    wavefunction: number[];
    probabilityDensity: number[];
  } | null {
    const wavefunctionSI = this.getWavefunction(n);
    if (!wavefunctionSI) {
      return null;
    }

    // Convert wavefunction from m^-1/2 to nm^-1/2
    // For normalization to be preserved: ∫|ψ|² dx = 1
    // When dx → dx * M_TO_NM, then ψ → ψ / sqrt(M_TO_NM)
    const wavefunction = wavefunctionSI.map((psi) => psi / WAVEFUNCTION_M_TO_NM_DIVISOR);

    // Convert probability density from m^-1 to nm^-1
    // P(nm^-1) = |ψ(m^-1/2)|^2 / M_TO_NM
    const conversionFactorProbability = QuantumConstants.M_TO_NM;
    const probabilityDensity = wavefunctionSI.map((psi) => (psi * psi) / conversionFactorProbability);

    return {
      wavefunction,
      probabilityDensity,
    };
  }

  /**
   * Get the first derivative of the wavefunction for a specific quantum number.
   * Uses the analytical solution when available; otherwise central differences on the solved grid,
   * interpolated to each position (NaN where a position is not inside the grid's interior).
   * @param n - The quantum number (1, 2, 3, ...)
   * @param xGrid - Optional array of x positions in meters where derivatives should be evaluated.
   *                If not provided, uses the default grid from bound states.
   * @returns Array of first derivative values (in m^-3/2), or null if unavailable
   */
  public getWavefunctionFirstDerivative(n: number, xGrid?: readonly number[]): number[] | null {
    return this.getWavefunctionDerivative(n, xGrid, "first");
  }

  /**
   * Get the second derivative of the wavefunction for a specific quantum number.
   * Uses the analytical solution when available; otherwise central differences on the solved grid,
   * interpolated to each position (NaN where a position is not inside the grid's interior).
   * @param n - The quantum number (1, 2, 3, ...)
   * @param xGrid - Optional array of x positions in meters where derivatives should be evaluated.
   *                If not provided, uses the default grid from bound states.
   * @returns Array of second derivative values (in m^-5/2), or null if unavailable
   */
  public getWavefunctionSecondDerivative(n: number, xGrid?: readonly number[]): number[] | null {
    return this.getWavefunctionDerivative(n, xGrid, "second");
  }

  private getWavefunctionDerivative(
    n: number,
    xGrid: readonly number[] | undefined,
    order: "first" | "second",
  ): number[] | null {
    const boundStates = this.getBoundStates();
    const psi = boundStates?.wavefunctions[n - 1];
    if (!(boundStates && psi)) {
      return null;
    }
    const positions = [...(xGrid ?? boundStates.xGrid)];

    const analyticalSolution = this.solver.getAnalyticalSolution();
    if (analyticalSolution) {
      // stateIndex is 0-indexed
      return order === "first"
        ? analyticalSolution.calculateWavefunctionFirstDerivative(n - 1, positions)
        : analyticalSolution.calculateWavefunctionSecondDerivative(n - 1, positions);
    }

    return positions.map((x) => sampleOnGrid(boundStates.xGrid, psi, x)?.[order] ?? Number.NaN);
  }

  /**
   * Calculate the minimum and maximum values of a wavefunction in a given region.
   *
   * This method finds the extrema of an eigenstate wavefunction within the specified
   * spatial range. The analytical solution is sampled when there is one; otherwise the solved grid is
   * scanned and each extremum is refined to the vertex of the parabola through its three samples.
   *
   * @param n - The quantum number (1, 2, 3, ...)
   * @param xMinNm - Left boundary of the region in nanometers
   * @param xMaxNm - Right boundary of the region in nanometers
   * @param numPoints - Number of points to sample the analytical solution (default: 1000)
   * @returns Object containing min/max values (m^-1/2) and extrema positions in nm, or null if unavailable
   */
  public getWavefunctionMinMax(
    n: number,
    xMinNm: number,
    xMaxNm: number,
    numPoints?: number,
  ): { min: number; max: number; extremaPositions: number[] } | null {
    const boundStates = this.getBoundStates();
    const psi = boundStates?.wavefunctions[n - 1];
    if (!(boundStates && psi && n > 0)) {
      return null;
    }

    const xMinM = xMinNm * QuantumConstants.NM_TO_M;
    const xMaxM = xMaxNm * QuantumConstants.NM_TO_M;

    const analyticalSolution = this.solver.getAnalyticalSolution();
    if (analyticalSolution) {
      // stateIndex is 0-indexed
      const result = analyticalSolution.calculateWavefunctionMinMax(n - 1, xMinM, xMaxM, numPoints);
      return {
        min: result.min,
        max: result.max,
        extremaPositions: result.extremaPositions.map((xM) => xM * QuantumConstants.M_TO_NM),
      };
    }

    return findGridExtrema(boundStates.xGrid, psi, xMinM, xMaxM);
  }

  /**
   * Calculate the classical probability density for a given energy level.
   * This method provides a default implementation that can be overridden by subclasses.
   * @param energyIndex - Index of the energy level (0-indexed)
   * @returns Array of classical probability density values, or null if unavailable
   */
  public getClassicalProbabilityDensity(_energyIndex: number): number[] | null {
    // Subclasses must override this method to provide potential-specific implementations
    return null;
  }

  /**
   * Get the classical probability density in nanometer units.
   * Converts from SI units (m^-1) to nm units (nm^-1).
   *
   * @param energyIndex - Index of the energy level (0-indexed)
   * @returns Array of classical probability density values in nm^-1, or null if unavailable
   */
  public getClassicalProbabilityDensityInNmUnits(energyIndex: number): number[] | null {
    const classicalProbabilitySI = this.getClassicalProbabilityDensity(energyIndex);
    if (!classicalProbabilitySI) {
      return null;
    }

    // Convert classical probability density from m^-1 to nm^-1
    // For a density in units of [length]^-1:
    // P(nm^-1) = P(m^-1) * NM_TO_M = P(m^-1) / M_TO_NM
    // Example: For a 4nm well, P = 1/L = 0.25 nm^-1 = 0.25×10^9 m^-1
    const conversionFactor = QuantumConstants.NM_TO_M;
    return classicalProbabilitySI.map((p) => p * conversionFactor);
  }

  /**
   * Calculate the time-evolved superposition wavefunction.
   * Computes ψ(x,t) = Σ c_n * e^(iφ_n) * ψ_n(x) * e^(-iE_n*t/ℏ)
   *
   * The result is cached for the current bound states, superposition configuration and time, and shared
   * between callers, so the several views and tools that draw one frame evaluate it once.
   *
   * @param timeInSeconds - Current time in seconds
   * @returns Real part, imaginary part, magnitude and probability density (SI units), or null if bound
   *          states are not available
   */
  public getTimeEvolvedSuperposition(timeInSeconds: number): TimeEvolvedSuperposition | null {
    const boundStates = this.getBoundStates();
    if (!boundStates) {
      return null;
    }

    const config = this.getSuperpositionConfigForBoundStates(boundStates);
    const cached = this.superpositionCache;
    if (cached && cached.states === boundStates && cached.config === config && cached.timeInSeconds === timeInSeconds) {
      return cached.si;
    }

    const numPoints = boundStates.xGrid.length;
    const realPart = new Array<number>(numPoints).fill(0);
    const imagPart = new Array<number>(numPoints).fill(0);
    const magnitude = new Array<number>(numPoints);
    const probabilityDensity = new Array<number>(numPoints);

    for (let n = 0; n < config.amplitudes.length; n++) {
      const amplitude = defined(config.amplitudes[n]);
      const initialPhase = defined(config.phases[n]);

      if (amplitude === 0 || n >= boundStates.wavefunctions.length) {
        continue;
      }

      const eigenfunction = defined(boundStates.wavefunctions[n]);
      const energy = defined(boundStates.energies[n]);

      // Total phase: initial phase φ_n plus the time evolution phase −E_n t/ℏ
      const totalPhase = initialPhase - (energy * timeInSeconds) / QuantumConstants.HBAR;

      // Complex coefficient: c_n * e^(i*totalPhase)
      const realCoeff = amplitude * Math.cos(totalPhase);
      const imagCoeff = amplitude * Math.sin(totalPhase);

      for (let i = 0; i < numPoints; i++) {
        realPart[i] = defined(realPart[i]) + realCoeff * defined(eigenfunction[i]);
        imagPart[i] = defined(imagPart[i]) + imagCoeff * defined(eigenfunction[i]);
      }
    }

    let maxMagnitude = 0;
    for (let i = 0; i < numPoints; i++) {
      const density = defined(realPart[i]) * defined(realPart[i]) + defined(imagPart[i]) * defined(imagPart[i]);
      probabilityDensity[i] = density;
      magnitude[i] = Math.sqrt(density);
      maxMagnitude = Math.max(maxMagnitude, defined(magnitude[i]));
    }

    const si: TimeEvolvedSuperposition = { realPart, imagPart, magnitude, probabilityDensity, maxMagnitude };
    this.superpositionCache = { states: boundStates, config, timeInSeconds, si, nm: null };
    return si;
  }

  /**
   * The time-evolved superposition in nanometer units: wave function components in nm^-1/2 and the
   * probability density in nm^-1. Cached alongside getTimeEvolvedSuperposition.
   *
   * @param timeInSeconds - Current time in seconds
   * @returns The superposition in nm units, or null if bound states are not available
   */
  public getTimeEvolvedSuperpositionInNmUnits(timeInSeconds: number): TimeEvolvedSuperposition | null {
    const si = this.getTimeEvolvedSuperposition(timeInSeconds);
    if (!si) {
      return null;
    }
    const cache = defined(this.superpositionCache);
    if (cache.nm) {
      return cache.nm;
    }

    // ψ(nm^-1/2) = ψ(m^-1/2) / sqrt(M_TO_NM) preserves ∫|ψ|² dx = 1; P(nm^-1) = P(m^-1) / M_TO_NM
    const toNm = (value: number) => value / WAVEFUNCTION_M_TO_NM_DIVISOR;
    cache.nm = {
      realPart: si.realPart.map(toNm),
      imagPart: si.imagPart.map(toNm),
      magnitude: si.magnitude.map(toNm),
      probabilityDensity: si.probabilityDensity.map((value) => value / QuantumConstants.M_TO_NM),
      maxMagnitude: toNm(si.maxMagnitude),
    };
    return cache.nm;
  }

  /**
   * Calculate the probability of finding the particle in a specified region.
   * Uses trapezoidal integration of the probability density.
   *
   * For single eigenstate: Uses |ψ_n(x)|²
   * For superposition: Uses time-evolved superposition probability density
   *
   * @param xStartNm - Start x position in nanometers
   * @param xEndNm - End x position in nanometers
   * @param energyIndex - Energy level index (0-indexed) for single eigenstate
   * @param timeInSeconds - Current time in seconds (for superposition)
   * @param isSuperposition - Whether to calculate for superposition or single state
   * @returns Probability as a percentage (0-100), or null if not available
   */
  public getProbabilityInRegion(
    xStartNm: number,
    xEndNm: number,
    energyIndex: number,
    timeInSeconds: number,
    isSuperposition: boolean,
  ): number | null {
    const boundStates = this.getBoundStates();
    if (!boundStates) {
      return null;
    }

    let probabilityDensity: readonly number[];

    if (isSuperposition) {
      // Calculate time-evolved superposition probability density
      const superposition = this.getTimeEvolvedSuperposition(timeInSeconds);
      if (!superposition) {
        return null;
      }
      probabilityDensity = superposition.probabilityDensity;
    } else {
      // Single eigenstate
      if (energyIndex < 0 || energyIndex >= boundStates.wavefunctions.length) {
        return null;
      }

      const wavefunction = defined(boundStates.wavefunctions[energyIndex]);
      probabilityDensity = wavefunction.map((psi) => psi * psi);
    }

    // Integrate probability density in the region using trapezoidal rule
    const xGrid = boundStates.xGrid;
    let probability = 0;

    for (let i = 0; i < xGrid.length - 1; i++) {
      const x1 = defined(xGrid[i]) * QuantumConstants.M_TO_NM; // Convert to nm
      const x2 = defined(xGrid[i + 1]) * QuantumConstants.M_TO_NM;

      // Check if this segment overlaps with our region
      if (x2 >= xStartNm && x1 <= xEndNm) {
        // Calculate overlap
        const segmentStart = Math.max(x1, xStartNm);
        const segmentEnd = Math.min(x2, xEndNm);

        if (segmentEnd > segmentStart) {
          // Linearly interpolate probability density values at segment boundaries
          const t1 = (segmentStart - x1) / (x2 - x1);
          const t2 = (segmentEnd - x1) / (x2 - x1);

          const p1 = defined(probabilityDensity[i]) * (1 - t1) + defined(probabilityDensity[i + 1]) * t1;
          const p2 = defined(probabilityDensity[i]) * (1 - t2) + defined(probabilityDensity[i + 1]) * t2;

          // Trapezoidal rule
          const dx = segmentEnd - segmentStart;
          probability += 0.5 * (p1 + p2) * dx * QuantumConstants.NM_TO_M;
        }
      }
    }

    // Convert to percentage
    return probability * 100;
  }

  /**
   * Get the wavefunction value and derivatives at a specific position.
   * Uses analytical derivatives when available; otherwise central differences on the solved grid.
   *
   * @param energyIndex - Energy level index (0-indexed)
   * @param xNm - Position in nanometers
   * @returns Object with wavefunction value and derivatives in nm units, or null if unavailable
   */
  public getWavefunctionAtPosition(
    energyIndex: number,
    xNm: number,
  ): {
    value: number;
    firstDerivative: number;
    secondDerivative: number;
  } | null {
    const boundStates = this.getBoundStates();
    const wavefunction = boundStates?.wavefunctions[energyIndex];
    if (!(boundStates && wavefunction && energyIndex >= 0)) {
      return null;
    }

    const xInM = xNm * QuantumConstants.NM_TO_M;

    // The closed form when there is one; otherwise values and central differences on the solved grid, which
    // are null outside its interior
    const analyticalSolution = this.solver.getAnalyticalSolution();
    const sample = analyticalSolution
      ? {
          value: defined(analyticalSolution.calculateWavefunction(energyIndex, [xInM])[0]),
          first: defined(analyticalSolution.calculateWavefunctionFirstDerivative(energyIndex, [xInM])[0]),
          second: defined(analyticalSolution.calculateWavefunctionSecondDerivative(energyIndex, [xInM])[0]),
        }
      : sampleOnGrid(boundStates.xGrid, wavefunction, xInM);
    if (!sample) {
      return null;
    }

    // m → nm: ψ → ψ / M_TO_NM^(1/2), dψ/dx → (dψ/dx) / M_TO_NM^(3/2), d²ψ/dx² → (d²ψ/dx²) / M_TO_NM^(5/2)
    const value = sample.value / WAVEFUNCTION_M_TO_NM_DIVISOR;
    const firstDerivative = sample.first / QuantumConstants.M_TO_NM ** 1.5;
    const secondDerivative = sample.second / QuantumConstants.M_TO_NM ** 2.5;

    // A degenerate solution (e.g. a collapsed grid) can yield non-finite values; report "unavailable"
    if (!(Number.isFinite(value) && Number.isFinite(firstDerivative) && Number.isFinite(secondDerivative))) {
      return null;
    }

    return { value, firstDerivative, secondDerivative };
  }
}

/** Coefficients with equal weight on the given states (those that exist) and zero phase. */
function createEqualSuperposition(
  count: number,
  indices: readonly number[],
): Pick<SuperpositionConfig, "amplitudes" | "phases"> {
  const amplitudes = new Array<number>(count).fill(0);
  for (const index of indices) {
    if (index < count) {
      amplitudes[index] = 1 / Math.sqrt(indices.length);
    }
  }
  return { amplitudes, phases: new Array<number>(count).fill(0) };
}

/** The config restricted to the first `count` states and normalized; the ground state when none of its states remain. */
function createNormalizedConfig(config: SuperpositionConfig, count: number): SuperpositionConfig {
  const kept = Array.from({ length: count }, (_, n) => config.amplitudes[n] ?? 0);
  const norm = Math.hypot(...kept);
  return {
    ...config,
    amplitudes: norm > 0 ? kept.map((amplitude) => amplitude / norm) : kept.map((_, n) => (n === 0 ? 1 : 0)),
    phases: kept.map((_, n) => config.phases[n] ?? 0),
  };
}

/**
 * ψ, ψ′ and ψ″ at x (m) from a wave function sampled on a uniform grid (m): the value is linearly interpolated,
 * and the derivatives are central differences at the two grid points bracketing x, interpolated to x.
 * Null unless x lies in the grid's interior, where both central differences exist.
 */
function sampleOnGrid(
  xGrid: readonly number[],
  psi: readonly number[],
  x: number,
): { value: number; first: number; second: number } | null {
  const count = xGrid.length;
  if (count < 4) {
    return null;
  }
  const h = defined(xGrid[1]) - defined(xGrid[0]);
  const i1 = Math.floor((x - defined(xGrid[0])) / h);
  if (!(i1 >= 1 && i1 <= count - 3)) {
    return null;
  }
  const t = (x - defined(xGrid[i1])) / h;
  const firstAt = (i: number) => (defined(psi[i + 1]) - defined(psi[i - 1])) / (2 * h);
  const secondAt = (i: number) => (defined(psi[i - 1]) - 2 * defined(psi[i]) + defined(psi[i + 1])) / (h * h);
  return {
    value: defined(psi[i1]) * (1 - t) + defined(psi[i1 + 1]) * t,
    first: firstAt(i1) * (1 - t) + firstAt(i1 + 1) * t,
    second: secondAt(i1) * (1 - t) + secondAt(i1 + 1) * t,
  };
}

/** Extrema below this fraction of max |ψ| are tail noise, not features of the state. */
const GRID_EXTREMUM_RELATIVE_THRESHOLD = 1e-3;

/**
 * Minimum, maximum (m^-1/2) and local-extremum positions (nm) of a sampled wave function between xMin and
 * xMax (m). Each extremum is placed at the vertex of the parabola through its three samples.
 */
function findGridExtrema(
  xGrid: readonly number[],
  psi: readonly number[],
  xMin: number,
  xMax: number,
): { min: number; max: number; extremaPositions: number[] } {
  let min = Infinity;
  let max = -Infinity;
  let maxAbs = 0;
  for (let i = 0; i < psi.length; i++) {
    maxAbs = Math.max(maxAbs, Math.abs(defined(psi[i])));
    if (defined(xGrid[i]) >= xMin && defined(xGrid[i]) <= xMax) {
      min = Math.min(min, defined(psi[i]));
      max = Math.max(max, defined(psi[i]));
    }
  }

  const extremaPositions: number[] = [];
  for (let i = 1; i < psi.length - 1; i++) {
    const x = defined(xGrid[i]);
    if (x < xMin || x > xMax || Math.abs(defined(psi[i])) < GRID_EXTREMUM_RELATIVE_THRESHOLD * maxAbs) {
      continue;
    }
    const left = defined(psi[i]) - defined(psi[i - 1]);
    const right = defined(psi[i + 1]) - defined(psi[i]);
    if (left * right < 0) {
      const h = defined(xGrid[i + 1]) - x;
      const curvature = defined(psi[i - 1]) - 2 * defined(psi[i]) + defined(psi[i + 1]);
      const offset = curvature === 0 ? 0 : (h * (defined(psi[i - 1]) - defined(psi[i + 1]))) / (2 * curvature);
      extremaPositions.push((x + offset) * QuantumConstants.M_TO_NM);
    }
  }
  return { min, max, extremaPositions };
}
