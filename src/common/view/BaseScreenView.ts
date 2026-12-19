/**
 * BaseScreenView is an abstract base class for all screen views in the QuantumPotential simulation.
 * It provides common functionality including standard layout for quantum well simulations.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { Node, RichText, Text, VBox } from "scenerystack/scenery";
import { InfoButton, PhetFont, ResetAllButton } from "scenerystack/scenery-phet";
import { Dialog, ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { StringManager } from "../../i18n/StringManager.js";
import QuantumPotentialColors from "../../QuantumPotentialColors.js";
import type { BaseModel } from "../model/BaseModel.js";
import type { SuperpositionScreenModel } from "../model/ScreenModels.js";
import { FLAT_INFO_BUTTON_OPTIONS, FLAT_RESET_ALL_BUTTON_OPTIONS } from "../QuantumPotentialButtonOptions.js";
import { QuantumPotentialAlerter } from "./accessibility/QuantumPotentialAlerter.js";
import {
  QuantumPotentialScreenSummaryContent,
  type ScreenSummaryOptions,
} from "./accessibility/QuantumPotentialScreenSummaryContent.js";
import type { BaseViewState } from "./BaseViewState.js";
import { ControlPanelNode, type ControlPanelNodeOptions } from "./ControlPanelNode.js";
import { EnergyChartNode } from "./EnergyChartNode.js";
import { PANEL_LAYOUT } from "./QuantumPotentialLayoutConstants.js";
import { SimulationControlBar } from "./SimulationControlBar.js";
import { WaveFunctionChartNode } from "./WaveFunctionChartNode.js";

/** Width (view units) at which the info dialog's text wraps. */
const INFO_DIALOG_TEXT_WIDTH = 500;

/**
 * Screen-specific string properties for the info dialog.
 */
export type ScreenStringProperties = {
  titleStringProperty: TReadOnlyProperty<string>;
  descriptionStringProperty: TReadOnlyProperty<string>;
  keyConceptsStringProperty: TReadOnlyProperty<string>;
  interactionsStringProperty: TReadOnlyProperty<string>;
};

export abstract class BaseScreenView extends ScreenView {
  protected readonly resetButton: ResetAllButton;
  protected readonly infoButton: InfoButton;

  // Built on first use: its content comes from the subclass's strings, which are not needed until then
  private infoDialog: Dialog | null = null;
  protected readonly model: BaseModel;

  // Common components (may be undefined for screens that don't use them)
  protected energyChart?: EnergyChartNode;
  protected waveFunctionChart?: WaveFunctionChartNode;
  protected energyPanel?: Node;
  protected graphPanel?: Node;
  protected simulationControlBar?: SimulationControlBar;
  protected chartsContainer?: Node;
  protected listBoxParent?: Node;

  // PDOM (Parallel DOM) structure components for accessibility
  protected alerter?: QuantumPotentialAlerter;

  protected constructor(model: BaseModel, screenSummaryOptions: ScreenSummaryOptions, options?: ScreenViewOptions) {
    // Create screen summary content before calling super()
    const screenSummaryContent = new QuantumPotentialScreenSummaryContent(model, screenSummaryOptions);

    super({
      ...options,
      screenSummaryContent,
    });

    this.model = model;

    // Create the alerter for accessible context responses on this ScreenView
    this.alerter = new QuantumPotentialAlerter(model, this);

    // Create the reset all button in the bottom-right corner
    this.resetButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => {
        this.interruptSubtreeInput();
        model.reset();
        this.reset();

        // Announce reset to screen readers
        if (this.alerter) {
          this.alerter.alertResetAll();
        }
      },
      right: this.layoutBounds.maxX - 10,
      bottom: this.layoutBounds.maxY - 10,

      // PDOM
      innerContent: StringManager.getInstance().getA11yStrings().common.controls.resetAllStringProperty,
      accessibleHelpText: StringManager.getInstance().getA11yStrings().common.controls.resetAllHelpStringProperty,
    });
    this.addChild(this.resetButton);

    // Info button beside the reset button, at half its default size, opening this screen's info dialog
    this.infoButton = new InfoButton({
      ...FLAT_INFO_BUTTON_OPTIONS,
      scale: 0.5,
      listener: () => {
        this.interruptSubtreeInput();
        this.getInfoDialog().show();
      },
      right: this.resetButton.left - 10,
      centerY: this.resetButton.centerY,
    });
    this.addChild(this.infoButton);
  }

  /** The info dialog, created on first use. A Dialog manages its own layer, so it is not added as a child. */
  private getInfoDialog(): Dialog {
    if (!this.infoDialog) {
      const titleStringProperty = this.getScreenStringProperties().titleStringProperty;
      this.infoDialog = new Dialog(this.createInfoDialogContent(), {
        title: new Text(titleStringProperty, {
          font: new PhetFont({ size: 18, weight: "bold" }),
          fill: QuantumPotentialColors.textFillProperty,
        }),
        accessibleName: titleStringProperty,
        fill: QuantumPotentialColors.controlPanelBackgroundColorProperty,
        stroke: QuantumPotentialColors.controlPanelStrokeColorProperty,
        closeButtonColor: QuantumPotentialColors.textFillProperty,
      });
    }
    return this.infoDialog;
  }

  /**
   * Creates the standard layout of the One, Two and Many Wells screens, after PhET's Quantum Bound States:
   *
   *   ┌ legend ──────────────────────────┐ ┌ energy panel ┐
   *   │ energy chart (no x labels)        │ │              │
   *   ├───────────────────────────────────┤ └──────────────┘
   *   │ wave-function chart (x axis, nm)  │ ┌ graph panel ─┐
   *   └───────────────────────────────────┘ └──────────────┘
   *              time controls                     [reset]
   *
   * The two charts share one position axis. Their y axes keep numeric ticks with units.
   *
   * @param model - The OneWellModel, TwoWellsModel, or ManyWellsModel instance
   * @param viewState - The view state for display properties
   * @param controlPanelOptions - Optional configuration for the control panels (mass control, potential types)
   */
  protected createStandardLayout(
    model: SuperpositionScreenModel,
    viewState: BaseViewState,
    controlPanelOptions?: ControlPanelNodeOptions,
  ): void {
    const margin = 10;
    const panelSpacing = 10;
    const chartsWidth = this.layoutBounds.width - 2 * margin - panelSpacing - PANEL_LAYOUT.WIDTH;
    const energyChartHeight = 290;
    const waveFunctionChartHeight = 220;

    // Energy chart on top; it draws no position labels because the chart below supplies them
    this.energyChart = new EnergyChartNode(model, viewState, {
      width: chartsWidth,
      height: energyChartHeight,
      sharedXAxis: true,
    });
    // Charts are placed by their nominal size: their bounds vary with labels and clipped content
    const chartsTop = margin / 2;
    this.energyChart.x = margin;
    this.energyChart.y = chartsTop;

    // Wave-function chart directly below, with the same left and right margins so the x axes line up
    this.waveFunctionChart = new WaveFunctionChartNode(model, viewState, {
      width: chartsWidth,
      height: waveFunctionChartHeight,
      showRMSIndicatorCheckbox: true,
    });
    const waveFunctionChartTop = chartsTop + energyChartHeight;
    const chartsBottom = waveFunctionChartTop + waveFunctionChartHeight;
    this.waveFunctionChart.x = margin;
    this.waveFunctionChart.y = waveFunctionChartTop;

    this.chartsContainer = new Node({
      children: [this.energyChart, this.waveFunctionChart],
    });

    // Create listbox parent node for ComboBox popups (if not already created by subclass)
    if (!this.listBoxParent) {
      this.listBoxParent = new Node();
    }

    // One panel beside each chart, top-aligned with it
    const controlPanel = new ControlPanelNode(model, viewState, this.listBoxParent, controlPanelOptions);
    this.energyPanel = controlPanel.energyPanel;
    this.graphPanel = controlPanel.graphPanel;
    const panelLeft = margin + chartsWidth + panelSpacing;
    this.energyPanel.left = panelLeft;
    this.energyPanel.top = margin;
    this.graphPanel.left = panelLeft;
    this.graphPanel.top = Math.max(waveFunctionChartTop, this.energyPanel.bottom + panelSpacing);

    // Time controls centered under the charts, reset button in the corner
    this.simulationControlBar = new SimulationControlBar(model);
    this.simulationControlBar.centerX = margin + chartsWidth / 2;
    this.simulationControlBar.centerY = (chartsBottom + this.layoutBounds.maxY) / 2;

    this.addChild(this.chartsContainer);
    this.addChild(this.energyPanel);
    this.addChild(this.graphPanel);
    this.addChild(this.simulationControlBar);
    this.addChild(this.listBoxParent); // ListBox parent must be added last for proper z-ordering

    // Keyboard and screen-reader order follows the layout: each chart, then the panel that controls it
    this.setupPDOMStructure(
      [this.energyChart, this.energyPanel, this.waveFunctionChart, this.graphPanel],
      [this.simulationControlBar],
    );
  }

  /**
   * Get screen-specific string properties for creating dialog content.
   * Subclasses must implement this method to provide their specific strings.
   */
  protected abstract getScreenStringProperties(): ScreenStringProperties;

  /**
   * Get the common "Key Concepts" title string property.
   * This is shared across all screens.
   */
  protected abstract getKeyConceptsTitleStringProperty(): TReadOnlyProperty<string>;

  /**
   * Get the common "Interactions" title string property.
   * This is shared across all screens.
   */
  protected abstract getInteractionsTitleStringProperty(): TReadOnlyProperty<string>;

  /**
   * Creates the body of the info dialog (description, key concepts, interactions) from the screen-specific
   * string properties; the title is the dialog's own.
   */
  private createInfoDialogContent(): Node {
    const strings = this.getScreenStringProperties();

    // The locale strings separate lines and bullets with "\n", which RichText only honours as <br>
    const paragraph = (stringProperty: TReadOnlyProperty<string>, fontSize: number): RichText =>
      new RichText(new DerivedProperty([stringProperty], (text) => text.replace(/\n/g, "<br>")), {
        font: new PhetFont(fontSize),
        fill: QuantumPotentialColors.textFillProperty,
        lineWrap: INFO_DIALOG_TEXT_WIDTH,
      });
    const heading = (stringProperty: TReadOnlyProperty<string>): Text =>
      new Text(stringProperty, {
        font: new PhetFont({ size: 14, weight: "bold" }),
        fill: QuantumPotentialColors.textFillProperty,
        maxWidth: INFO_DIALOG_TEXT_WIDTH,
      });

    return new VBox({
      spacing: 12,
      align: "left",
      children: [
        paragraph(strings.descriptionStringProperty, 14),
        heading(this.getKeyConceptsTitleStringProperty()),
        paragraph(strings.keyConceptsStringProperty, 13),
        heading(this.getInteractionsTitleStringProperty()),
        paragraph(strings.interactionsStringProperty, 13),
      ],
    });
  }

  /**
   * Resets the screen view to its initial state.
   * Subclasses should override this method to add screen-specific reset logic.
   */
  public reset(): void {
    // Update charts to reflect reset model state
    if (this.energyChart) {
      this.energyChart.update();
    }
    if (this.waveFunctionChart) {
      this.waveFunctionChart.resetVisibility();
      this.waveFunctionChart.update();
    }
    // Base implementation - subclasses should call super.reset() and add their own logic
  }

  /**
   * Steps the screen view forward in time.
   * Subclasses should override this method to add screen-specific step logic.
   * @param dt - The time step in seconds
   */

  public override step(_dt: number): void {
    // Base implementation - subclasses should override
  }

  // ==================== ACCESSIBILITY PDOM METHODS ====================

  /**
   * Sets up the PDOM structure for accessibility by adding content to the parent ScreenView's
   * pdomPlayAreaNode and pdomControlAreaNode.
   * This should be called by subclasses after creating their visual components.
   *
   * The PDOM order is managed by the parent ScreenView class:
   * 1. Screen Summary - Overview of current state (managed by parent ScreenView)
   * 2. Play Area - Interactive visualizations
   * 3. Control Area - Parameter controls
   *
   * @param playAreaChildren - Nodes to add to the play area (charts, visualizations)
   * @param controlAreaChildren - Nodes to add to the control area (control panels)
   */
  protected setupPDOMStructure(playAreaChildren: Node[], controlAreaChildren: Node[]): void {
    // Add children to the parent ScreenView's PDOM nodes; every screen's control area ends with info and reset
    this.pdomPlayAreaNode.pdomOrder = playAreaChildren;
    this.pdomControlAreaNode.pdomOrder = [...controlAreaChildren, this.infoButton, this.resetButton];
  }
}
