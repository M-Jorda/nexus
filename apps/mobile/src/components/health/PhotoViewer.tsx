import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../ui/Icon';
import { KeyboardModal } from '../ui/Keyboard';
import { L } from '../../i18n';

export interface ViewedPhoto {
  id: string;
  uri: string;
  caption: string;
  sub: string | null;
}

// Mel, 2026-11-30 — « que les photos puissent s'afficher en plein écran, et
// les comparaisons aussi (avec rotation de l'écran) »: one photo, or two side
// by side, on black; the app (portrait) turns with the phone while it shows.
export function PhotoViewer({
  photos,
  footer,
  onClose,
}: {
  // Empty: closed.
  photos: ViewedPhoto[];
  footer?: string | null;
  onClose: () => void;
}) {
  const open = photos.length > 0;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;

  useEffect(() => {
    if (!open) return;
    void ScreenOrientation.unlockAsync().catch(() => undefined);
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    };
  }, [open]);

  return (
    <KeyboardModal visible={open} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={[
          styles.screen,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8, paddingLeft: insets.left, paddingRight: insets.right },
        ]}
      >
        <View style={[styles.row, { flexDirection: photos.length > 1 && !landscape && height > width * 1.9 ? 'column' : 'row' }]}>
          {photos.map((photo) => (
            <View key={photo.id} style={styles.side}>
              <Image source={{ uri: photo.uri }} style={styles.image} resizeMode="contain" />
              <Text style={styles.caption} numberOfLines={1}>
                {photo.caption}
                {photo.sub ? ` · ${photo.sub}` : ''}
              </Text>
            </View>
          ))}
        </View>
        {footer ? <Text style={styles.footer}>{footer}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().poids.viewer.close}
          hitSlop={12}
          onPress={onClose}
          style={[styles.close, { top: insets.top + 8, right: insets.right + 12 }]}
        >
          <Icon name="close" size={22} color="#FFFFFF" />
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  row: { flex: 1, gap: 6 },
  side: { flex: 1, alignItems: 'center', gap: 6 },
  image: { flex: 1, width: '100%' },
  caption: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  footer: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center', paddingTop: 8 },
  close: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
});
