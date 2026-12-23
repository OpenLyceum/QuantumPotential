# Quantum Potential — Implementation Notes

For developers who want to understand, maintain or extend the sim. The physics for educators is in
[model.md](model.md), and the
conventions and gotchas that AI assistants and humans both need are in [`AGENTS.md`](../AGENTS.md).
Fleet-wide SceneryStack conventions (bootstrap import chain, layout, lint, CI) live in
`OpenLyceum/.github/AGENTS.md` and are not repeated here.

## Architecture

```
src/
├── main.ts, brand.ts, splash.ts, assert.ts, init.ts   # Fleet bootstrap chain (import order matters)
├── QuantumPotentialColors.ts, QuantumPotentialConstants.ts, QuantumPotentialNamespace.ts
├── i18n/                     # StringManager + strings_{en,fr,es}.json (a11y strings under "a11y")
├── preferences/              # QuantumPotentialPreferencesModel, QuantumPotentialPreferencesNode, quantumPotentialQueryParameters
├── common/
│   ├── model/
│   │   ├── BaseModel.ts                  # Shared Properties, lazy bound states, time evolution, queries
│   │   ├── SingleWellModel.ts            # Intro + One Well: closed-form potentials, turning points
│   │   ├── QuantumConstants.ts           # Re-export of root QuantumPotentialConstants.ts
│   │   ├── ClassicalProbability.ts       # Regularized classical 1/v density
│   │   ├── Schrodinger1DSolver.ts        # Facade: analytical if possible, else Numerov (or FGH)
│   │   ├── PotentialFactory.ts           # WellParameters → AnalyticalSolution
│   │   ├── PotentialFunction.ts          # PotentialType, WellParameters, result types
│   │   ├── SingleWellParameters.ts       # Intro/One Well controls → typed SI parameters
│   │   ├── PotentialParameterPresets.ts  # Per-potential starting values, typed ReadonlyMap snapshots
│   │   ├── LocalizedWavePacket.ts        # Spatial presets projected onto eigenstates
│   │   ├── analytical-solutions/         # One AnalyticalSolution subclass per closed-form potential
│   │   ├── numerov/                      # Numerov shooting solver (ported from Quantum Bound States)
│   │   └── FGHSolver.ts                  # Developer cross-check (?numericalMethod=fgh), loaded on demand
│   ├── view/
│   │   ├── BaseScreenView.ts             # createStandardLayout, PDOM order, info dialog
│   │   ├── BaseChartNode.ts              # Margins, x range, model↔view transforms
│   │   ├── {Energy,WaveFunction,Wavenumber}ChartNode.ts
│   │   ├── StatisticsIndicator.ts        # ⟨q⟩ ± σ overlay (probability density, wavenumber)
│   │   ├── ControlPanelNode.ts           # Energy panel + graph panel (One/Two/Many Wells)
│   │   ├── SuperpositionDialog.ts        # Superposition editor (Escape cancels; self-disposes on exit)
│   │   ├── ConfigurePotentialDialog.ts   # ?dev parameter dialog (deferred teardown)
│   │   ├── chart-tools/                  # Area, derivative, curvature, zeros, classical overlay, phase
│   │   ├── handles/                      # Drag handles on the potential curve
│   │   ├── accessibility/                # QuantumPotentialScreenSummaryContent, QuantumPotentialDescriber, QuantumPotentialAlerter
│   │   └── BaseViewState.ts              # Display toggles (what is drawn), separate from the model
│   └── utils/Logger.ts                   # The only module allowed to use console
└── {intro,one-well,two-wells,many-wells}/  # <Screen>.ts, model/<Screen>Model.ts, view/…
```

## Key design decisions

### Screen models and template methods

Every screen model extends `BaseModel`, which owns the Properties all screens share (potential type,
width, depth, offset, mass, selected level, superposition, time). Subclasses add their own Properties and
implement two template methods:

- `calculateBoundStates()` — build typed `WellParameters` in SI units, pick a grid and a state count, and
  call `solver.solveAnalyticalIfPossible`. Store the result in `boundStateResult`, or `null` when no state
  is bound (`NoBoundStatesError` is logged at debug level, not treated as an error).
- `calculatePotentialEnergy(xGrid)` — V(x) for potentials without a closed-form solution class. Callers use
  `getPotentialEnergy`, which prefers the analytical solution's own `createPotential()`.

Intro and One Well extend `SingleWellModel`, which implements both template methods for the closed-form
potentials and adds the barrier height, potential offset, turning points and classically forbidden
probability, all taken from the solver's `AnalyticalSolution`. One Well adds only the superposition presets.
Two Wells and Many Wells extend `BaseModel` directly.

Per-screen defaults go through the `BaseModel` constructor (`BaseModelOptions`) so that `reset()` restores
the screen's own values. The ±4 nm chart range is `BaseModel.CHART_HALF_RANGE_NM`.

### Lazy bound states

`boundStateResult` is `undefined` when stale, `null` when a solve found nothing, and a `BoundStateResult`
otherwise. Each subclass calls `setupCacheInvalidation()` at the end of its constructor. It lazily links
every parameter Property to `invalidateBoundStates()`, which clears the cache and increments the internal
`_potentialRevisionProperty` (exposed read-only as `potentialRevisionProperty: TReadOnlyProperty<number>`)
after a 50 ms `stepTimer` debounce (so fuzz / rapid slider motion cannot
re-solve every animation frame). Unit tests have no sim loop, so they must call
`flushBoundStateInvalidation()` after changing parameters before querying. Every public query
(`getBoundStates`, `getEnergyLevels`, `getWavefunctionInNmUnits`, …) solves on demand once the cache is
cleared, so a settled burst of parameter changes costs one solve.

`PotentialParameterPresets` snapshots per-potential slider values into typed `ReadonlyMap<Key, number>`
entries across potential switches without unchecked key casts, and analytical root-finders (such as
`finite-square-well.ts`) keep unexpected solver errors visible instead of swallowing them in broad
`try`/`catch` blocks.

Charts and handles listen to `potentialRevisionProperty` through `CoalescedUpdate`, which runs one refresh
in a microtask after all the synchronous notifications of a change.

### Solver

`Schrodinger1DSolver` is a facade. `solveAnalyticalIfPossible` asks `PotentialFactory` for an
`AnalyticalSolution` and solves it; if the type has none (double Pöschl–Teller, multi-square,
multi-Pöschl–Teller), it builds V(x) and calls `solveNumerical`. The double square well
has its own closed-form function. The solver keeps the last `AnalyticalSolution` so models can ask it for
turning points, derivatives, V(x) and the momentum-space transform (`getAnalyticalSolution()`).

`solveNumerical` is a strategy switch between Numerov (default) and FGH, chosen once from
`?numericalMethod`. FGH is imported dynamically: `main.ts` awaits `Schrodinger1DSolver.loadFGH()` before
launching when `?numericalMethod=fgh` is set (tests call it in `beforeAll`), and an FGH solver used before
the load resolves falls back to Numerov.

`AnalyticalSolution.solve` widens the grid it is given, up to `GridConfig.maxHalfWidth`, until the states fit, and
drops those that still do not. `BoundStateResult.isTruncated` marks a list that is missing bound states, for this or
because the requested number was reached; `EnergyChartNode` shows a notice.

Derivatives and extrema (`getWavefunctionAtPosition`, `getWavefunction{First,Second}Derivative`,
`getWavefunctionMinMax`) come from the `AnalyticalSolution` when there is one. Otherwise they use central
differences on the solved grid, interpolated to x, with each extremum refined to the vertex of the parabola
through its three samples.

### Units

Models and solvers work in SI (m, J, kg); physical SI constants live in root `QuantumPotentialConstants.ts`
(re-exported at `src/common/model/QuantumConstants.ts` for existing model/view imports). Conversion to nm,
eV and nm^(−1/2) happens in the `…InNmUnits`
queries that views call. `timeProperty` is in femtoseconds; `step(dt)` advances it by `dt × speed`, so one
wall-clock second is one femtosecond at normal speed. Views read the time in seconds from
`getTimeInSeconds()` rather than converting it themselves.

### Time evolution and superpositions

Eigenstates are stored once; nothing is re-solved as time passes. `getTimeEvolvedSuperposition(t)` sums
cₙ e^(iφₙ) ψₙ(x) e^(−iEₙt/ħ) on demand and caches the result (and its nm-unit version) for the current
bound states, configuration and t, so every chart and tool that draws a frame shares one evaluation. The
cached arrays are shared and `readonly`. `superpositionConfigProperty` holds the amplitudes and phases.
It records what was chosen; `getSuperpositionConfigForBoundStates` carries that over to the current eigenstates
(cached per bound-state result), and every view reads that. The spatial presets (localized, moving, two-lobed) are
defined in position space and projected by `LocalizedWavePacket`. The coherent state uses closed-form coefficients
for the harmonic oscillator. A user's change of the selected level returns to `SuperpositionType.SINGLE`; the
model's own clamping of the selection does not.

## View

- **Layout.** `BaseScreenView.createStandardLayout` (One, Two and Many Wells) stacks the energy chart over
  the wave-function chart on a shared x axis, with the energy and graph panels on the right and the time
  controls below. Intro builds its own simpler layout.
- **Charts** extend `BaseChartNode` and draw only what the model returns; they never recompute physics or
  re-derive the potential. Chart axes and labels are initialized in constructors. Parameter and display-toggle
  changes are batched through `CoalescedUpdate` (one
  redraw per change burst, and the first draw after construction); time evolution redraws synchronously.
  In `EnergyChartNode`, rebuilt axes and energy-level nodes are disposed, hit-area teardown is deferred a
  microtask so the triggering pointer/keyboard input completes cleanly under fuzz, and nested energy-level
  updates are skipped. Readouts use `PatternStringProperty`, and imperatively set labels are rebuilt on
  `localeProperty` changes, so everything follows a language switch.
- **View state.** Display toggles (which parts of ψ are drawn, display mode, tools) live in the screen's
  `…ViewState`, not in the model.
- **Handles.** Each geometric parameter is a handle declared by its anchor, its (nm, eV) point on the
  curve as a function of the parameter; `PotentialHandleNode.getValueForPoint` inverts the anchor to follow
  the pointer. A new potential only needs anchors (`PotentialHandlesLayer`).
- **Dialogs.** `SuperpositionDialog` is created on demand and self-disposes (deferred a microtask, disposing
  its buttons and controls while stopping at pooled `RichText` leaves) on every exit; Escape, Cancel and the
  close button all restore the original superposition values through the dialog's hide callback.
  `ConfigurePotentialDialog` (`?dev` only) similarly defers teardown a microtask. Every screen also has a
  half-size `InfoButton` beside the reset button (`BaseScreenView`) that opens a dialog, built on first use,
  from the screen's description, key-concepts and interactions strings.
- **Accessibility.** `QuantumPotentialScreenSummaryContent` (a `ScreenSummaryContent` subclass instantiated
  in `BaseScreenView`) owns the live screen summary; `QuantumPotentialDescriber` turns model state into
  localized sentences; `QuantumPotentialAlerter` sends live announcements. Interactive controls set
  `accessibleName` (and `accessibleHelpText` where helpful).

## Adding a closed-form potential

1. Add a key to `PotentialType` and a variant to `SingleWellParameters` in `PotentialFunction.ts`.
2. Implement an `AnalyticalSolution` subclass in `analytical-solutions/`: `createEigenstates` (energies and ψ(x)
   as functions, normalized over the whole line with a fixed sign), V(x) and turning points. Sampling, derivatives
   and extrema come from the base class. The wavenumber chart transforms the solved ψ(x) itself
   (`WavenumberTransform.ts`), so there is no per-potential Fourier transform. The classical probability comes free from
   V(x); override it only for a closed form.
3. Add a case to `PotentialFactory` and to `createSingleWellParameters` (and to the state-count switch in
   `SingleWellModel` if it needs a special count).
4. Add a preset to `SINGLE_WELL_PARAMETER_PRESETS`, handle anchors to `PotentialHandlesLayer`, a combo-box
   item to the control panel(s), and name/description strings in all three locale files.
5. Add tests: textbook energies in `analytical-solutions.test.ts`, the potential in
   `solver-robustness.test.ts`, and a Numerov comparison in `analytical-vs-numerical.test.ts` if it is
   not exactly solvable in elementary functions.

Shared controls depend on the model capabilities in `src/common/model/ScreenModels.ts`
and the display contract in `src/common/view/BaseViewState.ts`. Concrete screen models
implement those capabilities; shared code must not import concrete screen classes.

## Testing

- `npm test` (Vitest) covers:
  - Closed-form and numerical solvers: `tests/common/model/analytical-solutions.test.ts`,
    `analytical-vs-numerical.test.ts`, `numerov-solver.test.ts`, `coulomb-1d-analytical.test.ts`,
    `solver-robustness.test.ts`, `wavefunction-derivatives.test.ts`, `wavenumber-transform.test.ts`,
    `fft.test.ts`, `uncertainty.test.ts` and `bound-state-cache.test.ts`.
  - Closed-form states at single points and beyond the chart, Airy functions and ten-well arrays:
    `closed-form-states.test.ts`, `airy.test.ts` and `large-well-arrays.test.ts` (in `tests/common/model/`).
  - Descriptions, chart keys, tool reset and auto-pause: `tests/chart-interaction.test.ts`.
  - Superpositions and wave packets: `tests/superposition-configuration.test.ts`,
    `tests/common/model/time-evolved-superposition.test.ts`, `superposition-updates.test.ts`, `coherent-state.test.ts` and
    `localized-wave-packet.test.ts`.
  - Screen models, handles and UI helpers: `tests/screen-models.test.ts`, `screen-timing.test.ts`,
    `initial-potential-parameters.test.ts`, `potential-handles.test.ts`,
    `energy-level-control.test.ts`, `energy-level-precision.test.ts`, `coalesced-update.test.ts` and
    `phase-colormap.test.ts`.
  - Memory-leak regression (`tests/memory-leak.test.ts`): all four screen models,
    `QuantumPotentialAlerter`, `SuperpositionDialog` Cancel/OK/Escape cycles and
    `QuantumPotentialScreenSummaryContent`.
- `npm run test:accuracy` (`tests/accuracy/README.md`) plus `test:coulomb`, `test:double-well` and
  `test:multi-square-well` are slower hand-run solver diagnostics (not run in CI).
