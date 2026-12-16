import type { ReactNode } from 'react';
import {
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ModalProps,
  type ViewStyle,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardDismissArea } from './KeyboardDismiss';
import { KeyboardRevealContext, useKeyboardLift, useKeyboardOverlap, useKeyboardReveal } from './useKeyboardOverlap';

// Shrinking already clears the keyboard: no lift on top of it.
const NO_REVEAL = { reveal: () => undefined };

// Mel, 2026-09-29: no field may end up under the keyboard, anywhere. Under
// Android edge-to-edge the window isn't resized and KeyboardAvoidingView does
// nothing in a Modal, so both of these measure what the keyboard covers
// (useKeyboardOverlap) and pad for it.

// A bottom sheet's body: grows a bottom padding the height the keyboard
// covers, which lifts its fields above it. `restPadding` is the padding kept
// when the keyboard is closed (e.g. the safe-area inset).
export function KeyboardSheet({
  style,
  restPadding = 0,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  restPadding?: number;
  children: ReactNode;
}) {
  const keyboard = useKeyboardOverlap();
  // Its padding lifts the fields first; the modal's lift then only adds
  // what is still hidden (measured once the padding is laid out).
  const parent = useKeyboardReveal();
  const later = { reveal: () => setTimeout(() => parent?.reveal(), 150) };
  const base = StyleSheet.flatten(style)?.paddingBottom;
  const padding = typeof base === 'number' ? base : 0;
  return (
    <KeyboardRevealContext.Provider value={later}>
      <View
        ref={keyboard.ref}
        style={[style, { paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : restPadding) + padding }]}
      >
        {children}
      </View>
    </KeyboardRevealContext.Provider>
  );
}

// A screen's ScrollView that shrinks above the keyboard and scrolls the
// focused field into view — when the keyboard opens, and when another field
// is tapped while it's open.
export function KeyboardAwareScrollView({ onScroll, onTouchEnd, children, ...props }: ScrollViewProps) {
  const keyboard = useKeyboardOverlap();
  return (
    <KeyboardRevealContext.Provider value={{ reveal: keyboard.reveal }}>
      <View ref={keyboard.ref} onLayout={keyboard.onLayout} style={[styles.fill, { paddingBottom: keyboard.overlap }]}>
        <ScrollView
          ref={keyboard.scrollRef}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          {...props}
          onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
            keyboard.onScroll(event);
            onScroll?.(event);
          }}
          onTouchEnd={(event) => {
            keyboard.reveal();
            onTouchEnd?.(event);
          }}
        >
          {children}
        </ScrollView>
      </View>
    </KeyboardRevealContext.Provider>
  );
}

// A screen without a ScrollView (a form pinned to the top, a chat input at
// the bottom): its layout shrinks above the keyboard.
export function KeyboardSafeView({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const keyboard = useKeyboardOverlap();
  return (
    <KeyboardRevealContext.Provider value={NO_REVEAL}>
      <View
        ref={keyboard.ref}
        onLayout={keyboard.onLayout}
        style={[styles.fill, style, { paddingBottom: keyboard.overlap }]}
      >
        {children}
      </View>
    </KeyboardRevealContext.Provider>
  );
}

// Mel, 2026-10-11 — the safety net: a field in no container of its own (a
// plain ScrollView, a card) slides the whole content up just enough — at the
// app's root, and inside every KeyboardModal.
export function KeyboardLift({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const lift = useKeyboardLift();
  return (
    <KeyboardRevealContext.Provider value={{ reveal: lift.reveal }}>
      <Animated.View style={[styles.fill, style, { transform: [{ translateY: lift.shift }] }]}>
        {children}
      </Animated.View>
    </KeyboardRevealContext.Provider>
  );
}

// Every Modal of the app (a Modal is its own window: the root's lift can't
// reach it). Lint forbids react-native's Modal elsewhere.
// Mel, 2026-10-21: a Modal renders outside the app's gesture root, so the
// drags in it (« Ranger les cartes ») never moved: it has its own; and the
// keyboard closes on a tap or a drag outside a field, as in the app.
export function KeyboardModal({ children, ...props }: ModalProps & { children: ReactNode }) {
  return (
    <Modal {...props}>
      <GestureHandlerRootView style={styles.fill}>
        <KeyboardDismissArea>
          <KeyboardLift>{children}</KeyboardLift>
        </KeyboardDismissArea>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
