import { useCallback, useSyncExternalStore } from 'react';

/** Below Tailwind's `sm` breakpoint: phones in portrait. */
export const SMALL_SCREEN_QUERY = '(max-width: 639px)';
/** A finger is the main pointer (phones, tablets): dragging should scroll the page. */
export const TOUCH_QUERY = '(pointer: coarse)';

/** True while the media query matches; follows rotation and window resizes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false
  );
}

/** Phone-sized viewport (narrower than 640 px). */
export const useIsSmallScreen = () => useMediaQuery(SMALL_SCREEN_QUERY);

/** Touch is the primary input. */
export const useIsTouch = () => useMediaQuery(TOUCH_QUERY);
