import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Keyboard, TouchableWithoutFeedback, View } from 'react-native';

// RN has no built-in "tap outside an input to dismiss the keyboard"
// behavior — none of this app's forms had one. Wraps a form's content so a
// tap anywhere that isn't itself a focusable control (a TextInput, a
// Pressable button — those still get the touch first, per React Native's
// normal responder negotiation) dismisses the keyboard instead of leaving it
// up until Save/Cancel is pressed.
export function DismissKeyboardView({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <View style={style}>{children}</View>
    </TouchableWithoutFeedback>
  );
}
