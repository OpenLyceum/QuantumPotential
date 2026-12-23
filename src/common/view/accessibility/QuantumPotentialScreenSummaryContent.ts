/**
 * QuantumPotentialScreenSummaryContent.ts
 *
 * The PDOM screen summary that every Quantum Potential ScreenView reads first: the screen's purpose,
 * the controls, and a live description of the current state that updates with the model and the locale.
 * The current details are two paragraphs: the selected eigenstate of the chosen potential, then the
 * particle mass and well width.
 */
import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { toFixed } from "scenerystack/dot";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { StringManager } from "../../../i18n/StringManager.js";
import type { BaseModel } from "../../model/BaseModel.js";
import { QuantumPotentialDescriber } from "./QuantumPotentialDescriber.js";

/**
 * Options for screen summary content.
 */
export type ScreenSummaryOptions = {
  // What this screen is for; read first in the screen summary's play-area paragraph
  screenDescriptionStringProperty: TReadOnlyProperty<string>;
};

export class QuantumPotentialScreenSummaryContent extends ScreenSummaryContent {
  private readonly currentStateProperty: TReadOnlyProperty<string>;
  private readonly parametersProperty: TReadOnlyProperty<string>;

  public constructor(model: BaseModel, options: ScreenSummaryOptions) {
    const summaryStrings = StringManager.getInstance().getA11yStrings().common.screenSummary;

    // Live description of the current state, rebuilt when the states have been solved again: potentialTypeProperty
    // changes before that, and reading the levels then would pair the new name with the old energies. The locale string Properties are dependencies so the
    // sentence is rebuilt on a language change as well as on a model change.
    const currentStateProperty = new DerivedProperty(
      [
        model.potentialRevisionProperty,
        model.selectedEnergyLevelIndexProperty,
        summaryStrings.currentStatePatternStringProperty,
        summaryStrings.currentStateNoStatesPatternStringProperty,
      ],
      (_revision, levelIndex, currentStatePattern, noStatesPattern) => {
        const energyLevels = model.getEnergyLevels();
        const potential = QuantumPotentialDescriber.getPotentialTypeName(model.potentialTypeProperty.value);

        // The selection can briefly exceed the level count until the model clamps it on its next step
        const energy = energyLevels[levelIndex];
        if (energy === undefined) {
          return StringUtils.fillIn(noStatesPattern, { potential: potential });
        }

        return StringUtils.fillIn(currentStatePattern, {
          potential: potential,
          level: levelIndex + 1,
          total: energyLevels.length,
          energy: toFixed(energy, 3),
        });
      },
    );

    const parametersProperty = new DerivedProperty(
      [model.particleMassProperty, model.wellWidthProperty, summaryStrings.parametersPatternStringProperty],
      (mass, width, pattern) => StringUtils.fillIn(pattern, { mass: toFixed(mass, 2), width: toFixed(width, 2) }),
    );

    super({
      playAreaContent: options.screenDescriptionStringProperty,
      controlAreaContent: summaryStrings.controlAreaStringProperty,
      currentDetailsContent: [currentStateProperty, parametersProperty],
      interactionHintContent: summaryStrings.interactionHintStringProperty,
    });

    this.currentStateProperty = currentStateProperty;
    this.parametersProperty = parametersProperty;
  }

  public override dispose(): void {
    this.currentStateProperty.dispose();
    this.parametersProperty.dispose();
    super.dispose();
  }
}
