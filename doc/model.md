# Quantum Potential — Model

Educator-facing guide to the 1D Schrödinger bound-state equations, potential families, solvers and
time-dependent superpositions. Architecture and implementation details are in
[implementation-notes.md](./implementation-notes.md).

## Overview

Quantum Potential solves the one-dimensional time-independent Schrödinger equation

\[
-\frac{\hbar^2}{2m}\frac{d^2\psi_n(x)}{dx^2} + V(x)\,\psi_n(x) = E_n\,\psi_n(x)
\]

live as the learner reshapes potential wells, adjusts particle mass or forms superpositions across
four screens:

1. **Intro** — single-well stationary eigenstates `ψ_n(x)`, probability densities `|ψ_n(x)|²`,
   wavenumber-space distributions `|φ(k)|²` and discrete energy eigenvalues `E_n` across ten closed-form
   potentials, with classical probability comparisons, expectation/uncertainty overlays (`⟨x⟩ ± σ_x`,
   `⟨k⟩ ± σ_k`) and calculus tools (area, `ψ′`, `ψ″`, zeros).
2. **One Well** — the same potentials with time-dependent superpositions
   `Ψ(x, t) = ∑ c_n e^{iφ_n} ψ_n(x) e^{−i E_n t / ħ}`, the phase of `Ψ` as color, the `⟨x⟩ ± σ_x` overlay and
   the classical probability comparison.
3. **Two Wells** — symmetric/antisymmetric tunnel splitting and two-state Rabi-like oscillation in
   double square wells and smooth double Pöschl–Teller wells.
4. **Many Wells** — `N = 1–10` coupled square or Pöschl–Teller wells forming energy bands, with an
   optional uniform electric field `ℰ` (`V_field = eℰx`) demonstrating band tilting and
   Wannier–Stark localization.

## Units and constants

Solvers compute internally in SI (`m`, `J`, `kg`, `QuantumPotentialConstants.ts`:
`ħ = 1.054 571 817 × 10⁻³⁴ J·s`, `m_e = 9.109 383 56 × 10⁻³¹ kg`,
`e = 1.602 176 634 × 10⁻¹⁹ C`) and convert to display units (`nm`, `eV`, `nm⁻¹/²`) at model query
boundaries (`ψ_nm(x) = ψ_SI(x) / √(10⁹)` so `∫ |ψ_nm|² dx_nm = 1`). All charts span `x ∈ [−4, 4] nm`
(`BaseModel.CHART_HALF_RANGE_NM`); `timeProperty` advances in femtoseconds (`1 fs/s` at `1×` speed).

## Potential families and solvers

### Closed-form potentials (Intro, One Well and Double Square Well)

Eleven potential types use exact or transcendental closed-form `AnalyticalSolution` classes under
`src/common/model/analytical-solutions/`:

| Potential | `V(x)` shape | Spectrum / eigenfunctions |
|---|---|---|
| Infinite Square Well | `0` on `\|x\| < L/2`, `∞` outside | `E_n = (n+1)² π² ħ² / (2m L²)`; sine/cosine modes (`n = 0, 1, …`) |
| Finite Square Well | `−V₀` on `\|x\| < L/2`, `0` outside | Even/odd transcendental matching with evanescent `e^{−κ\|x\|}` tails |
| Harmonic Oscillator | `½ k x²` | `E_n = ħω(n + ½)`, `ω = √(k/m)`; Hermite–Gaussian eigenstates |
| Morse | `D_e (1 − e^{−a(x − x_e)})² − D_e` | Anharmonic `E_n` with decreasing level spacing up to dissociation; generalized Laguerre states |
| Pöschl–Teller | `−V₀ sech²(x / a)` | Exact `sech^{s−n}` / Gegenbauer bound states, `s(s + 1) = 2m a² V₀ / ħ²` |
| Rosen–Morse | `−V₀ sech²(x / a) + B tanh(x / a)` | Asymmetric smooth step+well; Jacobi-polynomial bound states |
| Eckart | Smooth asymmetric barrier/well | Hypergeometric bound states where well depth supports binding |
| Asymmetric Triangle | Infinite wall at `x = 0`, linear `F x` for `x > 0` | Airy-function zeros `Ai(−ζ_n) = 0`, `E_n ∝ (F² ħ² / m)^{1/3}` |
| Triangular | Vertical step at `x = 0`: `V₀ + O` for `x < 0` and `x > L`, ramp `O + V₀ x / L` on `0 ≤ x ≤ L` (`O` = offset) | No mirror symmetry, so no even or odd states: `A Ai(z) + B Bi(z)` on the ramp joined to exponential tails on both sides |
| 1D Coulomb | `−α / \|x\|` | Odd-parity hydrogenic radial modes vanishing at `x = 0`, `E_N = −m α² / (2 ħ² N²)` (`N = 1, 2, …`, doubly degenerate per `\|x\|` lobe pair in 1D; odd-parity branch selected so `ψ(0) = 0` is normalizable) |
| Double Square Well | Two finite wells of width `L`, depth `V₀`, gap `s` | Exact piecewise trigonometric/hyperbolic matching across all five regions, resolving tiny tunnel splittings `ΔE = E₁ − E₀` |

Each eigenstate is normalized over the whole line. The solution grid covers the ±4 nm chart and is widened (to at
most ±40 nm for an electron, less for heavier particles) until the listed states fit on it, so probabilities, means
and spreads include the part beyond the chart. A state too weakly bound to fit is left out, and the energy chart
then says that only the lowest states are shown. The 1D Coulomb grid is finer near the origin (`x ∝ u|u|`), where
the wavelength shrinks as `√|x|`.

`ψ″` in the curvature tool is `2m(V − E)ψ/ħ²`, not a numerical difference.

### Numerical shooting solver (Double Pöschl–Teller and Many Wells)

Potentials without elementary closed forms — **Double Pöschl–Teller** on Two Wells, **Multi-Square
Well** and **Multi-Pöschl–Teller** (`N = 1–10` wells, with or without electric field `eℰx`) on Many
Wells — are solved by a **Numerov shooting** method (`src/common/model/numerov/`):

1. Cell-averages `V(x)` on an odd grid (`?numberOfPoints=1001` by default, refined to `Δx ≤ 8 pm`,
   over `±max(4 nm, halfStructureWidth + 1.5 nm)`).
2. Counts Sturm nodes to bracket every bound eigenvalue below the continuum threshold, exploiting
   parity symmetry when `ℰ = 0` and log-derivative matching at an interior turning point when tilted.
3. Refines eigenfunctions by inverse iteration, keeping nearly degenerate ones orthogonal, and normalizes
   them by the trapezoidal rule.

The lowest 250 states are kept, which covers every bound state of an electron; the energy chart says so when
there are more.

A Fourier Grid Hamiltonian solver (`FGHSolver.ts`, `?numericalMethod=fgh`) is available as an
independent spectral cross-check.

## Superpositions, momentum space and classical comparison

- **Superpositions and presets.** Stationary states (`c_k = 1`) have time-independent `|Ψ(x, t)|²`
  and rotating complex phase `e^{−i E_k t / ħ}`. Two-state superpositions beat at angular frequency
  `ω = (E_m − E_n)/ħ` (tunnel oscillation between left and right wells on Two Wells). On One Well,
  spatial wave-packet presets (localized, moving, two-lobed) project a target spatial profile onto
  the solved bound basis (`LocalizedWavePacket.ts`), while the **Coherent** preset uses exact
  Poissonian oscillator weights for the harmonic oscillator (and a Gaussian-weighted eigenstate
  packet for other wells).
- **Changing the well.** A superposition keeps its meaning when the potential or the mass changes: presets are
  recomputed on the new states, a chosen state that is no longer bound is replaced by the highest one that is,
  and custom amplitudes are renormalized, so `∫ |Ψ|² dx` stays 1. Selecting an energy level returns to a single
  state.
- **Wavenumber distribution.** `WavenumberTransform.ts` evaluates the Fourier transform
  `φ(k) = (2π)^{−1/2} ∫ Ψ(x, t) e^{−ikx} dx` to display `|φ(k)|²` and verify `σ_x σ_k ≥ ½`.
- **Classical probability overlay.** Inside classically allowed intervals (`E > V(x)`), the
  classical residence-time density `P_cl(x) ∝ 1 / √(E − V(x))` (`ClassicalProbability.ts`) is
  regularized at turning points (`E − V` floored at `1 %` of peak kinetic energy) and normalized to
  unit area for direct correspondence-principle comparison at large `n`.

## Simplifications and assumptions

- **Single non-relativistic spinless particle in 1D.** Spin, magnetic interactions, spontaneous
  radiative transitions between levels and multi-electron Pauli/Coulomb interactions (on Many Wells)
  are omitted.
- **Bound-state subspace projection.** Time evolution expands only over discrete bound eigenstates;
  continuum scattering/ionization above the barrier top is not included (see sibling simulation
  `QuantumScattering` for 1D continuum tunneling and wave packets).
- **Regularized 1D Coulomb origin and classical turning points.** The bare `−α/|x|` singularity at
  `x = 0` admits normalizable finite-energy states via the Dirichlet `ψ(0) = 0` hydrogenic `s`-wave
  reduction, and classical `1/v` divergences at `V(x) = E` are regularized by `0.01 K_max`.

## References

- D. J. Griffiths & D. F. Schroeter, *Introduction to Quantum Mechanics*, 3rd ed. (Cambridge
  University Press, 2018) — 1D bound states, harmonic oscillator, finite/double wells and WKB /
  classical correspondence.
- S. Flügge, *Practical Quantum Mechanics* (Springer, 1971) — exact solutions for Morse,
  Pöschl–Teller, Rosen–Morse, Eckart and linear/Airy potentials.
- B. R. Johnson, "New numerical methods applied to solving the one-dimensional eigenvalue problem,"
  *Journal of Chemical Physics* **67**, 4086–4093 (1977) — renormalized Numerov node-counting
  method.
- PhET Interactive Simulations, *Quantum Bound States* (Java original) — pedagogical inspiration for
  the four-screen progression.
