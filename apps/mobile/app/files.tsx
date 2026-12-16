import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { filesApi, type StoredFile } from '../src/api/files.api';
import { pendingFileCopies } from '../src/lib/file-copies';
import { canReachPc } from '../src/offline/can-reach-pc';
import { useTheme } from '../src/theme/useTheme';
import { L, localeTag } from '../src/i18n';

// Mel, 2026-10-12 — the files kept on the PC: the phone's (joined to the
// assistant, shared to NEXUS) and the web page's (http://<PC>:3001/web),
// each read by the AI and filed « Pour NEXUS ». A tap opens one here.
function size(bytes: number): string {
  if (bytes < 1024) return L().notes.files.bytes(String(bytes));
  if (bytes < 1_048_576) return L().notes.files.kilobytes(String(Math.round(bytes / 1024)));
  return L().notes.files.megabytes((bytes / 1_048_576).toLocaleString(localeTag(), { maximumFractionDigits: 1 }));
}

function when(iso: string): string {
  return new Date(iso).toLocaleDateString(localeTag(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function FilesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const online = canReachPc();
  const [opening, setOpening] = useState<string | null>(null);
  const files = useQuery({ queryKey: ['files'], queryFn: filesApi.list, enabled: online });
  const pending = useQuery({ queryKey: ['files', 'pending'], queryFn: pendingFileCopies });
  const soft = { color: theme.colors.inkSecondary };

  async function open(file: StoredFile): Promise<void> {
    setOpening(file.id);
    try {
      const uri = await filesApi.download(file);
      const contentUri = await FileSystem.getContentUriAsync(uri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        type: file.mimeType,
        flags: 1,
      });
    } catch {
      Alert.alert(L().notes.files.openFailedTitle, L().notes.files.openFailed);
    } finally {
      setOpening(null);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={files.isRefetching}
          onRefresh={() => {
            void files.refetch();
            void pending.refetch();
          }}
        />
      }
    >
      <Text style={[styles.intro, soft]}>
        Chaque fichier passé par NEXUS est gardé sur ton PC, lu par l’IA et rangé « Pour NEXUS ». Depuis le PC,
        dépose-les sur la page web : http://localhost:3001/web
      </Text>
      <Pressable
        accessibilityRole="button"
        style={[styles.add, { backgroundColor: theme.colors.accent }]}
        onPress={() => router.push({ pathname: '/assistant', params: { attach: '1', from: 'notes' } })}
      >
        <Text style={[styles.addText, { color: theme.colors.accentForeground }]}>{L().notes.files.attach}</Text>
      </Pressable>
      {(pending.data ?? 0) > 0 ? (
        <Text style={[styles.hint, soft]}>
          {L().notes.files.pending(pending.data ?? 0)}
        </Text>
      ) : null}
      {!online ? (
        <Text style={[styles.hint, soft]}>{L().notes.files.offline}</Text>
      ) : files.isLoading ? (
        <ActivityIndicator color={theme.colors.accentText} />
      ) : files.isError ? (
        <Text style={[styles.hint, { color: theme.colors.danger }]}>
          {L().notes.files.loadFailed}
        </Text>
      ) : (files.data ?? []).length === 0 ? (
        <Text style={[styles.hint, soft]}>{L().notes.files.empty}</Text>
      ) : (
        <View
          style={[
            styles.list,
            { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised },
          ]}
        >
          {(files.data ?? []).map((file) => (
            <Pressable
              key={file.id}
              accessibilityRole="button"
              accessibilityLabel={`Ouvrir ${file.name}`}
              style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
              onPress={() => void open(file)}
            >
              <View style={styles.flex}>
                <Text numberOfLines={1} style={[styles.name, { color: theme.colors.inkPrimary }]}>
                  {file.name}
                </Text>
                <Text style={[styles.meta, soft]}>
                  {file.source === 'phone' ? '📱' : '💻'} {size(file.size)} · {when(file.createdAt)} ·{' '}
                  {file.readAt ? L().notes.files.read : L().notes.files.reading}
                </Text>
              </View>
              {opening === file.id ? <ActivityIndicator color={theme.colors.accentText} /> : null}
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  intro: { fontSize: 14, lineHeight: 20 },
  hint: { fontSize: 14 },
  add: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  addText: { fontSize: 15, fontWeight: '600' },
  list: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  flex: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 12, marginTop: 2 },
});
