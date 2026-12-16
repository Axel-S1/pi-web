/**
 * How much larger than their drawn sizes the interface renders (TARGET-LAYOUT.md
 * notes it as the size scale). app/globals.css declares the same number as
 * `--ui-scale`, which multiplies every CSS size; the sidebar's row heights are
 * inline pixels, so they read it from here instead. A test asserts the two agree.
 *
 * Changing this number resizes the whole UI. It is not CSS `zoom`: the panel
 * drags read `clientX` and write CSS px, so a zoomed root makes every drag
 * overshoot by the factor.
 */
export const UI_SCALE = 1.08;

/** A drawn pixel size as it renders, rounded so rows stay on whole pixels. */
export function scaled(px: number): number {
  return Math.round(px * UI_SCALE);
}
