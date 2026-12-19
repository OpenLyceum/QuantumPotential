/**
 * OneWellScreenView is the main view for the One Well screen.
 * It displays a single quantum potential well and its wave functions.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { ScreenViewOptions } from "scenerystack/sim";
import { PotentialType } from "../../common/model/PotentialFunction.js";
import { BaseScreenView, type ScreenStringProperties } from "../../common/view/BaseScreenView.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { OneWellModel } from "../model/OneWellModel.js";
import { OneWellViewState } from "./OneWellViewState.js";

const infoStrings = StringManager.getInstance().getInfoStrings();

export class OneWellScreenView extends BaseScreenView {
  private readonly viewState: OneWellViewState;

  public constructor(model: OneWellModel, options?: ScreenViewOptions) {
    super(
      model,
      {
        screenDescriptionStringProperty:
          StringManager.getInstance().getOneWellA11yStrings().screenSummary.playAreaStringProperty,
      },
      options,
    );

    // Create the view state for display properties
    this.viewState = new OneWellViewState();

    // Create the standard quantum well layout, excluding Double Square Well
    // which is meant for the Two Wells screen
    const allowedPotentials = [
      PotentialType.INFINITE_WELL,
      PotentialType.FINITE_WELL,
      PotentialType.HARMONIC_OSCILLATOR,
      PotentialType.MORSE,
      PotentialType.POSCHL_TELLER,
      PotentialType.ROSEN_MORSE,
      PotentialType.ECKART,
      PotentialType.ASYMMETRIC_TRIANGLE,
      PotentialType.TRIANGULAR,
      PotentialType.COULOMB_1D,
    ];

    this.createStandardLayout(model, this.viewState, {
      allowedPotentialTypes: allowedPotentials,
    });
  }

  /**
   * Get screen-specific string properties for creating dialog content.
   */
  protected getScreenStringProperties(): ScreenStringProperties {
    return {
      titleStringProperty: StringManager.getInstance().getScreenNames().oneWellStringProperty,
      descriptionStringProperty: infoStrings.oneWell.descriptionStringProperty,
      keyConceptsStringProperty: infoStrings.oneWell.keyConceptsStringProperty,
      interactionsStringProperty: infoStrings.oneWell.interactionsStringProperty,
    };
  }

  /**
   * Get the common "Key Concepts" title string property.
   */
  protected getKeyConceptsTitleStringProperty(): TReadOnlyProperty<string> {
    return infoStrings.keyConceptsStringProperty;
  }

  /**
   * Get the common "Interactions" title string property.
   */
  protected getInteractionsTitleStringProperty(): TReadOnlyProperty<string> {
    return infoStrings.interactionsStringProperty;
  }

  /**
   * Resets the screen view to its initial state.
   */
  public override reset(): void {
    super.reset();
    this.viewState.reset();
  }
}
