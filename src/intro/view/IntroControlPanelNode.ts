/**
 * IntroControlPanelNode is a simplified control panel for the intro screen.
 * It excludes the superposition controls and phase color display mode.
 */

import { HBox, HSeparator, Node, Text, VBox } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { Checkbox, ComboBox, type ComboBoxItem } from "scenerystack/sun";
import { PotentialType } from "../../common/model/PotentialFunction.js";
import { PANEL_CHECKBOX_OPTIONS } from "../../common/QuantumPotentialControlOptions.js";
import { QuantumPotentialPanel } from "../../common/QuantumPotentialPanel.js";
import { QuantumPotentialDescriber } from "../../common/view/accessibility/QuantumPotentialDescriber.js";
import { EnergyLevelControl } from "../../common/view/EnergyLevelControl.js";
import {
  PARTICLE_MASS_STEP_OPTIONS,
  QuantumPotentialNumberControl,
} from "../../common/view/QuantumPotentialNumberControl.js";
import type { WaveFunctionChartNode } from "../../common/view/WaveFunctionChartNode.js";
import { StringManager } from "../../i18n/StringManager.js";
import QuantumPotentialColors from "../../QuantumPotentialColors.js";
import type { IntroModel } from "../model/IntroModel.js";
import type { IntroViewState } from "./IntroViewState.js";

const controlStrings = StringManager.getInstance().getControlStrings();
const parameterStrings = StringManager.getInstance().getParameterStrings();
const potentialStrings = StringManager.getInstance().getPotentialStrings();
const unitStrings = StringManager.getInstance().getUnitStrings();

/** Fixed panel width, so the Intro charts can be sized to fill the space beside it. */
export const INTRO_CONTROL_PANEL_WIDTH = 290;

export class IntroControlPanelNode extends Node {
  private readonly model: IntroModel;
  private readonly viewState: IntroViewState;
  private readonly probabilityChartNode: WaveFunctionChartNode | undefined;

  public constructor(
    model: IntroModel,
    viewState: IntroViewState,
    listBoxParent: Node,
    probabilityChartNode?: WaveFunctionChartNode,
  ) {
    super();

    this.model = model;
    this.viewState = viewState;
    this.probabilityChartNode = probabilityChartNode;

    // Create all control groups
    const energyChartGroup = this.createEnergyChartGroup(listBoxParent);
    const bottomChartGroup = this.createBottomChartGroup();
    const wellConfigGroup = this.createWellConfigurationGroup();

    // Arrange groups vertically
    const children: Node[] = [
      energyChartGroup,
      new HSeparator({ stroke: QuantumPotentialColors.gridLineProperty }),
      bottomChartGroup,
      new HSeparator({ stroke: QuantumPotentialColors.gridLineProperty }),
      wellConfigGroup,
      new HSeparator({ stroke: QuantumPotentialColors.gridLineProperty }),
    ];

    // Arrange groups vertically
    const contentVBox = new VBox({
      spacing: 15,
      align: "left",
      children: children,
    });

    const controlPanel = new QuantumPotentialPanel(contentVBox, {
      minWidth: INTRO_CONTROL_PANEL_WIDTH,
      maxWidth: INTRO_CONTROL_PANEL_WIDTH,
    });

    this.addChild(controlPanel);
  }

  /**
   * Creates the Energy Chart control group (without superposition).
   */
  private createEnergyChartGroup(listBoxParent: Node): Node {
    const titleText = new Text(controlStrings.energyChartStringProperty, {
      font: new PhetFont({ size: 16, weight: "bold" }),
      fill: QuantumPotentialColors.textFillProperty,
    });

    // Potential Well dropdown - limited to intro-friendly potentials
    const potentialItems: ComboBoxItem<PotentialType>[] = [
      {
        value: PotentialType.INFINITE_WELL,
        createNode: () =>
          new Text(potentialStrings.squareInfiniteStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.FINITE_WELL,
        createNode: () =>
          new Text(potentialStrings.squareFiniteStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.HARMONIC_OSCILLATOR,
        createNode: () =>
          new Text(potentialStrings.harmonicOscillatorStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.MORSE,
        createNode: () =>
          new Text(potentialStrings.morseStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.POSCHL_TELLER,
        createNode: () =>
          new Text(potentialStrings.poschlTellerStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.ROSEN_MORSE,
        createNode: () =>
          new Text(potentialStrings.rosenMorseStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.ECKART,
        createNode: () =>
          new Text(potentialStrings.eckartStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.ASYMMETRIC_TRIANGLE,
        createNode: () =>
          new Text(potentialStrings.asymmetricTriangleStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.TRIANGULAR,
        createNode: () =>
          new Text(potentialStrings.triangularStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
      {
        value: PotentialType.COULOMB_1D,
        createNode: () =>
          new Text(potentialStrings.coulomb1DStringProperty, {
            font: new PhetFont(14),
            fill: QuantumPotentialColors.textFillProperty,
          }),
      },
    ];

    const potentialComboBox = new ComboBox(this.model.potentialTypeProperty, potentialItems, listBoxParent, {
      accessibleName: StringManager.getInstance().getA11yStrings().common.controls.potentialTypeStringProperty,
      xMargin: 8,
      yMargin: 6,
      cornerRadius: 4,
      buttonFill: QuantumPotentialColors.controlPanelBackgroundColorProperty,
      buttonStroke: QuantumPotentialColors.controlPanelStrokeColorProperty,
      listFill: QuantumPotentialColors.controlPanelBackgroundColorProperty,
      listStroke: QuantumPotentialColors.controlPanelStrokeColorProperty,
      highlightFill: QuantumPotentialColors.controlPanelStrokeColorProperty,
    });

    const potentialLabelText = new Text(potentialStrings.potentialWellStringProperty, {
      font: new PhetFont(14),
      fill: QuantumPotentialColors.textFillProperty,
    });

    const potentialRowNode = new HBox({
      spacing: 10,
      children: [potentialLabelText, potentialComboBox],
    });

    // No superposition controls in intro screen

    const children: Node[] = [
      titleText,
      potentialRowNode,
      new EnergyLevelControl(this.model),
      new Checkbox(
        this.viewState.showEnergyValuesProperty,
        new Text(controlStrings.valuesStringProperty, {
          font: new PhetFont(12),
          fill: QuantumPotentialColors.textFillProperty,
        }),
        { ...PANEL_CHECKBOX_OPTIONS },
      ),
    ];

    return new VBox({
      spacing: 8,
      align: "left",
      children: children,
    });
  }

  /**
   * Creates the Bottom Chart control group (for probability density chart only).
   * Display mode controls removed since intro screen shows both charts separately.
   */
  private createBottomChartGroup(): Node {
    // Classical probability checkbox
    const classicalProbabilityCheckboxContent = new Checkbox(
      this.viewState.showClassicalProbabilityProperty,
      new Text(controlStrings.classicalProbabilityDensityStringProperty, {
        font: new PhetFont(12),
        fill: QuantumPotentialColors.textFillProperty,
      }),
      { ...PANEL_CHECKBOX_OPTIONS },
    );

    const classicalProbabilityCheckbox = new Node({
      children: [classicalProbabilityCheckboxContent],
      x: 20,
    });

    // Show Zeros checkbox
    const showZerosCheckboxContent = new Checkbox(
      this.viewState.showZerosProperty,
      new Text(controlStrings.showZerosStringProperty, {
        font: new PhetFont(12),
        fill: QuantumPotentialColors.textFillProperty,
      }),
      { ...PANEL_CHECKBOX_OPTIONS },
    );

    const showZerosCheckbox = new Node({
      children: [showZerosCheckboxContent],
      x: 20,
    });

    // Area measurement tool checkbox (for probability density chart)
    const areaToolCheckboxContent = this.probabilityChartNode
      ? new Checkbox(
          this.probabilityChartNode.showAreaToolProperty,
          new Text(controlStrings.measureAreaStringProperty, {
            font: new PhetFont(12),
            fill: QuantumPotentialColors.textFillProperty,
          }),
          { ...PANEL_CHECKBOX_OPTIONS },
        )
      : null;

    const areaToolCheckbox = areaToolCheckboxContent
      ? new Node({
          children: [areaToolCheckboxContent],
          x: 20,
        })
      : null;

    // RMS indicator checkbox (controls visibility of average and RMS indicators on charts)
    // Note: Curvature and Derivative checkboxes are now integrated within the WaveFunctionChartNode
    const rmsIndicatorCheckboxContent = new Checkbox(
      this.viewState.showRMSIndicatorProperty,
      new Text(controlStrings.showAverageAndRmsStringProperty, {
        font: new PhetFont(12),
        fill: QuantumPotentialColors.textFillProperty,
      }),
      { ...PANEL_CHECKBOX_OPTIONS },
    );

    const rmsIndicatorCheckbox = new Node({
      children: [rmsIndicatorCheckboxContent],
      x: 20,
    });

    // Build children array (no display mode controls since intro screen shows separate charts)
    const children: Node[] = [classicalProbabilityCheckbox, showZerosCheckbox, rmsIndicatorCheckbox];

    // Add area tool checkbox if it exists
    if (areaToolCheckbox) {
      children.push(areaToolCheckbox);
    }

    return new VBox({
      spacing: 8,
      align: "left",
      children,
    });
  }

  /**
   * Creates the Well Configuration control group.
   */
  private createWellConfigurationGroup(): Node {
    const titleText = new Text(potentialStrings.wellConfigurationStringProperty, {
      font: new PhetFont({ size: 16, weight: "bold" }),
      fill: QuantumPotentialColors.textFillProperty,
    });

    // Particle mass has no handle on the potential, so it keeps a ◀ value ▶ control
    const massControl = new QuantumPotentialNumberControl(
      parameterStrings.particleMassStringProperty,
      this.model.particleMassProperty,
      {
        ...PARTICLE_MASS_STEP_OPTIONS,
        valuePattern: unitStrings.valueWithElectronMassStringProperty,
        accessibleName: QuantumPotentialDescriber.getParameterNameProperty("particleMass"),
      },
    );

    const children: Node[] = [titleText, massControl];
    return new VBox({ spacing: 8, align: "left", children: children });
  }
}
