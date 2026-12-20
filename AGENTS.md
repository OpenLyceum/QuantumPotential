# AGENTS.md — Quantum Potential (QuantumPotential)

Sim-specific context for AI assistants. General SceneryStack guidance: [OpenLyceum/.github/AGENTS.md](https://github.com/OpenLyceum/.github/blob/main/AGENTS.md).

## Project

Four-screen SceneryStack simulation of **bound states in 1D potential wells** — *Intro*, *One Well*,
*Two Wells*, *Many Wells* — re-solving the time-independent Schrödinger equation live as the user
drags and reshapes the well. Inspired by PhET's *Quantum Bound States*. The class prefix is
**`QuantumPotential`** (historical name: Quantum Physics Potential Wells); the repo, package and namespace id
are `QuantumPotential` / `quantum-potential`.

Educator physics: [`doc/model.md`](doc/model.md). Architecture: [`doc/implementation-notes.md`](doc/implementation-notes.md).

## Key files

| Area | Location |
|---|---|
| Screen models | `src/{intro,one-well,two-wells,many-wells}/model/*Model.ts`, all extending `src/common/model/BaseModel.ts`; Intro and One Well share `SingleWellModel.ts` (bound states, turning points, classical probability) |
| Solver facade | `src/common/model/Schrodinger1DSolver.ts` — analytical when possible, else Numerov (`?numericalMethod=fgh` for the FGH cross-check); converts SI ↔ the solver's nm/eV/mₑ. `PotentialFactory` builds the closed-form solution for each single-well type |
| Numerical solver | `src/common/model/numerov/` (Numerov shooting, ported from PhET *Quantum Bound States*); `FGHSolver.ts` kept as a cross-check, loaded on demand (`Schrodinger1DSolver.loadFGH()`) so it stays out of the main bundle |
| Closed-form solutions | `src/common/model/analytical-solutions/` (one file per potential, each an `AnalyticalSolution` subclass plus standalone helpers); `multiPoschlTellerPotential.ts` for the smooth multi-well V(x); `ClassicalProbability.ts` for the regularized 1/v density every potential shares |
| Charts | `src/common/view/{WaveFunction,Energy,Wavenumber}ChartNode.ts` (extend `BaseChartNode`), tools in `chart-tools/`; `StatisticsIndicator` draws the ⟨q⟩ ± σ overlay on the probability-density and wavenumber charts |
| Layout | `BaseScreenView.createStandardLayout` (One/Two/Many Wells): QBS-style energy chart over the wave-function chart (shared x axis), energy panel + graph panel on the right, time controls below |
| Control panels | `src/common/view/ControlPanelNode.ts` builds `energyPanel` + `graphPanel`; `src/intro/view/IntroControlPanelNode.ts` (Intro); `QuantumPotentialNumberControl` (◀ value ▶ spinner) |
| Potential handles | `src/common/view/handles/` — `PotentialHandleNode` (drag + accessible slider), `PotentialHandlesLayer` (per-potential anchors) |
| Shared model contracts | `src/common/model/ScreenModels.ts` — single-well, superposition and multi-well capabilities consumed by shared controls; concrete screens implement these contracts |
| Shared UI styling | `src/common/view/QuantumPotentialLayoutConstants.ts` (panel and dialog fonts and spacing), `src/common/QuantumPotentialPanel.ts`, `QuantumPotentialButtonOptions.ts`, `QuantumPotentialControlOptions.ts` |
| A11y | `src/common/view/accessibility/` (`QuantumPotentialDescriber`, `QuantumPotentialAlerter`); screen summary in `BaseScreenView`, `src/common/view/QuantumPotentialKeyboardHelpContent.ts` |
| Preferences | `src/preferences/` — `QuantumPotentialPreferencesModel` (auto-pause), `QuantumPotentialPreferencesNode`, `quantumPotentialQueryParameters` (`numericalMethod`, `numberOfPoints`) |
| Colors / namespace | `src/QuantumPotentialColors.ts`, `src/QuantumPotentialNamespace.ts` |
| Logging | `src/common/utils/Logger.ts` — the **only** place in `src/` allowed to use `console` |

## Model

- **Models compute, views render.** All physics (solving, normalization, integration, time
  evolution, interpolation) lives in `model/`; views ask the model (`getTimeEvolvedSuperposition`,
  `getProbabilityInRegion`, `getWavefunctionAtPosition`, …) and never do physics themselves.
- **SI inside, display units at the edge.** Solvers work in metres/joules/kg; conversion to nm/eV
  happens when handing data to views.
- **One numerical solver: Numerov shooting**, used only by the double Pöschl–Teller (Two Wells) and the
  Many Wells potentials (every other potential is analytical). It brackets states by node count, mirrors symmetric potentials, matches log-derivatives
  for tilted ones, and cleans up with inverse iteration. The grid is odd (`?numberOfPoints`, default
  1001), and the spacing is refined to ≤ 8 pm. `?numericalMethod=fgh` is a developer cross-check.
  There is no solver choice in Preferences.
- **Many Wells' solver domain grows with the structure** (±max(4 nm, half-width + 1.5 nm)). The chart
  stays at ±4 nm and clips. The electric field (V/nm) enters the physics as V = eℰx.
- **Views and models use the solved potential** (`BaseModel.getPotentialEnergy`), never a re-derived one.
  One Well once computed its turning points from its own copy of V(x), with the wrong Coulomb strength. This
  is the analytical solution's own `createPotential()` when there is one, and the model's
  `calculatePotentialEnergy` otherwise. The per-type drawing code it replaced was wrong in several places:
  Many Wells barriers were 10× too wide, the Two Wells wells overlapped, Morse was unshifted, and the
  asymmetric triangle had no wall.
- **`BaseModel.dispose()`** must unlink any link a model makes to a global or preferences Property.
  There are none today; add the unlink there if you add a link, or `tests/memory-leak.test.ts` fails.
- **Per-screen defaults go through the `BaseModel` constructor** (`BaseModelOptions`: potential type,
  well width + range, superposition config) so every Property's `reset()` returns to the screen's own
  default. Don't assign defaults after `super()`.
- **ψ(x,t) is cached per frame.** `getTimeEvolvedSuperposition(t)` (and its `…InNmUnits` twin) is cached on
  (bound states, superposition config, t), so the chart, its y-range fit and the tools share one evaluation.
  The returned arrays are shared and typed `readonly`; never mutate them. Views get t from
  `model.getTimeInSeconds()` (`timeProperty` is in fs; one wall-clock second is one fs at normal speed).
- **Derivatives and extrema work for every potential.** `getWavefunctionAtPosition`,
  `getWavefunction{First,Second}Derivative` and `getWavefunctionMinMax` use the analytical solution when there
  is one, and otherwise central differences on the solved grid (extrema refined by a parabola through three
  samples). The double square well and the Two/Many Wells potentials take the grid path.
- **Selected-level clamping happens in `step()`**, not while computing bound states (that re-entered
  `selectedEnergyLevelIndexProperty`'s own notification). Views must treat an index ≥ the number of
  states as "nothing selected" for up to one frame.
- **"No bound states" is not an error.** Analytical solvers throw `NoBoundStatesError`; models log it
  at debug level and show no levels.
- **Numerical solvers see cell-averaged potentials** (`Schrodinger1DSolver.solveNumerical`), so square
  wells converge smoothly with grid size.
- **Energy tolerances are relative.** Energies are ~1e-19 J, so an absolute tolerance such as `1e-12`
  stops a bisection before it starts. The double well and the old solvers had this bug.
- **Numerov states that cannot be normalized are dropped** by the facade. A bare 1D −α/|x| centre has no
  finite ground state, which is why multi-Coulomb chains were removed in favour of smooth Pöschl–Teller wells.

### Hard-won gotchas

- **m → nm wavefunction conversion divides by √(10⁹)** — `psi / Math.sqrt(M_TO_NM)` preserves
  ∫|ψ|² dx = 1. Multiplying produces ~10¹⁸ values (`BaseModel.getWavefunctionInNmUnits`, `getTimeEvolvedSuperpositionInNmUnits`).
- **Chart constructors use `lazyLink` and defer the first `update()`** to a microtask (a `CoalescedUpdate`,
  or `queueMicrotask` in `EnergyChartNode`). Synchronous `link()` lets charts cross-trigger during
  construction and hang the sim. Parameter and display-toggle changes also go through `CoalescedUpdate`, so
  a reset or potential switch redraws once; only time evolution redraws synchronously, once per frame.
- **Chart readouts must follow the locale.** Use `PatternStringProperty` / `StringUtils.fillIn` (never
  `.value.replace("{{…}}")`), and rebuild imperatively set labels on `localeProperty` changes.
- **Classical probability 1/√(E − V) is singular at turning points** — regularize with a *relative*
  epsilon (1% of max kinetic energy), never an absolute one. The closed-form harmonic-oscillator
  classical density is unusable for the same reason.
- **Normalize numerically.** For Pöschl–Teller the analytic Gamma-function
  normalization was off by 2–5×; trapezoidal ∫|ψ|² dx is the reliable path.
- **Indexed reads use `defined()`.** `noUncheckedIndexedAccess` makes `array[i]` be `T | undefined`.
  `src/common/utils/defined.ts` throws when the value is missing. Non-null assertions are lint errors
  in `src/`; `tests/**` keeps the template override that allows them.
- **Bound-state invalidation is debounced on `stepTimer` (50 ms)** so fuzzBoard / rapid drags cannot
  re-solve every frame. In unit tests call `model.flushBoundStateInvalidation()` after changing
  parameters before `getBoundStates` / `getPotentialEnergy` — there is no sim step to fire the timer.

### Parameter controls

- **Geometric parameters are dragged on the potential.** Width, depth, barrier height, offset and
  separation each have a double-headed arrow handle on the energy chart's curve (`handles/`). A handle is
  declared by its *anchor*, its point (nm, eV) on the curve as a function of the parameter.
  `PotentialHandleNode.getValueForPoint` inverts that to follow the pointer, so a new potential only
  needs anchors. `tests/potential-handles.test.ts` checks that every anchor is on the solved curve and
  that the mapping inverts. Handles pause time while dragged. Keyboard access is an `AccessibleSlider`,
  and handles come first in the chart's focus order.
- **Non-geometric parameters use ◀ ▶ spinners** (`QuantumPotentialNumberControl`, a sun `NumberSpinner`): particle
  mass, number of wells, electric field.
- **The parameter gear is `?dev` only** (`src/common/utils/isDevMode.ts`); it opens controls for the current potential's handles.
- **Energy levels**: a transparent picker over the plot hovers and selects the level nearest the
  pointer. In-plot readouts show "Eₙ = … eV" for the selected and hovered levels.

## Accessibility

Ships the three required layers: PDOM names on interactive nodes (combo-box items and radio buttons
included), a screen summary (`ScreenSummaryContent` built in `BaseScreenView` with live
`currentDetailsContent`), and keyboard support — arrow/Home/End energy-level navigation on the energy
chart, `KeyboardDragListener`s on the chart tools, and `QuantumPotentialKeyboardHelpContent` wired through each
Screen's `createKeyboardHelpNode`. All accessible text lives under the `a11y` group of the locale
files (`StringManager.getA11yStrings()`): each screen's play-area summary in `a11y.<screenKey>`
(`get<Screen>A11yStrings()`), everything the four screens share in `a11y.common`; `QuantumPotentialDescriber` turns model state into sentences
(`*Pattern` strings + `StringUtils.fillIn`), and description `DerivedProperty`s depend on
`localeProperty` so they follow language changes. Voicing is not offered (no voicing responses yet;
deferred fleet-wide). Full convention:
[Baton/ACCESSIBILITY.md](https://github.com/OpenLyceum/Baton/blob/main/ACCESSIBILITY.md).

## Compliance carve-outs

- `biome.json`: one override turns `noConsole` off in `tests/accuracy/**` (the hand-run accuracy scripts print their reports); another makes `noNonNullAssertion` an error in `src/**` and `scripts/**`, stricter than the template.
- `test:accuracy`: the exhaustive solver-vs-exact accuracy suite (`tests/accuracy/README.md`); hand-run, not in CI.
- `test:coulomb`: focused hand-run accuracy diagnostic for the Coulomb potential.
- `test:double-well`: focused hand-run accuracy diagnostic for the double well.
- `test:multi-square-well`: focused hand-run accuracy diagnostic for the multiple square well.

## Design decisions

Deliberate departures from fleet conventions, kept here to explain them. No Baton check reads this section; exemptions a check needs stay under Compliance carve-outs.

- **Chart-range constants on models:** the ±4 nm chart range is `BaseModel.CHART_HALF_RANGE_NM`
  (used by the models and `BaseChartNode`); chart margins are in `BaseChartNode`; per-model ranges are
  `static readonly` on `BaseModel` and the screen models. SI physical values live in root
  `QuantumPotentialConstants.ts` (re-exported as `common/model/QuantumConstants.ts`).
- **Accuracy scripts (`tests/accuracy/`):** hand-run, exhaustive solver-vs-exact diagnostics, not run
  by CI; type-checked with the other tests by `tsconfig.test.json`. They print their reports, so
  a `biome.json` override turns `noConsole` off for them.
- **No non-null assertions in `src/` and `scripts/`:** a `biome.json` override makes
  `noNonNullAssertion` an error there (the template leaves it off).

## Testing

| Path | Purpose |
|---|---|
| `tests/memory-leak.test.ts` | Every screen model and the alerter are collected after `dispose()`; `SuperpositionDialog` is released on every exit (Cancel / OK cycles against a live model, string listener counts flat) |
| `tests/screen-models.test.ts` | Screen defaults, `reset()`, deferred selection clamp, Pöschl–Teller wells |
| `tests/initial-potential-parameters.test.ts` | Per-potential parameter presets on type switches and reset |
| `tests/solver-robustness.test.ts` | Random settings × potentials × methods give finite, normalized states |
| `tests/potential-handles.test.ts` | Every handle anchor lies on the solved curve and its drag mapping inverts |
| `tests/{energy-level-control,energy-level-precision}.test.ts` | Energy-level picker and readout precision |
| `tests/superposition-configuration.test.ts` | Superposition presets and coherent-displacement range |
| `tests/common/model/analytical-solutions.test.ts` | Closed-form energies/normalization vs textbook formulas |
| `tests/common/model/analytical-vs-numerical.test.ts` | Pöschl–Teller, Rosen–Morse, Eckart spectra vs fine-grid Numerov |
| `tests/common/model/numerov-solver.test.ts` | Numerov invariants, closed-form spectra, tilted wells, FGH cross-check |
| `tests/common/model/{coulomb-1d-analytical,coherent-state,localized-wave-packet}.test.ts` | Coulomb, coherent-state and wave-packet physics |
| `tests/common/model/{bound-state-cache,uncertainty,fft}.test.ts` | Model and solver regressions |
| `tests/common/model/wavefunction-derivatives.test.ts` | Grid fallbacks: curvature, central-difference ψ′, extrema, derivative arrays |
| `tests/common/model/time-evolved-superposition.test.ts` | ψ(x,t) cache hits/invalidation; norm kept over time (analytical and Numerov) |
| `tests/common/model/wavenumber-transform.test.ts` | φ(k) matches the closed-form infinite-well spectrum; Δx·Δk for the oscillator and every single well |
| `tests/common/view/{coalesced-update,phase-colormap}.test.ts` | View helpers |
| `tests/accuracy/` | Hand-run accuracy scripts (see Design decisions) |

## Commands

`npm run check` also typechecks the accuracy harness. `npm run test:accuracy` is the manual solver suite (`tests/accuracy/README.md`). The other scripts are the fleet set in `.github/AGENTS.md`.

## Development notes

Architecture and design decisions: `doc/implementation-notes.md`.
