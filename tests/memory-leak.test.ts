/**
 * Fleet-standard memory-leak regression suite (SceneryStackTemplate / QubitSketch pattern).
 *
 * Creates each screen model inside a function boundary, disposes it, forces garbage
 * collection via global.gc (--expose-gc in vitest.config.ts), then asserts via WeakRef that
 * the model was collected. Models link to the global QuantumPotentialPreferences properties, so a model
 * whose dispose() forgets to unlink stays reachable and fails here.
 *
 * SuperpositionDialog is rebuilt every time the user configures a superposition, so its
 * Cancel / OK exits are cycled below against a live model and the global string Properties.
 */

import { Property } from "scenerystack/axon";
import { Node } from "scenerystack/scenery";
import { Dialog } from "scenerystack/sim";
import { RectangularPushButton } from "scenerystack/sun";
import { describe, expect, it } from "vitest";
import { SuperpositionType } from "../src/common/model/SuperpositionType.js";
import { QuantumPotentialAlerter } from "../src/common/view/accessibility/QuantumPotentialAlerter.js";
import { QuantumPotentialScreenSummaryContent } from "../src/common/view/accessibility/QuantumPotentialScreenSummaryContent.js";
import { SuperpositionDialog } from "../src/common/view/SuperpositionDialog.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { IntroModel } from "../src/intro/model/IntroModel.js";
import { ManyWellsModel } from "../src/many-wells/model/ManyWellsModel.js";
import { OneWellModel } from "../src/one-well/model/OneWellModel.js";
import { TwoWellsModel } from "../src/two-wells/model/TwoWellsModel.js";
import { describeDisposalLeaks, expectNoListenerGrowth, forceGC } from "./helpers/memoryLeak.js";

const controlStrings = StringManager.getInstance().getControlStrings();
const superpositionStrings = StringManager.getInstance().getSuperpositionStrings();

type MutableGlobal = Record<string, Record<string, Record<string, unknown>>>;

/** Popups handed to the stub sim's showPopup, so a test can reach the shown dialog. */
const shownPopups: Node[] = [];

/** Minimal phet.joist.sim stub so Dialog can construct under happy-dom (MazeGame pattern). */
function installSimStub(): Record<string, unknown> {
  const globals = globalThis as unknown as MutableGlobal;
  globals["phet"] = globals["phet"] ?? {};
  globals["phet"]["joist"] = globals["phet"]["joist"] ?? {};
  const sim = {
    boundsProperty: new Property(null),
    screenBoundsProperty: new Property(null),
    scaleProperty: new Property(null),
    selectedScreenProperty: new Property(null),
    isConstructionCompleteProperty: new Property(true),
    topLayer: new Node(),
    showPopup: (popup: Node): void => {
      shownPopups.push(popup);
    },
    hidePopup: (popup: Node): void => {
      shownPopups.splice(shownPopups.indexOf(popup), 1);
    },
  };
  globals["phet"]["joist"]["sim"] = sim;
  return sim;
}

const sim = installSimStub();

// Outlives every dialog, like the screen model outlives the dialogs it opens.
const superpositionModel = new OneWellModel();

describeDisposalLeaks([
  { name: "IntroModel", create: () => new IntroModel(), idempotentDispose: true },
  { name: "OneWellModel", create: () => new OneWellModel(), idempotentDispose: true },
  { name: "TwoWellsModel", create: () => new TwoWellsModel(), idempotentDispose: true },
  { name: "ManyWellsModel", create: () => new ManyWellsModel(), idempotentDispose: true },
  {
    name: "QuantumPotentialAlerter",
    create: () => new QuantumPotentialAlerter(superpositionModel, new Node()),
    keepAlive: () => [superpositionModel],
    idempotentDispose: true,
  },
  {
    name: "SuperpositionDialog",
    create: () => new SuperpositionDialog(superpositionModel, SuperpositionType.PSI_I_PSI_J),
    keepAlive: () => [superpositionModel, superpositionStrings.superpositionDialogTitleStringProperty],
  },
  {
    name: "QuantumPotentialScreenSummaryContent",
    create: () =>
      new QuantumPotentialScreenSummaryContent(superpositionModel, {
        screenDescriptionStringProperty:
          StringManager.getInstance().getOneWellA11yStrings().screenSummary.playAreaStringProperty,
      }),
    keepAlive: () => [
      superpositionModel,
      StringManager.getInstance().getOneWellA11yStrings().screenSummary.playAreaStringProperty,
    ],
  },
]);

/** The push button in `root` whose label reads `label`. */
function findButton(root: Node, label: string): RectangularPushButton {
  const stack: Node[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node instanceof RectangularPushButton) {
      const texts: Node[] = [node];
      while (texts.length > 0) {
        const candidate = texts.pop()!;
        if ("string" in candidate && candidate.string === label) {
          return node;
        }
        texts.push(...candidate.children);
      }
    }
    stack.push(...node.children);
  }
  throw new Error(`no "${label}" button in the shown dialog`);
}

function press(button: RectangularPushButton): void {
  (button as unknown as { pushButtonModel: { fire(): void } }).pushButtonModel.fire();
}

/** Open a dialog as ControlPanelNode does, exit through `label`, and return a WeakRef to it. */
function openAndExit(label: () => string): WeakRef<object> {
  const dialog = new SuperpositionDialog(superpositionModel, superpositionModel.superpositionTypeProperty.value);
  dialog.show();
  const popup = shownPopups.at(-1)!;
  press(findButton(popup, label()));
  expect(shownPopups, "the exit hides the dialog").not.toContain(popup);
  return new WeakRef(dialog);
}

/** Let any deferred teardown (scheduled when the dialog hides) run. */
async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

const exits = [
  { name: "Cancel", label: () => superpositionStrings.cancelButtonStringProperty.value },
  { name: "OK", label: () => superpositionStrings.okButtonStringProperty.value },
];

describe("SuperpositionDialog open/exit cycles", () => {
  it("restores the original model values and disposes the dialog on the Escape hide path", async () => {
    const model = new OneWellModel();
    const originalType = model.superpositionTypeProperty.value;
    const originalConfig = model.superpositionConfigProperty.value;
    const originalDisplacement = model.coherentDisplacementProperty.value;
    const dialog = new SuperpositionDialog(model, originalType);
    dialog.show();
    const popup = shownPopups.at(-1)!;
    const dialogNode = popup.children[0];
    if (!(dialogNode instanceof Dialog)) {
      throw new Error("Expected a shown Dialog");
    }

    try {
      press(findButton(popup, superpositionStrings.coherentStateStringProperty.value));
      model.coherentDisplacementProperty.value = originalDisplacement + 1;
      expect(model.superpositionTypeProperty.value).toBe(SuperpositionType.COHERENT);
      expect(model.superpositionConfigProperty.value).not.toEqual(originalConfig);

      // SceneryStack's Escape listener calls Dialog.hide() directly.
      dialogNode.hide();

      expect(model.superpositionTypeProperty.value).toBe(originalType);
      expect(model.superpositionConfigProperty.value).toEqual(originalConfig);
      expect(model.coherentDisplacementProperty.value).toBe(originalDisplacement);
      expect(shownPopups).not.toContain(popup);
      await settle();
      expect(dialogNode.isDisposed).toBe(true);
    } finally {
      dialog.dispose();
      model.dispose();
    }
  });

  it("applies the state it opens on, or goes back to a single one", async () => {
    const model = new TwoWellsModel();
    model.selectEnergyLevel(2);
    const openAndPress = async (...labels: string[]): Promise<void> => {
      new SuperpositionDialog(model, model.superpositionTypeProperty.value).show();
      const popup = shownPopups.at(-1)!;
      for (const label of labels) {
        press(findButton(popup, label));
      }
      await settle();
    };
    const ok = superpositionStrings.okButtonStringProperty.value;
    const getAmplitudes = () => model.getSuperpositionConfigForBoundStates(model.getBoundStates()!).amplitudes;

    await openAndPress(ok);
    expect(model.superpositionTypeProperty.value).toBe(SuperpositionType.SINGLE);
    expect(getAmplitudes().indexOf(1)).toBe(2);

    await openAndPress(superpositionStrings.psiIPsiJStringProperty.value, ok);
    expect(model.superpositionTypeProperty.value).toBe(SuperpositionType.PSI_I_PSI_J);
    const squares = getAmplitudes().map((amplitude) => amplitude ** 2);
    expect(squares[0]).toBeCloseTo(0.5, 12);
    expect(squares[1]).toBeCloseTo(0.5, 12);

    await openAndPress(superpositionStrings.psiKStringProperty.value, ok);
    expect(model.superpositionTypeProperty.value).toBe(SuperpositionType.SINGLE);
    expect(getAmplitudes().indexOf(1)).toBe(2);
    model.dispose();
  });

  const watched = () => [
    superpositionStrings.superpositionDialogTitleStringProperty,
    superpositionStrings.okButtonStringProperty,
    superpositionStrings.cancelButtonStringProperty,
    superpositionStrings.stateStringProperty,
    superpositionStrings.amplitudeStringProperty,
    controlStrings.phaseStringProperty,
    StringManager.getInstance().getA11yStrings().common.controls.coefficientNamePatternStringProperty,
    superpositionStrings.customStringProperty,
    superpositionStrings.waveFunctionPreviewStringProperty,
    sim["boundsProperty"] as object,
    sim["selectedScreenProperty"] as object,
    superpositionModel.superpositionTypeProperty,
    superpositionModel.superpositionConfigProperty,
  ];

  for (const exit of exits) {
    it(`${exit.name} releases the dialog's string and sim listeners`, async () => {
      await expectNoListenerGrowth(watched(), async () => {
        openAndExit(exit.label);
        await settle();
      });
    });

    it(`dialogs closed with ${exit.name} are garbage-collected`, async () => {
      const refs: WeakRef<object>[] = [];
      for (let i = 0; i < 5; i++) {
        refs.push(openAndExit(exit.label));
      }
      await settle();
      await forceGC(refs);
      expect(refs.filter((ref) => ref.deref() !== undefined).length, `${exit.name} dialogs retained`).toBe(0);
      expect(superpositionModel.superpositionConfigProperty.value).toBeDefined();
    });
  }
});
