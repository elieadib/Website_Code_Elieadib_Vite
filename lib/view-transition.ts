import { flushSync } from "react-dom";
import { isAppleTouchDevice } from "./media-display";

/**
 * Wraps a synchronous state transition in the native View Transitions API
 * when supported by the browser and permitted by user motion preferences.
 * Skipped on iOS/iPadOS WebKit to avoid full-viewport Retina snapshot memory spikes.
 */
export function withViewTransition(updateFn: () => void): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    updateFn();
    return;
  }

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  if (
    prefersReducedMotion ||
    isAppleTouchDevice() ||
    typeof docWithVT.startViewTransition !== "function"
  ) {
    updateFn();
    return;
  }

  try {
    docWithVT.startViewTransition(() => {
      flushSync(() => {
        updateFn();
      });
    });
  } catch {
    updateFn();
  }
}
