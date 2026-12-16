# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v56.0.0/ before writing any code.

# NEXUS UI rules (Mel, 2026-10-11) — for every new screen, field and tab

- **No field under the keyboard.** Every text field is `TextField` (or `PasswordField`) from `src/components/ui/TextField.tsx`, every modal is `KeyboardModal` from `src/components/ui/Keyboard.tsx`. A form screen scrolls in `KeyboardAwareScrollView`; a screen pinned to the bottom (chat) uses `KeyboardSafeView`; anything else is lifted by the root `KeyboardLift`. ESLint refuses react-native's `TextInput` / `Modal` outside `src/components/ui/`.
- **Passwords can be shown.** Only `PasswordField` (its 👁); ESLint refuses `secureTextEntry` elsewhere.
- **Every tab's cards can be reordered.** A tab (or its segments) puts its cards in `ArrangeableStack` (`src/components/ui/ArrangeableStack.tsx`, with `foldable` for foldable titles); a new card is one more entry. `scripts/check-ui-rules.mjs` (run by `pnpm lint`) fails on a tab without it. Lists that fill the screen (notes, chat, graph) have no cards to move.
