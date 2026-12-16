import { forwardRef, useState } from 'react';
// The one place react-native's TextInput is used (lint forbids it elsewhere).
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { setActiveReveal, useKeyboardReveal } from './useKeyboardOverlap';
import { markFieldTouch } from './KeyboardDismiss';
import { Icon } from './Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-11 — « je ne peux pas écrire et voir ce que j'écris »: every
// field of the app. Same props as TextInput; on focus, and each time it grows
// or its cursor moves, it asks its container (KeyboardAwareScrollView,
// KeyboardLift — see Keyboard.tsx) to keep it above the keyboard.
export const TextField = forwardRef<TextInput, TextInputProps>(function TextField(
  { onFocus, onBlur, onContentSizeChange, onSelectionChange, onPressIn, onTouchStart, ...props },
  ref,
) {
  const container = useKeyboardReveal();
  const reveal = container?.reveal;
  return (
    <TextInput
      ref={ref}
      {...props}
      // Mel, 2026-11-11 — « je veux le même comportement que celui du
      // téléphone »: a touch on the field keeps the keyboard. onTouchStart
      // comes with every touch (the native field taking it for its cursor or
      // not); onPressIn, kept, not always on Android once focused.
      onTouchStart={(event) => {
        markFieldTouch();
        onTouchStart?.(event);
      }}
      onPressIn={(event) => {
        // Mel, 2026-10-21: a tap on a field keeps the keyboard (KeyboardDismiss.tsx).
        markFieldTouch();
        onPressIn?.(event);
      }}
      onFocus={(event) => {
        setActiveReveal(reveal ?? null);
        reveal?.();
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setActiveReveal(null);
        onBlur?.(event);
      }}
      onContentSizeChange={(event) => {
        reveal?.();
        onContentSizeChange?.(event);
      }}
      onSelectionChange={(event) => {
        if (props.multiline) reveal?.();
        onSelectionChange?.(event);
      }}
    />
  );
});

// Mel, 2026-10-11 — « les champs avec mdp, on ne peut pas mettre le champ en
// visible »: a password field with its 👁 to show what was typed. Lint
// forbids secureTextEntry anywhere else.
export const PasswordField = forwardRef<TextInput, Omit<TextInputProps, 'secureTextEntry'>>(function PasswordField(
  { style, ...props },
  ref,
) {
  const theme = useTheme();
  const [shown, setShown] = useState(false);
  return (
    <View style={styles.row}>
      <TextField
        ref={ref}
        {...props}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        style={[style, styles.input]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? L().socle.password.hide : L().socle.password.show}
        hitSlop={8}
        style={styles.eye}
        onPress={() => setShown((value) => !value)}
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} size={20} color={theme.colors.inkSecondary} />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { justifyContent: 'center' },
  input: { paddingRight: 48 },
  eye: { position: 'absolute', right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
