/** Ten coupled wells: nearly degenerate bands must still give distinct, orthogonal states, and a capped list says so. */

import { expect, it } from "vitest";
import type { BaseModel } from "../../../src/common/model/BaseModel.js";
import { PotentialType } from "../../../src/common/model/PotentialFunction.js";
import { ManyWellsModel } from "../../../src/many-wells/model/ManyWellsModel.js";
import { TwoWellsModel } from "../../../src/two-wells/model/TwoWellsModel.js";

function createArray(type: PotentialType, width: number, separation: number, field: number, mass = 1): ManyWellsModel {
  const model = new ManyWellsModel();
  model.potentialTypeProperty.value = type;
  model.numberOfWellsProperty.value = 10;
  model.wellWidthProperty.value = width;
  model.wellSeparationProperty.value = separation;
  model.electricFieldProperty.value = field;
  model.particleMassProperty.value = mass;
  model.flushBoundStateInvalidation();
  return model;
}

/** Largest |⟨ψᵢ|ψⱼ⟩| over pairs of the lowest states. */
function getLargestOverlap(model: BaseModel): number {
  const { xGrid, wavefunctions } = model.getBoundStates()!;
  const dx = xGrid[1]! - xGrid[0]!;
  const lowest = wavefunctions.slice(0, 60);
  let largest = 0;
  lowest.forEach((a, i) => {
    for (const b of lowest.slice(0, i)) {
      largest = Math.max(largest, Math.abs(a.reduce((sum, value, k) => sum + value * b[k]!, 0) * dx));
    }
  });
  return largest;
}

it.each([
  [PotentialType.MULTI_SQUARE_WELL, 3, 0.7, 0, 1],
  [PotentialType.MULTI_POSCHL_TELLER, 2.5, 0.5, 0, 1],
  [PotentialType.MULTI_POSCHL_TELLER, 3, 0.7, 0, 1],
  [PotentialType.MULTI_POSCHL_TELLER, 3, 0.7, 0.625, 1],
  [PotentialType.MULTI_SQUARE_WELL, 1.8, 0.2, 0, 50],
] as const)(
  "%s, width %d nm, gap %d nm, field %d V/nm, mass %d: states are orthogonal",
  (type, width, separation, field, mass) => {
    const model = createArray(type, width, separation, field, mass);
    expect(getLargestOverlap(model)).toBeLessThan(1e-6);
    model.dispose();
  },
);

it("finds the lowest pair of a heavy particle in two separated wells", () => {
  const model = new TwoWellsModel();
  model.potentialTypeProperty.value = PotentialType.DOUBLE_POSCHL_TELLER;
  model.wellSeparationProperty.value = 4;
  model.wellWidthProperty.value = 3;
  model.particleMassProperty.value = 50;
  model.flushBoundStateInvalidation();
  const [first, second, third] = model.getEnergyLevels() as [number, number, number];
  // E₀ of one well, −(ℏ²/2ma²)s² with a = 1.5 nm, less the tail of the other. The sweeps grow by hundreds of
  // decades here, which once hid the lowest twenty levels.
  expect(first).toBeCloseTo(-12.94, 2);
  expect(second - first).toBeLessThan(1e-6);
  expect(third - first).toBeGreaterThan(0.1);
  expect(getLargestOverlap(model)).toBeLessThan(1e-6);
  model.dispose();
});

it("lists every state of ten default wells, up to the barrier top", () => {
  const model = createArray(PotentialType.MULTI_SQUARE_WELL, 1.8, 0.2, 0);
  const states = model.getBoundStates()!;
  expect(states.isTruncated).toBeUndefined();
  expect(states.energies.length).toBeGreaterThan(100);
  expect(model.getEnergyLevels().at(-1)).toBeGreaterThan(11.5);
  model.dispose();
});

it("marks the list as truncated when more states are bound than are kept", () => {
  const model = createArray(PotentialType.MULTI_SQUARE_WELL, 1.8, 0.2, 0, 50);
  expect(model.getBoundStates()!.isTruncated).toBe(true);
  model.dispose();
});
