/**
 * StringManager.ts — Quantum Potential
 *
 * Centralizes all localized string access for the simulation.
 *
 * Strings are loaded from JSON files per locale and wrapped in reactive
 * Property objects by SceneryStack. When the user switches language in the
 * Preferences dialog, all StringProperties update automatically.
 *
 * ── How to add a locale ───────────────────────────────────────────────────────
 * 1. Create src/i18n/strings_XX.json with the same keys as strings_en.json
 * 2. Import it below and add `XX: stringsXX` to the locale map
 * 3. Add "XX" to `availableLocales` in src/init.ts
 *
 * ── How to add a string ───────────────────────────────────────────────────────
 * 1. Add the key + English value to strings_en.json
 * 2. Add the same key + translated value to ALL other locale files
 *    (TypeScript will show an error here if any locale is missing a key)
 * 3. Expose the new StringProperty via a new getter method below
 *
 * ── JSON and getter layout (fleet standard, see Baton CONVENTIONS.md §4) ──────
 * Top-level keys, in order: "title", "screens", domain groups, "a11y", "preferences".
 * Accessibility text is nested per screen: "a11y.<screenKey>" matches "screens.<screenKey>";
 * text shared by several screens goes in "a11y.common".
 * Getters: getTitleStringProperty, getScreenNames, getA11yStrings (whole a11y tree),
 * get<Screen>A11yStrings (one screen), getPreferences, and get<Group>Strings for every
 * other top-level group. Fill {{placeholders}} with PatternStringProperty or
 * StringUtils.fillIn, never String.replace.
 */

import { LocalizedString } from "scenerystack/chipper";
import stringsEn from "./strings_en.json";
import stringsEs from "./strings_es.json";
import stringsFr from "./strings_fr.json";

// ── Compile-time key-parity check ─────────────────────────────────────────────
// English is the canonical shape; every other locale must match it exactly.
// TypeScript errors here if any locale file is missing (or adds) a key relative to
// English. Add one `satisfies` line per new locale so the check stays exhaustive.
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsFr satisfies typeof stringsEn);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEn satisfies typeof stringsFr);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEs satisfies typeof stringsEn);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEn satisfies typeof stringsEs);

// ── Build the reactive string property tree ───────────────────────────────────
const stringProperties = LocalizedString.getNestedStringProperties({
  en: stringsEn,
  fr: stringsFr,
  es: stringsEs,
});

/**
 * StringManager is a singleton that provides typed access to all localized
 * strings. Use `StringManager.getInstance()` everywhere — never construct it
 * directly.
 */
export class StringManager {
  private static instance: StringManager | null = null;

  private constructor() {
    // Private — obtain via getInstance()
  }

  public static getInstance(): StringManager {
    if (StringManager.instance === null) {
      StringManager.instance = new StringManager();
    }
    return StringManager.instance;
  }

  /**
   * The simulation title shown in the navigation bar and browser tab.
   */
  public getTitleStringProperty() {
    return stringProperties.titleStringProperty;
  }

  /**
   * Screen name StringProperties (intro, oneWell, twoWells, manyWells) used when constructing Screens.
   */
  public getScreenNames() {
    return stringProperties.screens;
  }

  /**
   * Potential-type names and the potential selector / configuration labels.
   */
  public getPotentialStrings() {
    return stringProperties.potentials;
  }

  /**
   * Names of the adjustable physical parameters (mass, well width and depth, barrier, field…).
   */
  public getParameterStrings() {
    return stringProperties.parameters;
  }

  /**
   * Visible control labels: display-mode and plotted-component toggles, tool checkboxes, time controls.
   */
  public getControlStrings() {
    return stringProperties.controls;
  }

  /**
   * Chart titles, axis labels and in-plot readouts; `*Label` strings take `{{placeholders}}`.
   */
  public getChartStrings() {
    return stringProperties.charts;
  }

  /**
   * Unit symbols and `{{value}} unit` readout patterns.
   */
  public getUnitStrings() {
    return stringProperties.units;
  }

  /**
   * Superposition selector, preset names and the Superposition Configuration dialog.
   */
  public getSuperpositionStrings() {
    return stringProperties.superposition;
  }

  /**
   * Keyboard-help dialog section for energy-level navigation.
   */
  public getKeyboardHelpStrings() {
    return stringProperties.keyboardHelp;
  }

  /**
   * The per-screen info dialog: description, key concepts and interactions, plus the shared headings.
   */
  public getInfoStrings() {
    return stringProperties.info;
  }

  /**
   * Accessibility strings (PDOM names, descriptions, help text and live alerts) for every screen.
   * `a11y.<screenKey>` holds each screen's own screen-summary text; `a11y.common` the text all
   * screens share. `*Pattern` strings take `{{placeholders}}` for StringUtils.fillIn.
   */
  public getA11yStrings() {
    return stringProperties.a11y;
  }

  /**
   * The Intro screen's `a11y.intro` group.
   */
  public getIntroA11yStrings() {
    return stringProperties.a11y.intro;
  }

  /**
   * The One Well screen's `a11y.oneWell` group.
   */
  public getOneWellA11yStrings() {
    return stringProperties.a11y.oneWell;
  }

  /**
   * The Two Wells screen's `a11y.twoWells` group.
   */
  public getTwoWellsA11yStrings() {
    return stringProperties.a11y.twoWells;
  }

  /**
   * The Many Wells screen's `a11y.manyWells` group.
   */
  public getManyWellsA11yStrings() {
    return stringProperties.a11y.manyWells;
  }

  /**
   * Simulation-specific preference labels shown in Preferences → Simulation.
   */
  public getPreferences() {
    return stringProperties.preferences;
  }
}
