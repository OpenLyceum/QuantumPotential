/** Configure a superposition and preview its time-zero wave function. */

import { NumberProperty, PatternStringProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { Dimension2, Range, toFixed } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import {
  type Color,
  GridBox,
  HBox,
  HSeparator,
  Line,
  Node,
  Path,
  Rectangle,
  RichText,
  Text,
  VBox,
} from "scenerystack/scenery";
import { Dialog } from "scenerystack/sim";
import { HSlider, RectangularPushButton } from "scenerystack/sun";
import { StringManager } from "../../i18n/StringManager.js";
import QuantumPotentialColors from "../../QuantumPotentialColors.js";
import { createProjectedWavePacket, isSpatialPresetType } from "../model/LocalizedWavePacket.js";
import { isOneWellModel } from "../model/ModelTypeGuards.js";
import type { BoundStateResult } from "../model/PotentialFunction.js";
import QuantumConstants from "../model/QuantumConstants.js";
import type { SuperpositionScreenModel } from "../model/ScreenModels.js";
import type { SuperpositionConfig } from "../model/SuperpositionType.js";
import { SuperpositionType } from "../model/SuperpositionType.js";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS } from "../QuantumPotentialButtonOptions.js";
import { defined } from "../utils/defined.js";
import { CONTROL_FONTS, DIALOG_LAYOUT } from "./QuantumPotentialLayoutConstants.js";

const chartStrings = StringManager.getInstance().getChartStrings();
const controlStrings = StringManager.getInstance().getControlStrings();
const superpositionStrings = StringManager.getInstance().getSuperpositionStrings();

type SuperpositionModel = SuperpositionScreenModel;

export class SuperpositionDialog {
  private static readonly PAGE_SIZE = 6;
  private static readonly PREVIEW_WIDTH = 480;
  private static readonly PREVIEW_HEIGHT = 110;

  private readonly dialog: Dialog;
  private readonly content: Node;
  private readonly title: Text;
  private isDisposed = false;
  private accepted = false;
  private readonly originalConfig: SuperpositionConfig;
  private readonly originalDisplacement: number | null;
  private readonly amplitudeProperties: NumberProperty[] = [];
  private readonly phaseProperties: NumberProperty[] = [];
  /** Nodes built for the content that may never be attached to it (single-page paging controls). */
  private readonly detachableNodes: Node[] = [];
  private readonly model: SuperpositionModel;
  private readonly previousType: SuperpositionType;
  public constructor(model: SuperpositionModel, previousType: SuperpositionType) {
    this.model = model;
    this.previousType = previousType;
    this.originalConfig = {
      ...model.superpositionConfigProperty.value,
      amplitudes: [...model.superpositionConfigProperty.value.amplitudes],
      phases: [...model.superpositionConfigProperty.value.phases],
    };
    this.originalDisplacement = isOneWellModel(model) ? model.coherentDisplacementProperty.value : null;

    this.content = this.createContent(model.getBoundStates());
    this.title = new Text(superpositionStrings.superpositionDialogTitleStringProperty, {
      font: CONTROL_FONTS.DIALOG_TITLE,
      fill: QuantumPotentialColors.textFillProperty,
    });
    this.dialog = new Dialog(this.content, {
      title: this.title,
      accessibleName: superpositionStrings.superpositionDialogTitleStringProperty,
      xSpacing: DIALOG_LAYOUT.X_SPACING,
      ySpacing: DIALOG_LAYOUT.Y_SPACING,
      cornerRadius: DIALOG_LAYOUT.CORNER_RADIUS,
      fill: QuantumPotentialColors.controlPanelBackgroundColorProperty,
      stroke: QuantumPotentialColors.controlPanelStrokeColorProperty,
      closeButtonColor: QuantumPotentialColors.textFillProperty,
      hideCallback: () => {
        if (!this.accepted) {
          this.restoreOriginalValues();
        }
        // Let the button or key listener that hid the dialog finish before disposing it.
        queueMicrotask(() => this.dispose());
      },
    });
  }

  public show(): void {
    this.dialog.show();
  }

  /** Release the dialog and its content, which link to the global string and color Properties. */
  public dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;
    this.dialog.dispose();
    this.title.dispose();
    // Node.disposeSubtree() stops at nodes a parent already disposed, which skips the label Text
    // nested inside each push button, so collect every node first, parents before children.
    // RichText leaves are pooled (disposing them corrupts the pool), so stop at a RichText. The
    // OK/Cancel buttons are disposed too: this runs a microtask after their fire completes, and
    // they hold the label strings and sim listeners that would otherwise retain the dialog.
    const nodes: Node[] = [];
    const visit = (node: Node): void => {
      nodes.push(node);
      if (!(node instanceof RichText)) {
        node.children.forEach(visit);
      }
    };
    visit(this.content);
    nodes.push(...this.detachableNodes);
    for (const node of nodes) {
      if (!node.isDisposed) {
        node.dispose();
      }
    }
    for (const property of [...this.amplitudeProperties, ...this.phaseProperties]) {
      property.dispose();
    }
  }

  private restoreOriginalValues(): void {
    if (isOneWellModel(this.model) && this.originalDisplacement !== null) {
      this.model.coherentDisplacementProperty.value = this.originalDisplacement;
    }
    this.model.superpositionTypeProperty.value = this.previousType;
    this.model.superpositionConfigProperty.value = this.originalConfig;
  }

  private isAllStatesEqually(config: SuperpositionConfig, numStates: number): boolean {
    if (numStates === 0 || config.amplitudes.length !== numStates) {
      return false;
    }
    const amplitude = 1 / Math.sqrt(numStates);
    return config.amplitudes.every(
      (value, index) => Math.abs(value - amplitude) < 1e-6 && Math.abs(config.phases[index] ?? 0) < 1e-6,
    );
  }

  private getInitialPreset(config: SuperpositionConfig, numStates: number): SuperpositionType | "all" {
    return this.model.superpositionTypeProperty.value === SuperpositionType.CUSTOM &&
      this.isAllStatesEqually(config, numStates)
      ? "all"
      : this.model.superpositionTypeProperty.value;
  }

  private createContent(boundStates: BoundStateResult | null): Node {
    const numStates = boundStates?.energies.length ?? 0;
    const model = this.model;
    const config = boundStates
      ? model.getSuperpositionConfigForBoundStates(boundStates)
      : model.superpositionConfigProperty.value;
    const pages: Node[] = [];
    const pageCount = Math.ceil(numStates / SuperpositionDialog.PAGE_SIZE);
    let pageIndex = 0;
    let syncingCoefficients = false;
    let selectedPreset: SuperpositionType | "all" | null = this.getInitialPreset(config, numStates);
    const presetIndicators = new Map<SuperpositionType | "all", Text>();
    const setSelectedPreset = (preset: SuperpositionType | "all" | null) => {
      selectedPreset = preset;
      presetIndicators.forEach((indicator, key) => {
        indicator.opacity = key === preset ? 1 : 0;
      });
    };
    const presetButton = (label: TReadOnlyProperty<string>, type: SuperpositionType | "all", listener: () => void) => {
      const indicator = new Text(superpositionStrings.selectedPresetMarkStringProperty, {
        font: CONTROL_FONTS.LABEL,
        fill: QuantumPotentialColors.energyLevelSelectedProperty,
      });
      indicator.opacity = selectedPreset === type ? 1 : 0;
      presetIndicators.set(type, indicator);
      return new HBox({
        spacing: DIALOG_LAYOUT.LABEL_SPACING,
        children: [indicator, this.createButton(label, listener)],
      });
    };

    const preview = this.createPreview(boundStates);
    const updatePreview = preview.update;
    const customControls = new VBox({ spacing: DIALOG_LAYOUT.CONTROL_SPACING, align: "left", children: [] });

    const updateConfig = () => {
      if (syncingCoefficients) {
        return;
      }
      model.superpositionTypeProperty.value = SuperpositionType.CUSTOM;
      model.superpositionConfigProperty.value = {
        type: SuperpositionType.CUSTOM,
        amplitudes: this.amplitudeProperties.map((property) => property.value),
        phases: this.phaseProperties.map((property) => property.value),
      };
      spatialRow.visible = false;
      movingRow.visible = false;
      twoLobedRow.visible = false;
      displacementRow.visible = false;
      pairRow.visible = false;
      setSelectedPreset(SuperpositionType.CUSTOM);
      updatePreview();
    };

    const rows: Node[][] = [];
    for (let i = 0; i < numStates; i++) {
      const amplitudeProperty = new NumberProperty(Math.abs(config.amplitudes[i] ?? 0), { range: new Range(0, 1) });
      const phase = (config.phases[i] ?? 0) + ((config.amplitudes[i] ?? 0) < 0 ? Math.PI : 0);
      const phaseProperty = new NumberProperty(Math.atan2(Math.sin(phase), Math.cos(phase)), {
        range: new Range(-Math.PI, Math.PI),
      });
      this.amplitudeProperties.push(amplitudeProperty);
      this.phaseProperties.push(phaseProperty);

      const amplitudeText = new Text("", { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty });
      const phaseText = new Text("", { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty });
      amplitudeProperty.link((value) => {
        amplitudeText.string = toFixed(value, 2);
      });
      phaseProperty.link((value) => {
        phaseText.string = `${toFixed(value / Math.PI, 2)}π`;
      });
      amplitudeProperty.lazyLink(updateConfig);
      phaseProperty.lazyLink(updateConfig);

      const pattern = StringManager.getInstance().getA11yStrings().common.controls.coefficientNamePatternStringProperty;
      const amplitudeNameProperty = new PatternStringProperty(pattern, {
        index: i + 1,
        parameter: superpositionStrings.amplitudeStringProperty,
      });
      const phaseNameProperty = new PatternStringProperty(pattern, {
        index: i + 1,
        parameter: controlStrings.phaseStringProperty,
      });
      amplitudeProperty.addDisposable(amplitudeNameProperty);
      phaseProperty.addDisposable(phaseNameProperty);

      rows.push([
        new RichText(`ψ<sub>${i + 1}</sub>`, {
          font: CONTROL_FONTS.STATE,
          fill: QuantumPotentialColors.textFillProperty,
        }),
        new HSlider(amplitudeProperty, defined(amplitudeProperty.range), {
          trackSize: new Dimension2(145, 4),
          thumbSize: DIALOG_LAYOUT.THUMB_SIZE,
          accessibleName: amplitudeNameProperty,
        }),
        amplitudeText,
        new HSlider(phaseProperty, defined(phaseProperty.range), {
          trackSize: new Dimension2(100, 4),
          thumbSize: DIALOG_LAYOUT.THUMB_SIZE,
          accessibleName: phaseNameProperty,
        }),
        phaseText,
      ]);
    }

    const syncSliders = (preset: SuperpositionConfig) => {
      syncingCoefficients = true;
      for (let i = 0; i < numStates; i++) {
        const coefficient = preset.amplitudes[i] ?? 0;
        const phase = (preset.phases[i] ?? 0) + (coefficient < 0 ? Math.PI : 0);
        defined(this.amplitudeProperties[i]).value = Math.abs(coefficient);
        defined(this.phaseProperties[i]).value = Math.atan2(Math.sin(phase), Math.cos(phase));
      }
      syncingCoefficients = false;
    };

    for (let page = 0; page < pageCount; page++) {
      const header: (Node | null)[] = [
        new Text(superpositionStrings.stateStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.labelFillProperty,
        }),
        new Text(superpositionStrings.amplitudeStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.labelFillProperty,
        }),
        null,
        new Text(controlStrings.phaseStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.labelFillProperty,
        }),
        null,
      ];
      pages.push(
        new GridBox({
          xSpacing: DIALOG_LAYOUT.CONTROL_SPACING,
          ySpacing: DIALOG_LAYOUT.GRID_ROW_SPACING,
          xAlign: "left",
          rows: [
            header,
            ...rows.slice(page * SuperpositionDialog.PAGE_SIZE, (page + 1) * SuperpositionDialog.PAGE_SIZE),
          ],
          visible: page === 0,
        }),
      );
    }

    const pageLabel = new Text("", { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.labelFillProperty });
    const previousButton = this.createButton(
      superpositionStrings.previousStringProperty,
      () => {
        pageIndex--;
        showPage();
      },
      "◀",
    );
    const nextButton = this.createButton(
      superpositionStrings.nextStringProperty,
      () => {
        pageIndex++;
        showPage();
      },
      "▶",
    );
    // Shown only when the states span more than one page; dispose() must still reach them.
    this.detachableNodes.push(previousButton, pageLabel, nextButton);
    const showPage = () => {
      pages.forEach((page, index) => {
        page.visible = index === pageIndex;
      });
      pageLabel.string = `${superpositionStrings.stateStringProperty.value} ${pageIndex * SuperpositionDialog.PAGE_SIZE + 1}–${Math.min((pageIndex + 1) * SuperpositionDialog.PAGE_SIZE, numStates)} / ${numStates}`;
      previousButton.enabled = pageIndex > 0;
      nextButton.enabled = pageIndex < pageCount - 1;
    };
    if (pageCount > 0) {
      showPage();
    }

    const normalizationText = new Text("", {
      font: CONTROL_FONTS.LABEL,
      fill: QuantumPotentialColors.textFillProperty,
    });
    const updateNormalization = () => {
      const sum = this.amplitudeProperties.reduce((total, property) => total + property.value ** 2, 0);
      normalizationText.string = superpositionStrings.normalizationSumStringProperty.value + toFixed(sum, 3);
      normalizationText.fill =
        Math.abs(sum - 1) > 0.01
          ? QuantumPotentialColors.warningColorProperty.value
          : QuantumPotentialColors.textFillProperty.value;
    };
    for (const property of this.amplitudeProperties) {
      property.link(updateNormalization);
    }

    const normalize = () => {
      const norm = Math.sqrt(this.amplitudeProperties.reduce((sum, property) => sum + property.value ** 2, 0));
      if (norm > 0) {
        syncingCoefficients = true;
        for (const property of this.amplitudeProperties) {
          property.value /= norm;
        }
        syncingCoefficients = false;
        updateConfig();
      }
    };
    const allStates = () => {
      const amplitude = 1 / Math.sqrt(numStates);
      syncingCoefficients = true;
      for (const property of this.amplitudeProperties) {
        property.value = amplitude;
      }
      for (const property of this.phaseProperties) {
        property.value = 0;
      }
      syncingCoefficients = false;
      updateConfig();
      setSelectedPreset("all");
    };
    const normalizationRow = new HBox({
      spacing: DIALOG_LAYOUT.CONTROL_SPACING,
      children: [normalizationText, this.createButton(superpositionStrings.normalizeButtonStringProperty, normalize)],
    });

    if (numStates > 0) {
      customControls.children = [
        new Text(superpositionStrings.superpositionInstructionsStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.labelFillProperty,
          maxWidth: SuperpositionDialog.PREVIEW_WIDTH,
        }),
        ...pages,
        ...(pageCount > 1
          ? [new HBox({ spacing: DIALOG_LAYOUT.SECTION_SPACING, children: [previousButton, pageLabel, nextButton] })]
          : []),
        normalizationRow,
      ];
    }

    const sliderControl = (
      label: TReadOnlyProperty<string>,
      property: NumberProperty,
      format: (value: number) => string,
    ): Node => {
      const valueText = new Text("", { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty });
      property.link((value) => {
        valueText.string = format(value);
      });
      return new VBox({
        spacing: DIALOG_LAYOUT.SLIDER_LABEL_SPACING,
        align: "left",
        children: [
          new Text(label, { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty }),
          new HBox({
            spacing: DIALOG_LAYOUT.SLIDER_VALUE_SPACING,
            children: [
              new HSlider(property, defined(property.range), {
                trackSize: new Dimension2(140, 4),
                accessibleName: label,
              }),
              valueText,
            ],
          }),
        ],
      });
    };
    const locationProperty = new NumberProperty(config.position ?? 0, { range: new Range(-4, 4) });
    const widthProperty = new NumberProperty(config.width ?? 0.5, { range: new Range(0.1, 2) });
    const momentumProperty = new NumberProperty(config.momentum ?? 2, { range: new Range(-8, 8) });
    const secondPositionProperty = new NumberProperty(config.secondPosition ?? 1.5, { range: new Range(-4, 4) });
    const relativePhaseProperty = new NumberProperty(config.relativePhase ?? 0, {
      range: new Range(-Math.PI, Math.PI),
    });
    const spatialRow = new HBox({
      spacing: DIALOG_LAYOUT.SPATIAL_SPACING,
      visible: isSpatialPresetType(model.superpositionTypeProperty.value),
      children: [
        sliderControl(chartStrings.positionNmStringProperty, locationProperty, (value) => `${toFixed(value, 2)} nm`),
        sliderControl(
          superpositionStrings.packetWidthStringProperty,
          widthProperty,
          (value) => `${toFixed(value, 2)} nm`,
        ),
      ],
    });
    const movingRow = new HBox({
      visible: model.superpositionTypeProperty.value === SuperpositionType.MOVING_LOCALIZED,
      children: [
        sliderControl(
          superpositionStrings.momentumStringProperty,
          momentumProperty,
          (value) => `${toFixed(value, 2)} ℏ/nm`,
        ),
      ],
    });
    const twoLobedRow = new HBox({
      spacing: DIALOG_LAYOUT.SPATIAL_SPACING,
      visible: model.superpositionTypeProperty.value === SuperpositionType.TWO_LOBED,
      children: [
        sliderControl(
          superpositionStrings.secondPositionStringProperty,
          secondPositionProperty,
          (value) => `${toFixed(value, 2)} nm`,
        ),
        sliderControl(
          superpositionStrings.relativePhaseStringProperty,
          relativePhaseProperty,
          (value) => `${toFixed(value / Math.PI, 2)}π`,
        ),
      ],
    });
    const applySpatial = () => {
      if (!boundStates || numStates === 0) {
        return;
      }
      const type = model.superpositionTypeProperty.value;
      const projected = createProjectedWavePacket(boundStates, {
        type,
        position: locationProperty.value,
        width: widthProperty.value,
        momentum: momentumProperty.value,
        secondPosition: secondPositionProperty.value,
        relativePhase: relativePhaseProperty.value,
      });
      model.superpositionConfigProperty.value = projected;
      syncSliders(projected);
      updatePreview();
    };
    for (const property of [
      locationProperty,
      widthProperty,
      momentumProperty,
      secondPositionProperty,
      relativePhaseProperty,
    ]) {
      property.lazyLink(() => {
        if (isSpatialPresetType(model.superpositionTypeProperty.value)) {
          applySpatial();
        }
      });
    }

    const displacementRow = new VBox({
      spacing: DIALOG_LAYOUT.LABEL_SPACING,
      align: "left",
      children: [],
      visible: model.superpositionTypeProperty.value === SuperpositionType.COHERENT && isOneWellModel(model),
    });
    if (isOneWellModel(model)) {
      const displacementValue = new Text("", {
        font: CONTROL_FONTS.LABEL,
        fill: QuantumPotentialColors.textFillProperty,
      });
      const displacementProperty = new NumberProperty(model.coherentDisplacementProperty.value, {
        range: model.coherentDisplacementProperty.range,
      });
      displacementProperty.link((value) => {
        displacementValue.string = `${toFixed(value, 2)} nm`;
        model.coherentDisplacementProperty.value = value;
        if (model.superpositionTypeProperty.value === SuperpositionType.COHERENT) {
          syncSliders(model.superpositionConfigProperty.value);
        }
        updatePreview();
      });
      displacementRow.children = [
        new Text(chartStrings.positionStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.textFillProperty,
        }),
        new HBox({
          spacing: DIALOG_LAYOUT.CONTROL_SPACING,
          children: [
            new HSlider(displacementProperty, defined(displacementProperty.range), {
              trackSize: new Dimension2(245, 4),
              accessibleName: chartStrings.positionStringProperty,
            }),
            displacementValue,
          ],
        }),
      ];
    }

    const pairControls = this.createPairControls(config, numStates, syncSliders, updatePreview);
    const pairRow = pairControls.node;

    const selectPreset = (type: SuperpositionType) => {
      if (isSpatialPresetType(type)) {
        model.superpositionTypeProperty.value = type;
        applySpatial();
      } else if (type === SuperpositionType.PSI_I_PSI_J && numStates >= 2) {
        model.superpositionTypeProperty.value = type;
        pairControls.apply();
      } else if (type === SuperpositionType.SINGLE && boundStates) {
        model.showSingleState();
        syncSliders(model.getSuperpositionConfigForBoundStates(boundStates));
        updatePreview();
      } else if (type === SuperpositionType.COHERENT && isOneWellModel(model)) {
        model.superpositionTypeProperty.value = type;
        syncSliders(model.superpositionConfigProperty.value);
        updatePreview();
      } else {
        updateConfig();
      }
      spatialRow.visible = isSpatialPresetType(type);
      movingRow.visible = type === SuperpositionType.MOVING_LOCALIZED;
      twoLobedRow.visible = type === SuperpositionType.TWO_LOBED;
      displacementRow.visible = type === SuperpositionType.COHERENT && isOneWellModel(model);
      pairRow.visible = numStates >= 2 && type === SuperpositionType.PSI_I_PSI_J;
      setSelectedPreset(type);
      okButton.enabled = numStates > 0 && this.amplitudeProperties.some((property) => property.value > 0);
      updatePreview();
    };

    const twoLowestStatesButton = presetButton(
      superpositionStrings.psiIPsiJStringProperty,
      SuperpositionType.PSI_I_PSI_J,
      () => selectPreset(SuperpositionType.PSI_I_PSI_J),
    );
    twoLowestStatesButton.enabled = numStates >= 2;

    const presets = new VBox({
      spacing: DIALOG_LAYOUT.PRESET_SPACING,
      align: "left",
      children: [
        new HBox({
          spacing: DIALOG_LAYOUT.PRESET_SPACING,
          children: [
            presetButton(superpositionStrings.psiKStringProperty, SuperpositionType.SINGLE, () =>
              selectPreset(SuperpositionType.SINGLE),
            ),
            twoLowestStatesButton,
            presetButton(superpositionStrings.allStatesStringProperty, "all", allStates),
            presetButton(superpositionStrings.localizedStateStringProperty, SuperpositionType.LOCALIZED, () =>
              selectPreset(SuperpositionType.LOCALIZED),
            ),
          ],
        }),
        new HBox({
          spacing: DIALOG_LAYOUT.PRESET_SPACING,
          children: [
            presetButton(superpositionStrings.movingPacketStringProperty, SuperpositionType.MOVING_LOCALIZED, () =>
              selectPreset(SuperpositionType.MOVING_LOCALIZED),
            ),
            presetButton(superpositionStrings.twoLobedPacketStringProperty, SuperpositionType.TWO_LOBED, () =>
              selectPreset(SuperpositionType.TWO_LOBED),
            ),
            ...(isOneWellModel(model)
              ? [
                  presetButton(superpositionStrings.coherentStateStringProperty, SuperpositionType.COHERENT, () =>
                    selectPreset(SuperpositionType.COHERENT),
                  ),
                ]
              : []),
            presetButton(superpositionStrings.customStringProperty, SuperpositionType.CUSTOM, () =>
              selectPreset(SuperpositionType.CUSTOM),
            ),
          ],
        }),
      ],
    });

    const okButton = this.createButton(superpositionStrings.okButtonStringProperty, () => {
      if (model.superpositionTypeProperty.value === SuperpositionType.CUSTOM) {
        normalize();
        updateConfig();
      }
      model.isPlayingProperty.value = false;
      model.timeProperty.value = 0;
      this.accepted = true;
      this.dialog.hide();
    });
    const updateOK = () => {
      okButton.enabled = numStates > 0 && this.amplitudeProperties.some((property) => property.value > 0);
    };
    for (const property of this.amplitudeProperties) {
      property.link(updateOK);
    }
    updateOK();
    const cancelButton = this.createButton(superpositionStrings.cancelButtonStringProperty, () => this.dialog.hide());

    return new VBox({
      spacing: DIALOG_LAYOUT.SECTION_SPACING,
      align: "left",
      children: [
        presets,
        pairRow,
        spatialRow,
        movingRow,
        twoLobedRow,
        displacementRow,
        new VBox({
          spacing: DIALOG_LAYOUT.SLIDER_LABEL_SPACING,
          align: "left",
          children: [
            new RichText(superpositionStrings.superpositionEquationStringProperty, {
              font: CONTROL_FONTS.CHOICE,
              fill: QuantumPotentialColors.textFillProperty,
            }),
            new RichText(superpositionStrings.superpositionEquationHelpStringProperty, {
              font: CONTROL_FONTS.CAPTION,
              fill: QuantumPotentialColors.labelFillProperty,
              maxWidth: SuperpositionDialog.PREVIEW_WIDTH,
            }),
          ],
        }),
        ...(numStates > 0
          ? [customControls]
          : [
              new Text(superpositionStrings.noBoundStatesForSuperpositionStringProperty, {
                font: CONTROL_FONTS.STATE,
                fill: QuantumPotentialColors.textFillProperty,
              }),
            ]),
        new Text(superpositionStrings.waveFunctionPreviewStringProperty, {
          font: CONTROL_FONTS.LABEL,
          fill: QuantumPotentialColors.labelFillProperty,
        }),
        preview.node,
        new HBox({
          spacing: DIALOG_LAYOUT.COLUMN_SPACING,
          children: [
            this.createLegend(controlStrings.realPartStringProperty, QuantumPotentialColors.wavefunctionRealProperty),
            this.createLegend(
              controlStrings.imaginaryPartStringProperty,
              QuantumPotentialColors.wavefunctionImaginaryProperty,
            ),
            this.createLegend(
              controlStrings.magnitudeStringProperty,
              QuantumPotentialColors.wavefunctionMagnitudeProperty,
            ),
          ],
        }),
        new HSeparator({ stroke: QuantumPotentialColors.panelStrokeProperty }),
        new HBox({ spacing: DIALOG_LAYOUT.SECTION_SPACING, align: "center", children: [cancelButton, okButton] }),
      ],
    });
  }

  private createPairControls(
    config: SuperpositionConfig,
    numStates: number,
    syncSliders: (preset: SuperpositionConfig) => void,
    updatePreview: () => void,
  ): { node: HBox; apply: () => void } {
    if (numStates < 2) {
      return { node: new HBox({ visible: false }), apply: () => undefined };
    }
    const model = this.model;
    const initialPair = config.stateIndices ?? [0, 1];
    const maxIndex = numStates - 1;
    const firstIndex = Math.max(0, Math.min(initialPair[0], maxIndex));
    const secondIndex = Math.max(0, Math.min(initialPair[1], maxIndex));
    const firstStateProperty = new NumberProperty(firstIndex, {
      range: new Range(0, maxIndex),
    });
    const secondStateProperty = new NumberProperty(
      secondIndex === firstIndex ? (firstIndex + 1) % numStates : secondIndex,
      {
        range: new Range(0, maxIndex),
      },
    );
    const pairSlider = (label: TReadOnlyProperty<string>, property: NumberProperty) => {
      const value = new RichText("", { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty });
      property.link((index) => {
        value.string = `${superpositionStrings.stateStringProperty.value} ${index + 1} (ψ<sub>${index + 1}</sub>)`;
      });
      return new VBox({
        spacing: DIALOG_LAYOUT.SLIDER_LABEL_SPACING,
        align: "left",
        children: [
          new Text(label, { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty }),
          new HBox({
            spacing: DIALOG_LAYOUT.SLIDER_VALUE_SPACING,
            children: [
              new HSlider(property, defined(property.range), {
                trackSize: new Dimension2(180, 4),
                constrainValue: Math.round,
                keyboardStep: 1,
                shiftKeyboardStep: 1,
                thumbSize: DIALOG_LAYOUT.THUMB_SIZE,
                accessibleName: label,
              }),
              value,
            ],
          }),
        ],
      });
    };
    const node = new HBox({
      spacing: DIALOG_LAYOUT.COLUMN_SPACING,
      visible: numStates >= 2 && model.superpositionTypeProperty.value === SuperpositionType.PSI_I_PSI_J,
      children: [
        pairSlider(superpositionStrings.firstStateStringProperty, firstStateProperty),
        pairSlider(superpositionStrings.secondStateStringProperty, secondStateProperty),
      ],
    });
    const apply = () => {
      if (numStates < 2 || model.superpositionTypeProperty.value !== SuperpositionType.PSI_I_PSI_J) {
        return;
      }
      const first = firstStateProperty.value;
      const second = secondStateProperty.value;
      const amplitudes = new Array(numStates).fill(0);
      amplitudes[first] = 1 / Math.sqrt(2);
      amplitudes[second] = 1 / Math.sqrt(2);
      const preset: SuperpositionConfig = {
        type: SuperpositionType.PSI_I_PSI_J,
        amplitudes,
        phases: new Array(numStates).fill(0),
        stateIndices: [first, second],
      };
      model.superpositionConfigProperty.value = preset;
      syncSliders(preset);
      updatePreview();
    };
    let syncingPair = false;
    firstStateProperty.lazyLink((first) => {
      if (syncingPair) {
        return;
      }
      if (first === secondStateProperty.value) {
        syncingPair = true;
        secondStateProperty.value = (first + 1) % numStates;
        syncingPair = false;
      }
      apply();
    });
    secondStateProperty.lazyLink((second) => {
      if (syncingPair) {
        return;
      }
      if (second === firstStateProperty.value) {
        syncingPair = true;
        firstStateProperty.value = (second + 1) % numStates;
        syncingPair = false;
      }
      apply();
    });
    return { node, apply };
  }

  private createLegend(label: TReadOnlyProperty<string>, color: TReadOnlyProperty<Color>): Node {
    return new HBox({
      spacing: DIALOG_LAYOUT.LEGEND_SPACING,
      children: [
        new Line(0, 0, 18, 0, { stroke: color, lineWidth: 2 }),
        new Text(label, { font: CONTROL_FONTS.CAPTION, fill: QuantumPotentialColors.labelFillProperty }),
      ],
    });
  }

  private createButton(label: TReadOnlyProperty<string>, listener: () => void, icon?: string): RectangularPushButton {
    return new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      content: new Text(icon ?? label, { font: CONTROL_FONTS.LABEL, fill: QuantumPotentialColors.textFillProperty }),
      accessibleName: label,
      listener,
    });
  }

  private createPreview(boundStates: BoundStateResult | null): { node: Node; update: () => void } {
    const width = SuperpositionDialog.PREVIEW_WIDTH;
    const height = SuperpositionDialog.PREVIEW_HEIGHT;
    const xMinNm = -4;
    const xMaxNm = 4;
    const realPath = new Path(null, { stroke: QuantumPotentialColors.wavefunctionRealProperty, lineWidth: 2 });
    const imaginaryPath = new Path(null, {
      stroke: QuantumPotentialColors.wavefunctionImaginaryProperty,
      lineWidth: 2,
    });
    const magnitudePath = new Path(null, {
      stroke: QuantumPotentialColors.wavefunctionMagnitudeProperty,
      lineWidth: 2,
    });
    const ticks: Node[] = [];
    for (const value of [-4, -2, 0, 2, 4]) {
      const x = ((value - xMinNm) / (xMaxNm - xMinNm)) * width;
      ticks.push(new Line(x, height, x, height + 5, { stroke: QuantumPotentialColors.axisProperty }));
      const label = new Text(String(value), {
        font: CONTROL_FONTS.CAPTION,
        fill: QuantumPotentialColors.labelFillProperty,
      });
      label.centerX = x;
      label.top = height + 7;
      ticks.push(label);
    }
    const node = new Node({
      children: [
        new Rectangle(0, 0, width, height, {
          fill: QuantumPotentialColors.backgroundColorProperty,
          stroke: QuantumPotentialColors.panelStrokeProperty,
        }),
        new Line(0, height / 2, width, height / 2, { stroke: QuantumPotentialColors.gridLineProperty }),
        realPath,
        imaginaryPath,
        magnitudePath,
        ...ticks,
      ],
    });

    const update = () => {
      const wave = this.model.getTimeEvolvedSuperposition(0);
      if (!(wave && boundStates) || boundStates.xGrid.length < 2) {
        return;
      }
      const max = wave.maxMagnitude || 1;
      const plot = (values: readonly number[]): Shape => {
        const shape = new Shape();
        const count = Math.min(values.length, boundStates.xGrid.length);
        let hasPoint = false;
        for (let i = 0; i < count; i++) {
          const positionNm = defined(boundStates.xGrid[i]) * QuantumConstants.M_TO_NM;
          if (positionNm < xMinNm || positionNm > xMaxNm) {
            continue;
          }
          const x = ((positionNm - xMinNm) / (xMaxNm - xMinNm)) * width;
          const y = height / 2 - (defined(values[i]) / max) * (height * 0.42);
          if (!hasPoint) {
            shape.moveTo(x, y);
            hasPoint = true;
          } else {
            shape.lineTo(x, y);
          }
        }
        return shape;
      };
      realPath.shape = plot(wave.realPart);
      imaginaryPath.shape = plot(wave.imagPart);
      magnitudePath.shape = plot(wave.magnitude);
    };
    update();
    return { node, update };
  }
}
