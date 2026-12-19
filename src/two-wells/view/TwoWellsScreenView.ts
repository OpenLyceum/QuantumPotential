/**
 * TwoWellsScreenView is the main view for the Two Wells screen.
 * It displays a double quantum potential well and demonstrates quantum tunneling.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { ScreenViewOptions } from "scenerystack/sim";
import { PotentialType } from "../../common/model/PotentialFunction.js";
import { BaseScreenView, type ScreenStringProperties } from "../../common/view/BaseScreenView.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { TwoWellsModel } from "../model/TwoWellsModel.js";
import { TwoWellsViewState } from "./TwoWellsViewState.js";

const infoStrings = StringManager.getInstance().getInfoStrings();

export class TwoWellsScreenView extends BaseScreenView {
  private readonly viewState: TwoWellsViewState;

  public constructor(model: TwoWellsModel, options?: ScreenViewOptions) {
    super(
      model,
      {
        screenDescriptionStringProperty:
          StringManager.getInstance().getTwoWellsA11yStrings().screenSummary.playAreaStringProperty,
      },
      options,
    );

    // Create the view state for display properties
    this.viewState = new TwoWellsViewState();

    // Create the standard quantum well layout with custom control panel options
    // - Hide particle mass slider
    // - Allow square and smooth Pöschl–Teller double wells
    this.createStandardLayout(model, this.viewState, {
      showParticleMass: false,
      allowedPotentialTypes: [PotentialType.DOUBLE_SQUARE_WELL, PotentialType.DOUBLE_POSCHL_TELLER],
    });
  }

  /**
   * Get screen-specific string properties for creating dialog content.
   */
  protected getScreenStringProperties(): ScreenStringProperties {
    return {
      titleStringProperty: StringManager.getInstance().getScreenNames().twoWellsStringProperty,
      descriptionStringProperty: infoStrings.twoWells.descriptionStringProperty,
      keyConceptsStringProperty: infoStrings.twoWells.keyConceptsStringProperty,
      interactionsStringProperty: infoStrings.twoWells.interactionsStringProperty,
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
