/**
 * The closed-form eigenstates behind Intro and One Well. The derivative tools ask for one position at a time, which
 * once gave no slope (Morse) or a wrong one (Triangular), and states wider than the chart were cut off there.
 */

import { describe, expect, it } from "vitest";
import { PotentialType } from "../../../src/common/model/PotentialFunction.js";
import QuantumConstants from "../../../src/common/model/QuantumConstants.js";
import { IntroModel } from "../../../src/intro/model/IntroModel.js";

const POTENTIALS = [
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

function createModel(type: PotentialType, change: (model: IntroModel) => void = () => undefined): IntroModel {
  const model = new IntroModel();
  model.potentialTypeProperty.value = type;
  change(model);
  model.flushBoundStateInvalidation();
  return model;
}

function integrate(xGrid: readonly number[], values: readonly number[]): number {
  let sum = 0;
  for (let i = 1; i < xGrid.length; i++) {
    sum += ((values[i]! + values[i - 1]!) / 2) * (xGrid[i]! - xGrid[i - 1]!);
  }
  return sum;
}

describe.each(POTENTIALS)("%s", (type) => {
  it("gives ψ, ψ′ and ψ″ at single points that match the plotted curve", () => {
    const model = createModel(type);
    const { xGrid, wavefunctions } = model.getBoundStates()!;

    for (const index of [0, 1, 4, 7]) {
      const psi = wavefunctions[index]!;
      const scale = Math.max(...psi.map(Math.abs)) / Math.sqrt(QuantumConstants.M_TO_NM);
      for (const target of [0.31, 0.77, 1.23]) {
        // Three neighbouring grid points, whose spacing is not uniform for the Coulomb potential
        const i = xGrid.findIndex((x) => x * QuantumConstants.M_TO_NM >= target);
        const [x0, x1, x2] = [i - 1, i, i + 1].map((j) => xGrid[j]! * QuantumConstants.M_TO_NM) as [
          number,
          number,
          number,
        ];
        const [y0, y1, y2] = [i - 1, i, i + 1].map((j) => psi[j]! / Math.sqrt(QuantumConstants.M_TO_NM)) as [
          number,
          number,
          number,
        ];
        const slopeBefore = (y1 - y0) / (x1 - x0);
        const slopeAfter = (y2 - y1) / (x2 - x1);
        const slope = (slopeBefore * (x2 - x1) + slopeAfter * (x1 - x0)) / (x2 - x0);
        const curvature = (2 * (slopeAfter - slopeBefore)) / (x2 - x0);

        // Tolerances relative to the state's amplitude and a wavenumber of ~10 nm⁻¹
        const at = model.getWavefunctionAtPosition(index, x1)!;
        expect(at, `state ${index + 1} at ${target} nm`).not.toBeNull();
        expect(Math.abs(at.value - y1)).toBeLessThan(1e-9 * scale);
        expect(Math.abs(at.firstDerivative - slope)).toBeLessThan(1e-2 * 10 * scale);
        expect(Math.abs(at.secondDerivative - curvature)).toBeLessThan(1e-2 * 100 * scale);
      }
    }
    model.dispose();
  });

  it.each([
    ["at its preset", () => undefined],
    [
      "for a shallow, wide well",
      (model: IntroModel) => {
        model.wellWidthProperty.value = 6;
        model.wellDepthProperty.value = 1;
        model.barrierHeightProperty.value = 0.2;
      },
    ],
    [
      "for a heavy particle",
      (model: IntroModel) => {
        model.particleMassProperty.value = 50;
      },
    ],
  ] as const)("lists only states whose probability is all on the grid, %s", (_name, change) => {
    const model = createModel(type, change);
    const { xGrid, wavefunctions } = model.getBoundStates()!;
    const norms = wavefunctions.map((psi) =>
      integrate(
        xGrid,
        psi.map((value) => value * value),
      ),
    );
    expect(Math.min(...norms)).toBeGreaterThan(0.99);
    expect(Math.max(...norms)).toBeLessThan(1.001);
    model.dispose();
  });
});

it("measures the probability on the chart of a Morse state that lies mostly beyond it", () => {
  const model = createModel(PotentialType.MORSE);
  const top = model.getBoundStates()!.energies.length - 1;
  expect(model.getProbabilityInRegion(-4, 4, top, 0, false)).toBeLessThan(50);
  expect(model.getProbabilityInRegion(-40, 40, top, 0, false)).toBeGreaterThan(99);
  model.dispose();
});

it("says when a finite spectrum is not listed in full", () => {
  const complete = createModel(PotentialType.MORSE);
  expect(complete.getBoundStates()!.isTruncated).toBeUndefined();
  complete.dispose();

  // The last level is bound by so little that it spreads over ~100 nm
  const shallow = createModel(PotentialType.MORSE, (model) => {
    model.wellWidthProperty.value = 6;
    model.wellDepthProperty.value = 0.1;
  });
  expect(shallow.getBoundStates()!.isTruncated).toBe(true);
  shallow.dispose();
});
