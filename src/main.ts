/**
 * main.ts
 *
 * Entry point for the simulation. Initializes SceneryStack, creates the
 * screens, and starts the main event loop.
 *
 * !! CRITICAL IMPORT ORDER !!
 * brand.js MUST be the first import. Each module imports the next, so the import nesting is
 *
 *   main → brand → splash → assert → init
 *
 * and therefore the actual EXECUTION order (deepest import runs first) is the reverse:
 *
 *   init → assert → splash → brand → main
 *
 * SceneryStack requires this exact load order. Never reorder these imports.
 */

// brand.js MUST be first; importing it runs the whole chain (init→assert→splash→brand) before main.
import "./brand.js";

import { onReadyToLaunch, PreferencesModel, Sim } from "scenerystack/sim";
import { Tandem } from "scenerystack/tandem";
import { NumericalMethod } from "./common/model/NumericalMethod.js";
import { Schrodinger1DSolver } from "./common/model/Schrodinger1DSolver.js";
import Logger from "./common/utils/Logger.js";
import { pauseWhenTabHidden } from "./common/view/pauseWhenTabHidden.js";
import { StringManager } from "./i18n/StringManager.js";
import { IntroScreen } from "./intro/IntroScreen.js";
import { ManyWellsScreen } from "./many-wells/ManyWellsScreen.js";
import { OneWellScreen } from "./one-well/OneWellScreen.js";
import { QuantumPotentialPreferencesModel } from "./preferences/QuantumPotentialPreferencesModel.js";
import { QuantumPotentialPreferencesNode } from "./preferences/QuantumPotentialPreferencesNode.js";
import quantumPotentialQueryParameters from "./preferences/quantumPotentialQueryParameters.js";
import { TwoWellsScreen } from "./two-wells/TwoWellsScreen.js";

function launch(): void {
  const screenNames = StringManager.getInstance().getScreenNames();
  const quantumPotentialPreferences = new QuantumPotentialPreferencesModel(Tandem.ROOT.createTandem("preferences"));

  const screens = [
    new IntroScreen({
      // The screen name Property updates automatically when the locale changes
      name: screenNames.introStringProperty,
      tandem: Tandem.ROOT.createTandem("introScreen"),
    }),
    new OneWellScreen({
      // The screen name Property updates automatically when the locale changes
      name: screenNames.oneWellStringProperty,
      tandem: Tandem.ROOT.createTandem("oneWellScreen"),
    }),
    new TwoWellsScreen({
      // The screen name Property updates automatically when the locale changes
      name: screenNames.twoWellsStringProperty,
      tandem: Tandem.ROOT.createTandem("twoWellsScreen"),
    }),
    new ManyWellsScreen({
      // The screen name Property updates automatically when the locale changes
      name: screenNames.manyWellsStringProperty,
      tandem: Tandem.ROOT.createTandem("manyWellsScreen"),
    }),
  ];

  const sim = new Sim(StringManager.getInstance().getTitleStringProperty(), screens, {
    preferencesModel: new PreferencesModel({
      visualOptions: {
        // Adds a "Projector Mode" toggle in Preferences → Visual
        supportsProjectorMode: true,
        // Adds the Preferences → Visual toggle for mouse/touch hover highlights.
        // Keyboard focus highlights are always on. See Baton ACCESSIBILITY.md → Feature flags.
        supportsInteractiveHighlights: true,
      },
      simulationOptions: {
        customPreferences: [{ createContent: () => new QuantumPotentialPreferencesNode(quantumPotentialPreferences) }],
      },
      localizationOptions: {
        // Adds a language picker in Preferences → Language
        supportsDynamicLocale: true,
      },
      // No audio generators are registered, so the sound feature stays off and the
      // Audio preferences tab is not offered. Voicing is deferred fleet-wide.
    }),
    webgl: true,
  });
  pauseWhenTabHidden(
    sim.browserTabVisibleProperty,
    quantumPotentialPreferences.autoPauseWhenTabHiddenProperty,
    () => sim.selectedScreenProperty.value.model,
  );
  sim.start();
}

onReadyToLaunch(() => {
  // The FGH cross-check is split out of the main bundle; fetch it before any screen solves
  if (quantumPotentialQueryParameters.numericalMethod === NumericalMethod.FGH) {
    Schrodinger1DSolver.loadFGH().then(launch, (error: unknown) => {
      // Launch anyway: the solver falls back to Numerov
      Logger.warn("Could not load the FGH solver", error);
      launch();
    });
  } else {
    launch();
  }
});
