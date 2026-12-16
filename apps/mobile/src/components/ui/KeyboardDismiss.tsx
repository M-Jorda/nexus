import { useRef, type ReactNode } from 'react';
import { Keyboard, StyleSheet, TextInput, View, type GestureResponderEvent } from 'react-native';

// Mel, 2026-10-21 — a tap outside a field closes the keyboard, on every
// screen and in every KeyboardModal. Mel, 2026-11-03 — « si juste on descend
// l'écran, le clavier reste ouvert »: a drag no longer closes it (it did
// since 10-21), so the page can be scrolled to see what's typed. This area
// only listens to touches (never takes them: buttons, lists and drags work
// as before). A field says it was touched (TextField's onTouchStart), so tapping
// one — the same or another — keeps it open.

// A finger moving this far is a drag, not a tap.
const DRAG_PX = 12;
// Mel, 2026-11-11 — « si je clique dans la barre d'écriture, le clavier ne
// doit pas se fermer »: a focused field's onPressIn doesn't always fire on
// Android (the native field keeps the touch to move the cursor), so a tap
// is also measured against the focused field, with this margin around it.
const FIELD_MARGIN_PX = 12;

type Measurable = {
  measure?: (cb: (x: number, y: number, w: number, h: number, pageX: number, pageY: number) => void) => void;
};

// The touch's pageX/pageY and measure()'s pageX/pageY are in the same frame
// (the window's root, a Modal's own included).
function insideFocusedField(x: number, y: number): Promise<boolean> {
  const field = TextInput.State.currentlyFocusedInput?.() as Measurable | null | undefined;
  if (!field?.measure) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 250);
    field.measure?.((_x, _y, width, height, pageX, pageY) => {
      clearTimeout(timer);
      resolve(
        x >= pageX - FIELD_MARGIN_PX &&
          x <= pageX + width + FIELD_MARGIN_PX &&
          y >= pageY - FIELD_MARGIN_PX &&
          y <= pageY + height + FIELD_MARGIN_PX,
      );
    });
  });
}

let fieldTouched = false;

// Called by TextField when a touch starts on it.
export function markFieldTouch(): void {
  fieldTouched = true;
}

export function KeyboardDismissArea({ children }: { children: ReactNode }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  const close = (at: { x: number; y: number } | null) => {
    if (fieldTouched || !Keyboard.isVisible()) return;
    if (!at) {
      Keyboard.dismiss();
      return;
    }
    void insideFocusedField(at.x, at.y).then((inside) => {
      if (!inside) Keyboard.dismiss();
    });
  };

  return (
    <View
      style={styles.fill}
      onTouchStart={(event: GestureResponderEvent) => {
        start.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        dragged.current = false;
      }}
      onTouchMove={(event: GestureResponderEvent) => {
        if (!start.current || dragged.current) return;
        const dx = event.nativeEvent.pageX - start.current.x;
        const dy = event.nativeEvent.pageY - start.current.y;
        // A drag (a scroll): the keyboard stays.
        if (Math.hypot(dx, dy) >= DRAG_PX) dragged.current = true;
      }}
      onTouchEnd={() => {
        if (!dragged.current) close(start.current);
        fieldTouched = false;
        start.current = null;
      }}
      onTouchCancel={() => {
        fieldTouched = false;
        start.current = null;
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
