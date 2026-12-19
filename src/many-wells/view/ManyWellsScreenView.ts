/**
 * ManyWellsScreenView is the main view for the Many Wells screen.
 * It displays multiple quantum potential wells (1-10) with two potential types:
 * - Multi-square well (generalization of double square well)
 * - Multi-Pöschl–Teller (multiple smooth wells)
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { ScreenViewOptions } from "scenerystack/sim";
import { PotentialType } from "../../common/model/PotentialFunction.js";
import { BaseScreenView, type ScreenStringProperties } from "../../common/view/BaseScreenView.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { ManyWellsModel } from "../model/ManyWellsModel.js";
import { ManyWellsViewState } from "./ManyWellsViewState.js";

const infoStrings = StringManager.getInstance().getInfoStrings();

export class ManyWellsScreenView extends BaseScreenView {
  private readonly viewState: ManyWellsViewState;

  public constructor(model: ManyWellsModel, options?: ScreenViewOptions) {
    super(
      model,
      {
        screenDescriptionStringProperty:
          StringManager.getInstance().getManyWellsA11yStrings().screenSummary.playAreaStringProperty,
      },
      options,
    );

    // Create the view state for display properties
    this.viewState = new ManyWellsViewState();

    // Create the standard quantum well layout with custom control panel options
    // - Hide particle mass slider (use electron mass for simplicity)
    // - Allow Multi-Square Well and Multi-Pöschl–Teller potential types
    // - Show number of wells slider (1-10)
    this.createStandardLayout(model, this.viewState, {
      showParticleMass: false,
      allowedPotentialTypes: [PotentialType.MULTI_SQUARE_WELL, PotentialType.MULTI_POSCHL_TELLER],
    });
  }

  /**
   * Get screen-specific string properties for creating dialog content.
   */
  protected getScreenStringProperties(): ScreenStringProperties {
    return {
      titleStringProperty: StringManager.getInstance().getScreenNames().manyWellsStringProperty,
      descriptionStringProperty: infoStrings.manyWells.descriptionStringProperty,
      keyConceptsStringProperty: infoStrings.manyWells.keyConceptsStringProperty,
      interactionsStringProperty: infoStrings.manyWells.interactionsStringProperty,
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
