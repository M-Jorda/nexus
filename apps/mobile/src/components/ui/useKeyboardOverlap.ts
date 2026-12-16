import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type View,
} from 'react-native';

const FIELD_MARGIN = 16;
// Never lift a field above this (screen y): the header stays reachable.
const LIFT_TOP = 48;

// Top of the open keyboard (screen y), null when it's closed — one listener
// for the whole app.
let keyboardTop: number | null = null;
// The reveal of the focused field's container (TextField sets it on focus):
// called again once the keyboard is up.
let activeReveal: (() => void) | null = null;
Keyboard.addListener('keyboardDidShow', (event) => {
  keyboardTop = event.endCoordinates.screenY;
  activeReveal?.();
});
Keyboard.addListener('keyboardDidHide', () => {
  keyboardTop = null;
});

export function currentKeyboardTop(): number | null {
  return keyboardTop;
}

// Mel, 2026-10-11 — « il y a encore des champs cachés par le clavier, je ne
// peux pas écrire et voir ce que j'écris »: every field (TextField) asks its
// container to show it — on focus, and each time it grows while typing.
// The nearest keyboard container provides how; at the root and in each
// KeyboardModal, a KeyboardLift moves the content up.
export interface KeyboardReveal {
  reveal: () => void;
}

export const KeyboardRevealContext = createContext<KeyboardReveal | null>(null);

export function useKeyboardReveal(): KeyboardReveal | null {
  return useContext(KeyboardRevealContext);
}

export function setActiveReveal(reveal: (() => void) | null): void {
  activeReveal = reveal;
}

// How far the focused field reaches under the keyboard (0 when clear).
function measureHidden(callback: (hidden: number, inputY: number) => void): void {
  const top = keyboardTop;
  const input = TextInput.State.currentlyFocusedInput();
  if (top === null || !input) return;
  input.measureInWindow((_ix, inputY, _iw, inputHeight) => {
    callback(inputY + inputHeight + FIELD_MARGIN - top, inputY);
  });
}

// Keeps the focused field above the keyboard. Measured, not assumed: under
// Android edge-to-edge the window may or may not be resized, and
// KeyboardAvoidingView misjudges its offset under the native header. So the
// container gets bottom padding for whatever the keyboard covers, then the
// scroll view is moved until the focused field clears the keyboard.
export function useKeyboardOverlap() {
  const ref = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const [overlap, setOverlap] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Scroll until the focused field clears the keyboard. Called when the
  // keyboard opens, when another field gets focus while it's already open
  // (keyboardDidShow doesn't fire again then) and as a field grows.
  function reveal(delay = 80): void {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      measureHidden((hidden) => {
        if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollY.current + hidden, animated: true });
      });
    }, delay);
  }

  // Mel, 2026-11-03 — « le clavier couvre le champ » (Cap): in a tab, the tab
  // bar hides as the keyboard opens, so the screen grows by its height after
  // it was measured — the field stayed that much under the keyboard. Measured
  // again whenever the container's frame changes while the keyboard is open
  // (its padding doesn't change the frame: no loop).
  function measure(): void {
    const top = keyboardTop;
    ref.current?.measureInWindow((_x, y, _width, height) => {
      setOverlap(top === null ? 0 : Math.max(0, y + height - top));
      // After the padding is laid out.
      reveal();
    });
  }

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboardTop = event.endCoordinates.screenY;
      measure();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setOverlap(0));
    return () => {
      clearTimeout(timer.current);
      show.remove();
      hide.remove();
    };
  }, []);

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>): void {
    scrollY.current = event.nativeEvent.contentOffset.y;
  }

  function onLayout(): void {
    if (keyboardTop !== null) measure();
  }

  return { ref, scrollRef, overlap, onScroll, onLayout, reveal: () => reveal(50) };
}

// The safety net (the app's root, each KeyboardModal): the content slides up
// just enough for the focused field to clear the keyboard, and back down
// when it closes.
export function useKeyboardLift() {
  const shift = useRef(new Animated.Value(0)).current;
  const current = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function move(to: number): void {
    current.current = to;
    Animated.timing(shift, { toValue: to, duration: 160, useNativeDriver: true }).start();
  }

  function reveal(delay = 80): void {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      measureHidden((hidden, inputY) => {
        // Where the field would be without the lift.
        const restY = inputY - current.current;
        const needed = Math.max(0, hidden - current.current);
        move(-Math.min(needed, Math.max(0, restY - LIFT_TOP)));
      });
    }, delay);
  }

  useEffect(() => {
    const hide = Keyboard.addListener('keyboardDidHide', () => move(0));
    return () => {
      clearTimeout(timer.current);
      hide.remove();
    };
  }, []);

  return { shift, reveal: () => reveal(50) };
}
