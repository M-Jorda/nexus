import { useRef } from 'react';
import { PanResponder } from 'react-native';

// A swipe must be clearly horizontal to change the week, so the Accueil's
// vertical scroll and the taps inside the card keep working.
const SWIPE_START_PX = 20;
const SWIPE_WEEK_PX = 50;

// Mel, 2026-09-27 — swipe left for the next week, right for the previous one
// (Accueil calendar card, steps tile). Spread the returned handlers on the
// swipeable view. PanResponder is created once, so the latest callbacks are
// read through a ref.
export function useWeekSwipe(onNext: () => void, onPrevious: () => void) {
  const callbacks = useRef({ onNext, onPrevious });
  callbacks.current = { onNext, onPrevious };
  return useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) =>
        Math.abs(dx) > SWIPE_START_PX && Math.abs(dx) > 2 * Math.abs(dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, { dx }) => {
        if (dx <= -SWIPE_WEEK_PX) callbacks.current.onNext();
        else if (dx >= SWIPE_WEEK_PX) callbacks.current.onPrevious();
      },
    }),
  ).current.panHandlers;
}
