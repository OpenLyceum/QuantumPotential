/**
 * QuantumPotentialAlerter manages accessible context responses for screen readers
 * via SceneryStack's ParallelDOM (`addAccessibleContextResponse`) with reused
 * `Utterance` instances so rapid state changes replace prior alerts cleanly.
 */

import { Disposable } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import type { Node } from "scenerystack/scenery";
import { Utterance } from "scenerystack/utterance-queue";
import { StringManager } from "../../../i18n/StringManager.js";
import type { BaseModel } from "../../model/BaseModel.js";
import type { PotentialType } from "../../model/PotentialFunction.js";
import type { SuperpositionType } from "../../model/SuperpositionType.js";
import { QuantumPotentialDescriber } from "./QuantumPotentialDescriber.js";

const a11y = StringManager.getInstance().getA11yStrings().common;

export class QuantumPotentialAlerter extends Disposable {
  private readonly model: BaseModel;
  private readonly alertNode: Node;
  private readonly energyLevelUtterance = new Utterance();
  private readonly potentialTypeUtterance = new Utterance();
  private readonly superpositionUtterance = new Utterance();
  private readonly playbackUtterance = new Utterance();
  private readonly parameterUtterance = new Utterance();
  private readonly resetUtterance = new Utterance();
  private debouncedAlertTimer: number | null = null;

  public constructor(model: BaseModel, alertNode: Node) {
    super();
    this.model = model;
    this.alertNode = alertNode;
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

    this.energyLevelUtterance.alert = announcement;
    this.alertNode.addAccessibleContextResponse(this.energyLevelUtterance);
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

    this.potentialTypeUtterance.alert = announcement;
    this.alertNode.addAccessibleContextResponse(this.potentialTypeUtterance);
  }

  /**
   * Alert when superposition type changes.
   */
  private alertSuperpositionTypeChange(superpositionType: SuperpositionType): void {
    this.superpositionUtterance.alert = StringUtils.fillIn(a11y.superpositionChangedPatternStringProperty.value, {
      name: QuantumPotentialDescriber.getSuperpositionTypeNameProperty(superpositionType).value,
      description: QuantumPotentialDescriber.getSuperpositionTypeDescriptionProperty(superpositionType).value,
    });
    this.alertNode.addAccessibleContextResponse(this.superpositionUtterance);
  }

  /**
   * Alert when playback state changes.
   */
  private alertPlaybackStateChange(isPlaying: boolean): void {
    this.playbackUtterance.alert = isPlaying
      ? a11y.simulationPlayingStringProperty
      : a11y.simulationPausedStringProperty;
    this.alertNode.addAccessibleContextResponse(this.playbackUtterance);
  }

  /**
   * Alert that simulation was reset.
   */
  public alertResetAll(): void {
    this.resetUtterance.alert = a11y.simulationResetStringProperty;
    this.alertNode.addAccessibleContextResponse(this.resetUtterance);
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
      this.parameterUtterance.alert = message;
      this.alertNode.addAccessibleContextResponse(this.parameterUtterance);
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
