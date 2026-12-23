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
import type { SuperpositionType } from "../../model/SuperpositionType.js";
import { QuantumPotentialDescriber } from "./QuantumPotentialDescriber.js";

const a11y = StringManager.getInstance().getA11yStrings().common;

/** Parameters whose changes are announced. */
type AnnouncedParameter = "particleMass" | "wellWidth" | "wellDepth";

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

  // What changed since the states were last solved, to be announced when they are solved again
  private pendingAnnouncement: AnnouncedParameter | "potentialType" | null = null;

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

    // A changed parameter is announced once the states have been solved for it, so that the count and energies in
    // the announcement belong to the new potential
    this.model.potentialTypeProperty.lazyLink(
      () => {
        this.pendingAnnouncement = "potentialType";
      },
      { disposer: this },
    );
    const announceWhenSolved = (parameter: AnnouncedParameter) => () => {
      // Switching potentials also changes its parameters, which the potential's own announcement covers
      if (this.pendingAnnouncement !== "potentialType") {
        this.pendingAnnouncement = parameter;
      }
    };
    this.model.particleMassProperty.lazyLink(announceWhenSolved("particleMass"), { disposer: this });
    this.model.wellWidthProperty.lazyLink(announceWhenSolved("wellWidth"), { disposer: this });
    this.model.wellDepthProperty.lazyLink(announceWhenSolved("wellDepth"), { disposer: this });
    this.model.potentialRevisionProperty.lazyLink(this.announcePendingChange);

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
  }

  private readonly announcePendingChange = (): void => {
    const pending = this.pendingAnnouncement;
    this.pendingAnnouncement = null;
    if (pending === "potentialType") {
      this.alertPotentialTypeChange();
    } else if (pending !== null) {
      this.debouncedParameterAlert(pending, 500);
    }
  };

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
   * Alert that the potential type has changed, with the states it binds.
   */
  private alertPotentialTypeChange(): void {
    this.cancelDebouncedAlert(); // about a parameter of the previous potential

    const energyLevels = this.model.getEnergyLevels();
    this.potentialTypeUtterance.alert = QuantumPotentialDescriber.createPotentialTypeAnnouncement(
      this.model.potentialTypeProperty.value,
      energyLevels.length,
      energyLevels[0],
      this.model.getBoundStates()?.isTruncated,
    );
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
   * Announces a parameter's value and its effect once it has stopped changing (a slider drag changes it
   * continuously). The text is made then, from the states of that moment.
   */
  private debouncedParameterAlert(parameter: AnnouncedParameter, delay: number): void {
    this.cancelDebouncedAlert();

    // biome-ignore lint/plugin/no-native-timer: async host/hardware delay (not sim step)
    this.debouncedAlertTimer = window.setTimeout(() => {
      this.debouncedAlertTimer = null;
      this.parameterUtterance.alert = this.createParameterAnnouncement(parameter);
      this.alertNode.addAccessibleContextResponse(this.parameterUtterance);
    }, delay);
  }

  private createParameterAnnouncement(parameter: AnnouncedParameter): string {
    const states = this.model.getBoundStates();
    const stateCount = QuantumPotentialDescriber.describeBoundStateCount(
      states?.energies.length ?? 0,
      states?.isTruncated,
    );
    switch (parameter) {
      case "particleMass":
        return QuantumPotentialDescriber.createParameterChangeAnnouncement(
          "particleMass",
          this.model.particleMassProperty.value,
          "electronMasses",
          a11y.energyLevelsRecalculatedStringProperty.value,
        );
      case "wellWidth":
        return QuantumPotentialDescriber.createParameterChangeAnnouncement(
          "wellWidth",
          this.model.wellWidthProperty.value,
          "nanometers",
          stateCount,
        );
      case "wellDepth":
        return QuantumPotentialDescriber.createParameterChangeAnnouncement(
          "wellDepth",
          this.model.wellDepthProperty.value,
          "electronVolts",
          stateCount,
        );
    }
  }

  private cancelDebouncedAlert(): void {
    if (this.debouncedAlertTimer !== null) {
      clearTimeout(this.debouncedAlertTimer);
      this.debouncedAlertTimer = null;
    }
  }

  /**
   * Cancel any queued timer. The Axon disposer unlinks the other model listeners.
   */
  public override dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.cancelDebouncedAlert();
    this.model.potentialRevisionProperty.unlink(this.announcePendingChange);
    super.dispose();
  }
}
