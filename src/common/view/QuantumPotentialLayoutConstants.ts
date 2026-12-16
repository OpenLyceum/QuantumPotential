/** Fonts and layout dimensions (in pixels) for the control panels and superposition dialog. */
import { Dimension2 } from "scenerystack/dot";
import { PhetFont } from "scenerystack/scenery-phet";

export const CONTROL_FONTS = {
  CAPTION: new PhetFont(11),
  LABEL: new PhetFont(12),
  STATE: new PhetFont(13),
  CHOICE: new PhetFont(14),
  PANEL_TITLE: new PhetFont({ size: 14, weight: "bold" }),
  DIALOG_TITLE: new PhetFont({ size: 18, weight: "bold" }),
} as const;

export const PANEL_LAYOUT = {
  WIDTH: 250,
  X_MARGIN: 12,
  Y_MARGIN: 10,
  GROUP_SPACING: 10,
  LABEL_SPACING: 4,
  OPTION_SPACING: 8,
  OPTION_INDENT: 25,
  PHASE_SCALE_SPACING: 3,
  COMBO_BOX_X_MARGIN: 8,
  COMBO_BOX_Y_MARGIN: 5,
  COMBO_BOX_CORNER_RADIUS: 4,
} as const;

export const DIALOG_LAYOUT = {
  X_SPACING: 18,
  Y_SPACING: 14,
  CORNER_RADIUS: 8,
  SECTION_SPACING: 12,
  PRESET_SPACING: 8,
  LABEL_SPACING: 4,
  CONTROL_SPACING: 10,
  GRID_ROW_SPACING: 8,
  SLIDER_LABEL_SPACING: 3,
  SLIDER_VALUE_SPACING: 6,
  SPATIAL_SPACING: 14,
  COLUMN_SPACING: 16,
  LEGEND_SPACING: 5,
  THUMB_SIZE: new Dimension2(13, 24),
} as const;
