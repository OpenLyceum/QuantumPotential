/** What the charts do around the plots: descriptions, keys, the measuring tools and the superposition dialog. */

import { BooleanProperty, type Property } from "scenerystack/axon";
import { Node } from "scenerystack/scenery";
import { beforeAll, describe, expect, it } from "vitest";
import { PotentialType } from "../src/common/model/PotentialFunction.js";
import { SuperpositionType } from "../src/common/model/SuperpositionType.js";
import { QuantumPotentialScreenSummaryContent } from "../src/common/view/accessibility/QuantumPotentialScreenSummaryContent.js";
import { ControlPanelNode } from "../src/common/view/ControlPanelNode.js";
import { EnergyChartNode } from "../src/common/view/EnergyChartNode.js";
import { pauseWhenTabHidden } from "../src/common/view/pauseWhenTabHidden.js";
import { WaveFunctionChartNode } from "../src/common/view/WaveFunctionChartNode.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { IntroModel } from "../src/intro/model/IntroModel.js";
import { IntroViewState } from "../src/intro/view/IntroViewState.js";
import { OneWellModel } from "../src/one-well/model/OneWellModel.js";
import { OneWellViewState } from "../src/one-well/view/OneWellViewState.js";

/** The text of a Node's PDOM description. */
function getDescription(node: Node): string {
  const content = node.descriptionContent as string | { value: string } | null;
  return typeof content === "object" ? (content?.value ?? "") : content;
}

function findNodes(root: Node, isWanted: (node: Node) => boolean): Node[] {
  return [...(isWanted(root) ? [root] : []), ...root.children.flatMap((child) => findNodes(child, isWanted))];
}

/** Lets the microtasks that draw a chart run. */
async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

beforeAll(() => StringManager.getInstance());

describe("descriptions after a change", () => {
  it("read the levels solved for the new parameters", () => {
    const model = new IntroModel();
    const viewState = new IntroViewState();
    const energyChart = new EnergyChartNode(model, viewState);
    const waveFunctionChart = new WaveFunctionChartNode(model, viewState);
    const summary = new QuantumPotentialScreenSummaryContent(model, {
      screenDescriptionStringProperty:
        StringManager.getInstance().getIntroA11yStrings().screenSummary.playAreaStringProperty,
    }) as unknown as { currentStateProperty: { value: string } };

    const edits: (() => void)[] = [
      () => {
        model.wellWidthProperty.value = 1;
      },
      () => {
        model.particleMassProperty.value = 2;
      },
      () => {
        model.potentialTypeProperty.value = PotentialType.HARMONIC_OSCILLATOR;
      },
      () => {
        model.potentialTypeProperty.value = PotentialType.ROSEN_MORSE;
      },
      () => {
        model.barrierHeightProperty.value = 1;
      },
    ];
    for (const edit of edits) {
      edit();
      model.flushBoundStateInvalidation();
      const levels = model.getEnergyLevels();
      expect(summary.currentStateProperty.value).toContain(`level 1 of ${levels.length} `);
      expect(summary.currentStateProperty.value).toContain(levels[0]!.toFixed(3).replace("-", ""));
      expect(getDescription(energyChart)).toContain(`Found ${levels.length} bound states`);
      const { avg, rms } = model.getPositionStatistics(0)!;
      expect(getDescription(waveFunctionChart)).toContain(rms.toFixed(2));
      expect(getDescription(waveFunctionChart)).toContain(Math.abs(avg).toFixed(2));
    }
    model.dispose();
  });

  it("follow a superposition that is stepped or replaced", () => {
    const model = new OneWellModel();
    const chart = new WaveFunctionChartNode(model, new OneWellViewState());
    model.superpositionTypeProperty.value = SuperpositionType.PSI_I_PSI_J;
    const initial = getDescription(chart);
    model.step(3, true);
    const stepped = getDescription(chart);
    expect(stepped).not.toBe(initial);
    model.superpositionConfigProperty.value = {
      type: SuperpositionType.PSI_I_PSI_J,
      amplitudes: [],
      phases: [],
      stateIndices: [3, 4],
    };
    expect(getDescription(chart)).not.toBe(stepped);
    model.dispose();
  });

  it("say when only the lowest states are listed", () => {
    const model = new IntroModel();
    const chart = new EnergyChartNode(model, new IntroViewState());
    model.potentialTypeProperty.value = PotentialType.MORSE;
    model.wellWidthProperty.value = 6;
    model.wellDepthProperty.value = 0.1;
    model.flushBoundStateInvalidation();
    const notice = `Only the lowest ${model.getEnergyLevels().length} states are shown.`;
    expect(getDescription(chart)).toContain(notice);
    expect(findNodes(chart, (node) => "string" in node && node.string === notice)).toHaveLength(1);
    model.dispose();
  });
});

it("moves between levels with the keys pressed on a level, not on a potential handle", async () => {
  const model = new IntroModel();
  const chart = new EnergyChartNode(model, new IntroViewState());
  await settle();

  const press = (target: Node): void => {
    const trail = target.getUniqueTrail();
    for (const listener of chart.inputListeners) {
      listener.keydown?.({
        trail,
        target,
        domEvent: new KeyboardEvent("keydown", { key: "ArrowRight" }),
      } as unknown as Parameters<NonNullable<typeof listener.keydown>>[0]);
    }
  };

  press(chart.potentialHandlesLayer.children[0]!);
  expect(model.selectedEnergyLevelIndexProperty.value).toBe(0);
  press(findNodes(chart, (node) => node.tagName === "button" && node.ariaRole === "radio")[0]!);
  expect(model.selectedEnergyLevelIndexProperty.value).toBe(1);
  model.dispose();
});

it("puts the measuring tools away on reset, with their markers where they started", () => {
  const model = new IntroModel();
  const chart = new WaveFunctionChartNode(model, new IntroViewState(), { fixedDisplayMode: "waveFunction" });
  const getPositions = () =>
    findNodes(chart, (node) => node.ariaRole === "slider")
      .map((node) => node.getPDOMAttributes())
      .map((attributes) => attributes.find(({ attribute }) => attribute === "aria-valuenow")?.value);
  const initial = getPositions();
  expect(initial).toHaveLength(4);

  const shown = [chart.showAreaToolProperty, chart.showCurvatureToolProperty, chart.showDerivativeToolProperty];
  for (const property of shown) {
    property.value = true;
  }
  for (const marker of ["leftMarkerXProperty", "rightMarkerXProperty"]) {
    const tool = (chart as unknown as { areaMeasurementTool: Record<string, Property<number>> }).areaMeasurementTool;
    tool[marker]!.value += 0.5;
  }
  for (const name of ["derivativeTool", "curvatureTool"]) {
    const tool = (chart as unknown as Record<string, { markerXProperty: Property<number> }>)[name]!;
    tool.markerXProperty.value = -2;
  }
  expect(getPositions()).not.toEqual(initial);

  chart.reset();
  expect(shown.map((property) => property.value)).toEqual([false, false, false]);
  expect(getPositions()).toEqual(initial);
  model.dispose();
});

it("offers the classical probability on One Well", () => {
  const model = new OneWellModel();
  const { graphPanel } = new ControlPanelNode(model, new OneWellViewState(), new Node());
  const label = StringManager.getInstance().getControlStrings().classicalProbabilityDensityStringProperty.value;
  expect(findNodes(graphPanel, (node) => "string" in node && node.string === label)).toHaveLength(1);
  model.dispose();
});

it("pauses the active model when the tab is hidden, if the preference is on", () => {
  const model = new OneWellModel();
  const visibleProperty = new BooleanProperty(true);
  const preferenceProperty = new BooleanProperty(false);
  pauseWhenTabHidden(visibleProperty, preferenceProperty, () => model);
  model.isPlayingProperty.value = true;

  visibleProperty.value = false;
  expect(model.isPlayingProperty.value).toBe(true);
  visibleProperty.value = true;

  preferenceProperty.value = true;
  visibleProperty.value = false;
  expect(model.isPlayingProperty.value).toBe(false);
  visibleProperty.value = true;
  expect(model.isPlayingProperty.value).toBe(false);
  model.dispose();
});
