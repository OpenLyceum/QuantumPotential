/**
 * QuantumPotentialAlerter manages live announcements to screen readers.
 * It uses the global voicing utterance queue from scenery to provide
 * non-visual feedback for state changes.
 */

import { Disposable } from "scenerystack/axon";
import { AriaLiveAnnouncer, Utterance, UtteranceQueue } from "scenerystack/utterance-queue";

// Create a global utteranceQueue instance for accessibility announcements
// Using AriaLiveAnnouncer for screen reader support via aria-live regions
const utteranceQueue = new UtteranceQueue(new AriaLiveAnnouncer());

import stringManager from "../../../i18n/StringManager.js";
import type { BaseModel } from "../../model/BaseModel.js";
import type { PotentialType } from "../../model/PotentialFunction.js";
import type { SuperpositionType } from "../../model/SuperpositionType.js";
import { QuantumPotentialDescriber } from "./QuantumPotentialDescriber.js";

const a11y = stringManager.getA11yStrings();

export class QuantumPotentialAlerter extends Disposable {
  private readonly model: BaseModel;
  private debouncedAlertTimer: number | null = null;

  public constructor(model: BaseModel) {
    super();
    this.model = model;
    this.setupAlerts();
  }

  /**
   * Set up listeners for important state changes that should be announced.
   */
  private setupAlerts(): void {
    // Energy level changes
    this.model.selectedEnergyLevelIndexProperty.lazyLink(
      (level: number) => {
        this.alertEnergyLevelChange(level);
      },
      { disposer: this },
    );

    // Potential type changes
    this.model.potentialTypeProperty.lazyLink(
      (newType: PotentialType) => {
        this.alertPotentialTypeChange(newType);
      },
      { disposer: this },
    );

    // Superposition type changes
    this.model.superpositionTypeProperty.lazyLink(
      (newType: SuperpositionType) => {
        this.alertSuperpositionTypeChange(newType);
      },
      { disposer: this },
    );

    // Play/pause state
    this.model.isPlayingProperty.lazyLink(
      (isPlaying: boolean) => {
        this.alertPlaybackStateChange(isPlaying);
      },
      { disposer: this },
    );

    // Mass changes (debounced)
    this.model.particleMassProperty.lazyLink(
      (mass: number) => {
        this.debouncedAlert(
          QuantumPotentialDescriber.createParameterChangeAnnouncement(
            "particleMass",
            mass,
            "electronMasses",
            a11y.energyLevelsRecalculatedStringProperty.value,
          ),
          500,
        );
      },
      { disposer: this },
    );

    // Width changes (debounced)
    this.model.wellWidthProperty.lazyLink(
      (width: number) => {
        const numLevels = this.model.getEnergyLevels().length;
        this.debouncedAlert(
          QuantumPotentialDescriber.createParameterChangeAnnouncement(
            "wellWidth",
            width,
            "nanometers",
            QuantumPotentialDescriber.describeBoundStateCount(numLevels),
          ),
          500,
        );
      },
      { disposer: this },
    );

    // Depth changes (debounced)
    this.model.wellDepthProperty.lazyLink(
      (depth: number) => {
        const numLevels = this.model.getEnergyLevels().length;
        this.debouncedAlert(
          QuantumPotentialDescriber.createParameterChangeAnnouncement(
            "wellDepth",
            depth,
            "electronVolts",
            QuantumPotentialDescriber.describeBoundStateCount(numLevels),
          ),
          500,
        );
      },
      { disposer: this },
    );
  }

  /**
   * Alert when energy level selection changes.
   */
  private alertEnergyLevelChange(level: number): void {
    const energyLevels = this.model.getEnergyLevels();
    const energy = energyLevels[level];
    if (energy === undefined) {
      return; // No states, or a selection the model has not clamped yet
    }

    const announcement = QuantumPotentialDescriber.createEnergyLevelAnnouncement(level, energy, energyLevels.length);

    utteranceQueue.addToBack(new Utterance({ alert: announcement }));
  }

  /**
   * Alert when potential type changes.
   */
  private alertPotentialTypeChange(potentialType: PotentialType): void {
    const energyLevels = this.model.getEnergyLevels();
    const numLevels = energyLevels.length;
    const groundEnergy = numLevels > 0 ? energyLevels[0] : undefined;

    const announcement = QuantumPotentialDescriber.createPotentialTypeAnnouncement(
      potentialType,
      numLevels,
      groundEnergy,
    );

    utteranceQueue.addToBack(new Utterance({ alert: announcement }));
  }

  /**
   * Alert when superposition type changes.
   */
  private alertSuperpositionTypeChange(superpositionType: SuperpositionType): void {
    const description = QuantumPotentialDescriber.getSuperpositionTypeDescriptionProperty(superpositionType).value;
    utteranceQueue.addToBack(new Utterance({ alert: description }));
  }

  /**
   * Alert when playback state changes.
   */
  private alertPlaybackStateChange(isPlaying: boolean): void {
    const alert = isPlaying ? a11y.simulationPlayingStringProperty.value : a11y.simulationPausedStringProperty.value;
    utteranceQueue.addToBack(new Utterance({ alert }));
  }

  /**
   * Alert that simulation was reset.
   */
  public alertResetAll(): void {
    const alert = a11y.simulationResetStringProperty.value;
    utteranceQueue.addToBack(new Utterance({ alert }));
  }

  /**
   * Helper for debounced alerts (to avoid spamming during continuous slider changes).
   */
  private debouncedAlert(message: string, delay: number): void {
    if (this.debouncedAlertTimer !== null) {
      clearTimeout(this.debouncedAlertTimer);
    }

    // biome-ignore lint/plugin/no-native-timer: async host/hardware delay (not sim step)
    this.debouncedAlertTimer = window.setTimeout(() => {
      utteranceQueue.addToBack(new Utterance({ alert: message }));
      this.debouncedAlertTimer = null;
    }, delay);
  }

  /**
   * Cancel any queued timer. The Axon disposer unlinks all seven model listeners.
   */
  public override dispose(): void {
    if (this.isDisposed) {
      return;
    }
    if (this.debouncedAlertTimer !== null) {
      clearTimeout(this.debouncedAlertTimer);
      this.debouncedAlertTimer = null;
    }
    super.dispose();
  }
}
