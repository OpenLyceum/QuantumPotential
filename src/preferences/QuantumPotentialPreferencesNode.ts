/**
 * QuantumPotentialPreferencesNode — content of Preferences → Simulation: auto-pause when the tab is hidden.
 */

import { HStrut, Text, VBox } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { Checkbox } from "scenerystack/sun";
import { StringManager } from "../i18n/StringManager.js";
import type { QuantumPotentialPreferencesModel } from "./QuantumPotentialPreferencesModel.js";

const DESCRIPTION_FONT = new PhetFont(12);
const TEXT_MAX_WIDTH = 600;

export class QuantumPotentialPreferencesNode extends VBox {
  public constructor(preferencesModel: QuantumPotentialPreferencesModel) {
    const preferencesLabels = StringManager.getInstance().getPreferences();

    // Auto-pause preference
    const autoPauseSection = new VBox({
      align: "left",
      spacing: 8,
      children: [
        new Checkbox(
          preferencesModel.autoPauseWhenTabHiddenProperty,
          new Text(preferencesLabels.autoPauseWhenTabHiddenStringProperty, { font: new PhetFont(16) }),
          { boxWidth: 16 },
        ),
        new Text(preferencesLabels.autoPauseDescriptionStringProperty, {
          font: DESCRIPTION_FONT,
          maxWidth: TEXT_MAX_WIDTH,
        }),
      ],
    });

    super({
      align: "left",
      spacing: 20,
      children: [
        autoPauseSection,
        new HStrut(650), // minimum width
      ],
    });
  }
}
