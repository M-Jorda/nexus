import { Alert, StyleSheet } from 'react-native';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useRouter } from 'expo-router';
import { useCreateDream } from '../../src/hooks/useDreams';
import { DreamForm } from '../../src/components/dreams/DreamForm';
import { DismissKeyboardView } from '../../src/components/ui/DismissKeyboardView';
import { L } from '../../src/i18n';

export default function DreamEntryScreen() {
  const router = useRouter();
  const createDream = useCreateDream();

  return (
    <>
      <Stack.Screen options={{ title: L().notes.dreamScreens.newTitle }} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          <DismissKeyboardView>
            <DreamForm
              autoFocus
              saving={createDream.isPending}
              onSubmit={async (draft) => {
                try {
                  const dream = await createDream.mutateAsync(draft);
                  router.back();
                  return dream.id;
                } catch {
                  Alert.alert(L().notes.dreamScreens.error, L().notes.dreamScreens.saveFailed);
                  return null;
                }
              }}
            />
          </DismissKeyboardView>
        </KeyboardAwareScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 24 },
});
