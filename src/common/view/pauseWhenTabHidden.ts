/**
 * Pauses the running model when the browser tab is hidden, if the "Auto-pause when tab is hidden" preference is on.
 * The model stays paused on return: browsers suspend a hidden tab, so without this it would resume by itself.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import { BaseModel } from "../model/BaseModel.js";

/**
 * @param browserTabVisibleProperty - whether the tab is visible, from the Sim
 * @param autoPauseProperty - the preference
 * @param getActiveModel - the model of the selected screen (the home screen's is not a BaseModel)
 */
export function pauseWhenTabHidden(
  browserTabVisibleProperty: TReadOnlyProperty<boolean>,
  autoPauseProperty: TReadOnlyProperty<boolean>,
  getActiveModel: () => unknown,
): void {
  browserTabVisibleProperty.lazyLink((isVisible) => {
    const model = getActiveModel();
    if (!isVisible && autoPauseProperty.value && model instanceof BaseModel) {
      model.isPlayingProperty.value = false;
    }
  });
}
