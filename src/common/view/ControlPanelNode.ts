/**
 * ControlPanelNode builds the two control panels of the One, Two and Many Wells screens, in the layout of
 * PhET's Quantum Bound States:
 *  - energyPanel, beside the energy chart: potential, superposition, and the parameters that are not
 *    geometric features of the potential (particle mass, number of wells, electric field). The geometric
 *    parameters are dragged with handles on the potential itself; ?dev adds a gear dialog.
 *  - graphPanel, beside the wave-function chart: what the chart shows.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { Dimension2 } from "scenerystack/dot";
import { Color, HBox, Line, Node, Text, VBox } from "scenerystack/scenery";
import { SpectrumNode } from "scenerystack/scenery-phet";
import {
  Checkbox,
  ComboBox,
  type ComboBoxItem,
  RectangularPushButton,
  VerticalAquaRadioButtonGroup,
} from "scenerystack/sun";
import { StringManager } from "../../i18n/StringManager.js";
import QuantumPotentialColors from "../../QuantumPotentialColors.js";
import { hasElectricField, isManyWellsModel } from "../model/ModelTypeGuards.js";
import { PotentialType } from "../model/PotentialFunction.js";
import type { SuperpositionScreenModel } from "../model/ScreenModels.js";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS } from "../QuantumPotentialButtonOptions.js";
import { PANEL_CHECKBOX_OPTIONS } from "../QuantumPotentialControlOptions.js";
import { QuantumPotentialPanel } from "../QuantumPotentialPanel.js";
import { defined } from "../utils/defined.js";
import { QuantumPotentialDescriber } from "./accessibility/QuantumPotentialDescriber.js";
import type { BaseViewState } from "./BaseViewState.js";
import { phaseToReversedTwilight } from "./chart-tools/PhaseColormap.js";
import { EnergyLevelControl } from "./EnergyLevelControl.js";
import { CONTROL_FONTS, PANEL_LAYOUT } from "./QuantumPotentialLayoutConstants.js";
import { PARTICLE_MASS_STEP_OPTIONS, QuantumPotentialNumberControl } from "./QuantumPotentialNumberControl.js";
import { SuperpositionDialog } from "./SuperpositionDialog.js";

const chartStrings = StringManager.getInstance().getChartStrings();
const controlStrings = StringManager.getInstance().getControlStrings();
const parameterStrings = StringManager.getInstance().getParameterStrings();
const potentialStrings = StringManager.getInstance().getPotentialStrings();
const superpositionStrings = StringManager.getInstance().getSuperpositionStrings();
const unitStrings = StringManager.getInstance().getUnitStrings();

const a11y = StringManager.getInstance().getA11yStrings().common;

const CONTENT_WIDTH = PANEL_LAYOUT.WIDTH - 2 * PANEL_LAYOUT.X_MARGIN;

const COMBO_BOX_OPTIONS = {
  xMargin: PANEL_LAYOUT.COMBO_BOX_X_MARGIN,
  yMargin: PANEL_LAYOUT.COMBO_BOX_Y_MARGIN,
  cornerRadius: PANEL_LAYOUT.COMBO_BOX_CORNER_RADIUS,
  buttonFill: QuantumPotentialColors.controlPanelBackgroundColorProperty,
  buttonStroke: QuantumPotentialColors.controlPanelStrokeColorProperty,
  listFill: QuantumPotentialColors.controlPanelBackgroundColorProperty,
  listStroke: QuantumPotentialColors.controlPanelStrokeColorProperty,
  highlightFill: QuantumPotentialColors.controlPanelStrokeColorProperty,
};

/** Potential types with more than one well (they have a separation and, in Many Wells, a count and a field). */
const MULTI_WELL_TYPES: readonly PotentialType[] = [PotentialType.MULTI_SQUARE_WELL, PotentialType.MULTI_POSCHL_TELLER];

export type ControlPanelNodeOptions = {
  // Whether to show the particle mass control
  showParticleMass?: boolean;
  // Filter which potential types to show (if undefined, shows all)
  allowedPotentialTypes?: PotentialType[];
};

type ResolvedControlPanelNodeOptions = {
  showParticleMass: boolean;
  allowedPotentialTypes: PotentialType[] | undefined;
};

export class ControlPanelNode {
  public readonly energyPanel: Node;
  public readonly graphPanel: Node;

  private readonly model: SuperpositionScreenModel;
  private readonly viewState: BaseViewState;
  private readonly options: ResolvedControlPanelNodeOptions;

  public constructor(
    model: SuperpositionScreenModel,
    viewState: BaseViewState,
    listBoxParent: Node,
    providedOptions?: ControlPanelNodeOptions,
  ) {
    this.model = model;
    this.viewState = viewState;
    this.options = {
      showParticleMass: true,
      allowedPotentialTypes: undefined,
      ...providedOptions,
    };

    const energyChildren: Node[] = [
      this.createPotentialGroup(listBoxParent),
      this.createSuperpositionGroup(),
      new EnergyLevelControl(model),
      new Checkbox(
        this.viewState.showEnergyValuesProperty,
        new Text(controlStrings.valuesStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.textFillProperty,
        }),
        { ...PANEL_CHECKBOX_OPTIONS },
      ),
    ];
    energyChildren.push(...this.createParameterControls());

    this.energyPanel = new QuantumPotentialPanel(
      new VBox({ spacing: PANEL_LAYOUT.GROUP_SPACING, align: "left", children: energyChildren }),
      {
        minWidth: PANEL_LAYOUT.WIDTH,
        maxWidth: PANEL_LAYOUT.WIDTH,
        xMargin: PANEL_LAYOUT.X_MARGIN,
        yMargin: PANEL_LAYOUT.Y_MARGIN,
      },
    );

    this.graphPanel = new QuantumPotentialPanel(this.createGraphGroup(), {
      minWidth: PANEL_LAYOUT.WIDTH,
      maxWidth: PANEL_LAYOUT.WIDTH,
      xMargin: PANEL_LAYOUT.X_MARGIN,
      yMargin: PANEL_LAYOUT.Y_MARGIN,
      accessibleHeading: chartStrings.quantumStateGraphStringProperty,
    });
  }

  /**
   * Potential type combo box, with its label above it.
   */
  private createPotentialGroup(listBoxParent: Node): Node {
    // Potential Well dropdown - all available options
    const allPotentialItems: ComboBoxItem<PotentialType>[] = [
      {
        value: PotentialType.INFINITE_WELL,
        createNode: () =>
          new Text(potentialStrings.squareInfiniteStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.INFINITE_WELL),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.INFINITE_WELL,
          ),
        },
      },
      {
        value: PotentialType.FINITE_WELL,
        createNode: () =>
          new Text(potentialStrings.squareFiniteStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.FINITE_WELL),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(PotentialType.FINITE_WELL),
        },
      },
      {
        value: PotentialType.HARMONIC_OSCILLATOR,
        createNode: () =>
          new Text(potentialStrings.harmonicOscillatorStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.HARMONIC_OSCILLATOR),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.HARMONIC_OSCILLATOR,
          ),
        },
      },
      {
        value: PotentialType.MORSE,
        createNode: () =>
          new Text(potentialStrings.morseStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.MORSE),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(PotentialType.MORSE),
        },
      },
      {
        value: PotentialType.POSCHL_TELLER,
        createNode: () =>
          new Text(potentialStrings.poschlTellerStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.POSCHL_TELLER),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.POSCHL_TELLER,
          ),
        },
      },
      {
        value: PotentialType.ROSEN_MORSE,
        createNode: () =>
          new Text(potentialStrings.rosenMorseStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.ROSEN_MORSE),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(PotentialType.ROSEN_MORSE),
        },
      },
      {
        value: PotentialType.ECKART,
        createNode: () =>
          new Text(potentialStrings.eckartStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.ECKART),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(PotentialType.ECKART),
        },
      },
      {
        value: PotentialType.ASYMMETRIC_TRIANGLE,
        createNode: () =>
          new Text(potentialStrings.asymmetricTriangleStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.ASYMMETRIC_TRIANGLE),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.ASYMMETRIC_TRIANGLE,
          ),
        },
      },
      {
        value: PotentialType.TRIANGULAR,
        createNode: () =>
          new Text(potentialStrings.triangularStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.TRIANGULAR),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(PotentialType.TRIANGULAR),
        },
      },
      {
        value: PotentialType.COULOMB_1D,
        createNode: () =>
          new Text(potentialStrings.coulomb1DStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.COULOMB_1D),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(PotentialType.COULOMB_1D),
        },
      },
      {
        value: PotentialType.DOUBLE_SQUARE_WELL,
        createNode: () =>
          new Text(potentialStrings.doubleSquareWellStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.DOUBLE_SQUARE_WELL),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.DOUBLE_SQUARE_WELL,
          ),
        },
      },
      {
        value: PotentialType.DOUBLE_POSCHL_TELLER,
        createNode: () =>
          new Text(potentialStrings.doublePoschlTellerStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.DOUBLE_POSCHL_TELLER),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.DOUBLE_POSCHL_TELLER,
          ),
        },
      },
      {
        value: PotentialType.MULTI_SQUARE_WELL,
        createNode: () =>
          new Text(potentialStrings.multiSquareWellStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.MULTI_SQUARE_WELL),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.MULTI_SQUARE_WELL,
          ),
        },
      },
      {
        value: PotentialType.MULTI_POSCHL_TELLER,
        createNode: () =>
          new Text(potentialStrings.multiPoschlTellerStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),
        accessibleName: QuantumPotentialDescriber.getPotentialTypeNameProperty(PotentialType.MULTI_POSCHL_TELLER),
        comboBoxListItemNodeOptions: {
          accessibleHelpText: QuantumPotentialDescriber.getPotentialTypeDescriptionProperty(
            PotentialType.MULTI_POSCHL_TELLER,
          ),
        },
      },
    ];

    // Filter potential types if specified in options
    const potentialItems = this.options.allowedPotentialTypes
      ? allPotentialItems.filter((item) => defined(this.options.allowedPotentialTypes).includes(item.value))
      : allPotentialItems;

    const potentialComboBox = new ComboBox(this.model.potentialTypeProperty, potentialItems, listBoxParent, {
      ...COMBO_BOX_OPTIONS,

      // PDOM - make potential type selector keyboard accessible
      accessibleName: a11y.controls.potentialTypeStringProperty,
    });

    return new VBox({
      spacing: PANEL_LAYOUT.LABEL_SPACING,
      align: "left",
      children: [
        new Text(potentialStrings.potentialWellStringProperty, {
          font: CONTROL_FONTS.PANEL_TITLE,
          fill: QuantumPotentialColors.textFillProperty,
          maxWidth: CONTENT_WIDTH,
        }),
        potentialComboBox,
      ],
    });
  }

  /** Superposition presets and coefficients are configured in the dialog. */
  private createSuperpositionGroup(): Node {
    const choice = (label: TReadOnlyProperty<string>, listener: () => void): Node =>
      new RectangularPushButton({
        ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
        content: new Text(label, { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty }),
        accessibleName: label,
        listener,
      });
    return new VBox({
      spacing: PANEL_LAYOUT.LABEL_SPACING,
      align: "left",
      children: [
        new Text(superpositionStrings.superpositionStringProperty, {
          font: CONTROL_FONTS.PANEL_TITLE,
          fill: QuantumPotentialColors.textFillProperty,
          maxWidth: CONTENT_WIDTH,
        }),
        choice(superpositionStrings.configureSuperpositionStringProperty, () => {
          const previousType = this.model.superpositionTypeProperty.value;
          new SuperpositionDialog(this.model, previousType).show();
        }),
      ],
    });
  }

  /**
   * ◀ value ▶ controls for the parameters that have no handle on the energy chart.
   */
  private createParameterControls(): Node[] {
    const controls: Node[] = [];

    if (this.options.showParticleMass) {
      controls.push(
        new QuantumPotentialNumberControl(
          parameterStrings.particleMassStringProperty,
          this.model.particleMassProperty,
          {
            ...PARTICLE_MASS_STEP_OPTIONS,
            valuePattern: unitStrings.valueWithElectronMassStringProperty,
            accessibleName: QuantumPotentialDescriber.getParameterNameProperty("particleMass"),
          },
        ),
      );
    }

    if (isManyWellsModel(this.model)) {
      const numberOfWellsControl = new QuantumPotentialNumberControl(
        parameterStrings.numberOfWellsStringProperty,
        this.model.numberOfWellsProperty,
        {
          deltaValue: 1,
          decimalPlaces: 0,
          accessibleName: QuantumPotentialDescriber.getParameterNameProperty("numberOfWells"),
        },
      );
      controls.push(numberOfWellsControl);
      this.model.potentialTypeProperty.link((type) => {
        numberOfWellsControl.visible = MULTI_WELL_TYPES.includes(type);
      });
    }

    if (hasElectricField(this.model)) {
      const electricFieldControl = new QuantumPotentialNumberControl(
        parameterStrings.electricFieldStringProperty,
        this.model.electricFieldProperty,
        {
          deltaValue: 0.05,
          decimalPlaces: 2,
          valuePattern: unitStrings.valueWithElectronVoltsPerNanometerStringProperty,
          accessibleName: QuantumPotentialDescriber.getParameterNameProperty("electricField"),
        },
      );
      controls.push(electricFieldControl);
      this.model.potentialTypeProperty.link((type) => {
        electricFieldControl.visible = MULTI_WELL_TYPES.includes(type);
      });
    }

    return controls;
  }

  /**
   * Quantum State Graph controls, matching the hierarchy used by PhET's Quantum Bound States.
   */
  private createGraphGroup(): Node {
    const titleText = new Text(chartStrings.quantumStateGraphStringProperty, {
      font: CONTROL_FONTS.PANEL_TITLE,
      fill: QuantumPotentialColors.textFillProperty,
      maxWidth: CONTENT_WIDTH,
    });

    // Display mode radio buttons
    const displayModeItems = [
      {
        value: "probabilityDensity" as const,
        createNode: () =>
          new Text(controlStrings.probabilityDensityStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),

        // PDOM
        options: {
          accessibleName: a11y.controls.probabilityDensityStringProperty,
          accessibleHelpText: QuantumPotentialDescriber.getDisplayModeDescriptionProperty("probabilityDensity"),
        },
      },
      {
        value: "waveFunction" as const,
        createNode: () =>
          new Text(controlStrings.waveFunctionStringProperty, {
            font: CONTROL_FONTS.CHOICE,
            fill: QuantumPotentialColors.textFillProperty,
          }),

        // PDOM
        options: {
          accessibleName: a11y.controls.waveFunctionStringProperty,
          accessibleHelpText: QuantumPotentialDescriber.getDisplayModeDescriptionProperty("waveFunction"),
        },
      },
    ];

    const displayModeRadioButtonGroup = new VerticalAquaRadioButtonGroup(
      this.viewState.displayModeProperty,
      displayModeItems,
      {
        spacing: PANEL_LAYOUT.OPTION_SPACING,
        radioButtonOptions: {
          radius: 8,
        },

        // PDOM
        accessibleName: a11y.controls.displayModeStringProperty,
        accessibleHelpText: a11y.controls.displayModeHelpStringProperty,
      },
    );

    // Classical probability checkbox (only for OneWellModel and only in probability density mode)
    const classicalProbabilityCheckboxContent =
      "showClassicalProbabilityProperty" in this.model
        ? new Checkbox(
            this.viewState.showClassicalProbabilityProperty,
            new Text(controlStrings.classicalProbabilityDensityStringProperty, {
              font: CONTROL_FONTS.LABEL,
              fill: QuantumPotentialColors.textFillProperty,
            }),
            {
              ...PANEL_CHECKBOX_OPTIONS,

              // PDOM
              labelContent: a11y.controls.showClassicalProbabilityStringProperty,
              accessibleHelpText: a11y.controls.showClassicalProbabilityHelpStringProperty,
            },
          )
        : null;

    const classicalProbabilityCheckbox = classicalProbabilityCheckboxContent
      ? new Node({
          children: [classicalProbabilityCheckboxContent],
          layoutOptions: { leftMargin: PANEL_LAYOUT.OPTION_INDENT },
        })
      : null;

    const waveFunctionModeProperty = new DerivedProperty(
      [this.viewState.displayModeProperty],
      (mode) => mode === "waveFunction",
    );

    const createComponentContent = (
      labelProperty: TReadOnlyProperty<string>,
      strokeProperty: TReadOnlyProperty<Color>,
    ): Node =>
      new HBox({
        spacing: PANEL_LAYOUT.GROUP_SPACING,
        children: [
          new Text(labelProperty, {
            font: CONTROL_FONTS.LABEL,
            fill: QuantumPotentialColors.textFillProperty,
            maxWidth: 120,
          }),
          new Line(0, 0, 30, 0, {
            lineWidth: 3,
            stroke: strokeProperty,
          }),
        ],
      });

    const realPartCheckbox = new Checkbox(
      this.viewState.showRealPartProperty,
      createComponentContent(controlStrings.realPartStringProperty, QuantumPotentialColors.wavefunctionRealProperty),
      {
        ...PANEL_CHECKBOX_OPTIONS,
        enabledProperty: waveFunctionModeProperty,

        // PDOM
        accessibleName: a11y.controls.showRealPartStringProperty,
        accessibleHelpText: a11y.controls.showRealPartHelpStringProperty,
      },
    );

    const imaginaryPartCheckbox = new Checkbox(
      this.viewState.showImaginaryPartProperty,
      createComponentContent(
        controlStrings.imaginaryPartStringProperty,
        QuantumPotentialColors.wavefunctionImaginaryProperty,
      ),
      {
        ...PANEL_CHECKBOX_OPTIONS,
        enabledProperty: waveFunctionModeProperty,

        // PDOM
        accessibleName: a11y.controls.showImaginaryPartStringProperty,
        accessibleHelpText: a11y.controls.showImaginaryPartHelpStringProperty,
      },
    );

    const magnitudeCheckbox = new Checkbox(
      this.viewState.showMagnitudeProperty,
      createComponentContent(
        controlStrings.magnitudeStringProperty,
        QuantumPotentialColors.wavefunctionMagnitudeProperty,
      ),
      {
        ...PANEL_CHECKBOX_OPTIONS,
        enabledProperty: waveFunctionModeProperty,

        // PDOM
        accessibleName: a11y.controls.showMagnitudeStringProperty,
        accessibleHelpText: a11y.controls.showMagnitudeHelpStringProperty,
      },
    );

    const phaseEnabledProperty = new DerivedProperty(
      [this.viewState.displayModeProperty, this.viewState.showMagnitudeProperty],
      (mode, showMagnitude) => mode === "waveFunction" && showMagnitude,
    );
    const phaseContent = new HBox({
      spacing: PANEL_LAYOUT.OPTION_SPACING,
      children: [
        new Text(controlStrings.phaseStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.textFillProperty,
          maxWidth: 55,
        }),
        new HBox({
          spacing: PANEL_LAYOUT.PHASE_SCALE_SPACING,
          children: [
            new Text(chartStrings.phaseRangeMinStringProperty, {
              font: CONTROL_FONTS.CAPTION,
              fill: QuantumPotentialColors.textFillProperty,
            }),
            new SpectrumNode({
              minValue: 0,
              maxValue: 2 * Math.PI,
              valueToColor: (phase) => new Color(phaseToReversedTwilight(phase)),
              size: new Dimension2(44, 10),
            }),
            new Text(chartStrings.phaseRangeMaxStringProperty, {
              font: CONTROL_FONTS.CAPTION,
              fill: QuantumPotentialColors.textFillProperty,
            }),
          ],
        }),
      ],
    });
    const phaseCheckbox = new Checkbox(this.viewState.showPhaseProperty, phaseContent, {
      ...PANEL_CHECKBOX_OPTIONS,
      enabledProperty: phaseEnabledProperty,

      // PDOM
      accessibleName: a11y.controls.showPhaseStringProperty,
      accessibleHelpText: a11y.controls.showPhaseHelpStringProperty,
    });

    const waveFunctionCheckboxes = new VBox({
      spacing: PANEL_LAYOUT.OPTION_SPACING,
      align: "left",
      layoutOptions: { leftMargin: PANEL_LAYOUT.OPTION_INDENT },
      children: [
        realPartCheckbox,
        imaginaryPartCheckbox,
        magnitudeCheckbox,
        new Node({
          children: [phaseCheckbox],
          layoutOptions: { leftMargin: PANEL_LAYOUT.OPTION_INDENT },
        }),
      ],
    });

    // Classical probability belongs to the Probability Density graph.
    this.viewState.displayModeProperty.link((mode: string) => {
      if (classicalProbabilityCheckboxContent) {
        classicalProbabilityCheckboxContent.enabled = mode === "probabilityDensity";
      }
    });

    const children: Node[] = [titleText, displayModeRadioButtonGroup];
    if (classicalProbabilityCheckbox) {
      children.push(classicalProbabilityCheckbox);
    }
    children.push(waveFunctionCheckboxes);

    return new VBox({ spacing: PANEL_LAYOUT.OPTION_SPACING, align: "left", children: children });
  }
}
