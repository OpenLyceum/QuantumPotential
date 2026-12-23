/** The Airy functions and their zeros, against reference values (SciPy, which agrees with DLMF table 9.9.1). */

import { describe, expect, it } from "vitest";
import { getAiryZero } from "../../../src/common/model/analytical-solutions/airy-utilities.js";
import { solveAsymmetricTrianglePotential } from "../../../src/common/model/analytical-solutions/asymmetric-triangle-potential.js";
import { airy } from "../../../src/common/model/analytical-solutions/math-utilities.js";
import QuantumConstants from "../../../src/common/model/QuantumConstants.js";

const ZEROS = [
  -2.338107, -4.087949, -5.52056, -6.786708, -7.944134, -9.022651, -10.040174, -11.008524, -11.936016, -12.828777,
  -13.691489, -14.52783, -15.340755, -16.132685, -16.905634, -17.6613, -18.401133, -19.12638, -19.83813, -20.537333,
  -21.22483, -21.901368, -22.567613, -23.224165, -23.871564, -24.510301, -25.140821, -25.763531, -26.378805, -26.986985,
];

// x, Ai, Ai′, Bi, Bi′
const VALUES = [
  [-12, -0.0665551750544, 1.02311045337, -0.295719912078, -0.236732197831],
  [-7.5, 0.321775716381, 0.318809506699, -0.112463485076, 0.877802281546],
  [-6.9, 0.10168799774, -0.871031058686, 0.332837842983, 0.27926390597],
  [-2, 0.227407428202, 0.618259020742, -0.412302587956, 0.278795166921],
  [1, 0.135292416313, -0.159147441297, 1.20742359495, 0.932435933393],
  [4, 0.000951563851205, -0.0019586409502, 83.8470714085, 161.926683505],
  [5.7, 2.08058177133e-5, -5.05478116845e-5, 3206.79972423, 7508.14891133],
  [5.8, 1.63017505859e-5, -3.99339524371e-5, 4057.19997396, 9587.30503037],
  [8, 4.6922076161e-8, -1.34143929791e-7, 1199586.00412, 3354342.31274],
] as const;

describe("Airy functions", () => {
  it.each(VALUES)("match reference values at x = %d", (x, ai, aiPrime, bi, biPrime) => {
    const value = airy(x);
    expect(value.ai / ai).toBeCloseTo(1, 6);
    expect(value.aiPrime / aiPrime).toBeCloseTo(1, 6);
    expect(value.bi / bi).toBeCloseTo(1, 6);
    expect(value.biPrime / biPrime).toBeCloseTo(1, 6);
  });

  it("have the published zeros", () => {
    ZEROS.forEach((zero, n) => {
      expect(getAiryZero(n), `zero ${n + 1}`).toBeCloseTo(zero, 5);
    });
  });
});

it("makes every asymmetric-triangle state vanish at the wall", () => {
  const slope = (12 * QuantumConstants.EV_TO_JOULES) / 5.5e-9;
  const { wavefunctions } = solveAsymmetricTrianglePotential(slope, QuantumConstants.ELECTRON_MASS, 40, {
    xMin: 0,
    xMax: 12e-9,
    numPoints: 3001,
  });
  for (const psi of wavefunctions) {
    expect(Math.abs(psi[0]!)).toBeLessThan(1e-6 * Math.max(...psi.map(Math.abs)));
  }
});
