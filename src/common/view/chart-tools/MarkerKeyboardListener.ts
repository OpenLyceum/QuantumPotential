/**
 * Page Up/Down and Home/End for a measurement marker, the slider keys that KeyboardDragListener does not handle.
 * Page Up and End move towards larger positions, as on any slider.
 */

import type { NumberProperty } from "scenerystack/axon";
import { clamp, type Range } from "scenerystack/dot";
import { KeyboardListener } from "scenerystack/scenery";

/** Distance (nm) a marker moves with Page Up or Page Down. */
const PAGE_STEP_NM = 0.5;

/**
 * @param positionProperty - the marker's position (nm)
 * @param getRange - the positions the marker can move to now
 * @param onEnd - called when a key is released, to announce the new position
 */
export function createMarkerKeyboardListener(
  positionProperty: NumberProperty,
  getRange: () => Range,
  onEnd: () => void,
) {
  return new KeyboardListener({
    keys: ["pageUp", "pageDown", "home", "end"],
    fire: (_event, keysPressed) => {
      const { min, max } = getRange();
      const position = positionProperty.value;
      const target = {
        pageUp: position + PAGE_STEP_NM,
        pageDown: position - PAGE_STEP_NM,
        home: min,
        end: max,
      }[keysPressed];
      positionProperty.value = clamp(target, min, max);
    },
    release: onEnd,
  });
}
