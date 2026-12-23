/** A superposition keeps its meaning, and its normalization, when the well it was made in changes. */

import { describe, expect, it } from "vitest";
import type { BaseModel } from "../../../src/common/model/BaseModel.js";
import { PotentialType } from "../../../src/common/model/PotentialFunction.js";
import { type SuperpositionConfig, SuperpositionType } from "../../../src/common/model/SuperpositionType.js";
import { ManyWellsModel } from "../../../src/many-wells/model/ManyWellsModel.js";
import { OneWellModel } from "../../../src/one-well/model/OneWellModel.js";

function totalProbability(model: BaseModel): number {
  return model.getProbabilityInRegion(-100, 100, 0, 0, true)! / 100;
}

function change(model: BaseModel, edit: () => void): void {
  edit();
  model.flushBoundStateInvalidation();
}

it("keeps a coherent state coherent at its displacement", () => {
  const model = new OneWellModel();
  change(model, () => {
    model.potentialTypeProperty.value = PotentialType.HARMONIC_OSCILLATOR;
  });
  model.superpositionTypeProperty.value = SuperpositionType.COHERENT;
  model.coherentDisplacementProperty.value = 1;
  const getMean = () => model.getPositionStatistics(0, true)!.avg;
  expect(getMean()).toBeCloseTo(1, 3);

  change(model, () => {
    model.wellWidthProperty.value = 3;
  });
  expect(getMean()).toBeCloseTo(1, 3);
  change(model, () => {
    model.particleMassProperty.value = 5;
  });
  expect(getMean()).toBeCloseTo(1, 3);
  model.dispose();
});

const CHOICES: readonly SuperpositionConfig[] = [
  { type: SuperpositionType.PSI_I_PSI_J, amplitudes: [], phases: [], stateIndices: [0, 5] },
  { type: SuperpositionType.CUSTOM, amplitudes: [0.6, 0, 0, 0, 0, 0.8], phases: [0, 0, 0, 0, 0, 1] },
  { type: SuperpositionType.CUSTOM, amplitudes: [0, 0, 0, 0, 0, 1], phases: [0, 0, 0, 0, 0, 0] },
  { type: SuperpositionType.LOCALIZED, amplitudes: [], phases: [], position: 0.2, width: 0.3 },
  { type: SuperpositionType.COHERENT, amplitudes: [], phases: [] },
];

describe("normalization", () => {
  it.each(CHOICES)("survives every parameter change: $type $amplitudes", (config) => {
    const model = new OneWellModel();
    change(model, () => {
      model.potentialTypeProperty.value = PotentialType.FINITE_WELL;
    });
    model.superpositionTypeProperty.value = config.type;
    model.superpositionConfigProperty.value = config;
    expect(totalProbability(model)).toBeCloseTo(1, 2);

    const edits: (() => void)[] = [
      () => {
        model.wellWidthProperty.value = 0.8; // leaves five states
      },
      () => {
        model.wellDepthProperty.value = 0.3; // leaves one
      },
      () => {
        model.particleMassProperty.value = 4;
      },
      () => {
        model.potentialTypeProperty.value = PotentialType.MORSE;
      },
      () => {
        model.potentialTypeProperty.value = PotentialType.ROSEN_MORSE;
      },
      () => {
        model.barrierHeightProperty.value = 1;
      },
    ];
    for (const edit of edits) {
      change(model, edit);
      expect(totalProbability(model)).toBeCloseTo(1, 2);
    }
    model.dispose();
  });
});

it("replaces a chosen state while it is not bound, and returns to it when it is", () => {
  const model = new OneWellModel();
  change(model, () => {
    model.potentialTypeProperty.value = PotentialType.FINITE_WELL;
  });
  model.superpositionTypeProperty.value = SuperpositionType.PSI_I_PSI_J;
  model.superpositionConfigProperty.value = {
    type: SuperpositionType.PSI_I_PSI_J,
    amplitudes: [],
    phases: [],
    stateIndices: [0, 5],
  };
  const getPair = () => model.getSuperpositionConfigForBoundStates(model.getBoundStates()!).stateIndices;
  change(model, () => {
    model.wellWidthProperty.value = 0.8;
  });
  expect(model.getBoundStates()!.energies).toHaveLength(5);
  expect(getPair()).toEqual([0, 4]);
  change(model, () => {
    model.wellWidthProperty.value = 3;
  });
  expect(getPair()).toEqual([0, 5]);
  model.dispose();
});

it("returns to a single state when an energy level is chosen, but not when the model adjusts the selection", () => {
  const model = new ManyWellsModel();
  model.superpositionTypeProperty.value = SuperpositionType.CUSTOM;
  model.superpositionConfigProperty.value = { type: SuperpositionType.CUSTOM, amplitudes: [0.6, 0.8], phases: [0, 0] };

  // Choosing the level that is already selected counts too
  model.selectEnergyLevel(0);
  expect(model.superpositionTypeProperty.value).toBe(SuperpositionType.SINGLE);
  expect(model.getSuperpositionConfigForBoundStates(model.getBoundStates()!).amplitudes[0]).toBe(1);

  const last = model.getEnergyLevels().length - 1;
  model.selectEnergyLevel(last);
  model.superpositionTypeProperty.value = SuperpositionType.LOCALIZED;
  change(model, () => {
    model.numberOfWellsProperty.value = 1;
  });
  model.getBoundStates();
  model.step(0);
  expect(model.selectedEnergyLevelIndexProperty.value).toBeLessThan(last);
  expect(model.superpositionTypeProperty.value).toBe(SuperpositionType.LOCALIZED);
  model.dispose();
});
