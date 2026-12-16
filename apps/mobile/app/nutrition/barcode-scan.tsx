import { addToTray } from '../../src/lib/meal-tray';
import { useRef, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { parseDateParam, parseMealType } from '../../src/lib/nutrition';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import type { IngredientResult } from '@nexus/types';
import { BarcodeNotFoundError } from '../../src/api/nutrition.api';
import { useBarcodeLookup } from '../../src/hooks/useNutrition';
import { findFavorite, useFavoriteFoods, useToggleFavoriteFood } from '../../src/hooks/useFavoriteFoods';
import { IngredientRow } from '../../src/components/nutrition/IngredientRow';
import { QuantitySheet } from '../../src/components/nutrition/QuantitySheet';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Common grocery-packaging symbologies — no need to also scan QR/PDF417/etc.
// that expo-camera supports but food barcodes never use.
const FOOD_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

export default function BarcodeScanScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ mealType?: string; date?: string }>();
  const mealType = parseMealType(params.mealType);
  const date = parseDateParam(params.date);
  const [permission, requestPermission] = useCameraPermissions();
  const [isScanning, setIsScanning] = useState(false);
  const [result, setResult] = useState<IngredientResult | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const barcodeLookup = useBarcodeLookup();
  // Mel, 2026-11-25 (« mettre en favoris des produits scannés »): the star of
  // the search's rows, the same favorites (found first in the search).
  const { data: favoriteFoods } = useFavoriteFoods();
  const toggleFavorite = useToggleFavoriteFood();
  const favorite = result ? findFavorite(favoriteFoods, result) : undefined;
  // Guards against onBarcodeScanned firing twice for the same frame before
  // the setIsScanning(false) state update is applied — a plain ref (not
  // state) so the check inside the callback always reads the latest value
  // instead of a stale closure.
  const isScanningRef = useRef(false);

  function onStartScan(): void {
    setResult(null);
    setNotFound(false);
    isScanningRef.current = true;
    setIsScanning(true);
  }

  function onBarcodeScanned({ data }: BarcodeScanningResult): void {
    if (!isScanningRef.current || barcodeLookup.isPending) {
      return;
    }
    isScanningRef.current = false;
    setIsScanning(false);
    barcodeLookup.mutate(data, {
      onSuccess: (ingredient) => {
        setResult(ingredient);
      },
      onError: (err) => {
        if (err instanceof BarcodeNotFoundError) {
          setNotFound(true);
        } else {
          Alert.alert(L().repas.search.error, L().repas.scan.failed);
        }
      },
    });
  }

  // Permission state is still resolving on first mount (useCameraPermissions
  // returns null until the native check completes) — render nothing rather
  // than flashing the "denied" UI.
  if (!permission) {
    return <View style={styles.center} />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={[styles.permissionText, { color: theme.colors.inkPrimary }]}>{L().repas.scan.cameraNeeded}</Text>
        {permission.canAskAgain ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.permissionButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={requestPermission}
          >
            <Text style={[styles.permissionButtonText, { color: theme.colors.accentForeground }]}>
              {L().repas.scan.allowCamera}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            style={[styles.permissionButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={() => {
              Linking.openSettings().catch(() => Alert.alert(L().repas.search.error, L().repas.scan.settingsFailed));
            }}
          >
            <Text style={[styles.permissionButtonText, { color: theme.colors.accentForeground }]}>
              {L().repas.scan.openSettings}
            </Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" style={styles.closeLink} onPress={() => router.back()}>
          <Text style={[styles.closeLinkText, { color: theme.colors.inkSecondary }]}>{L().common.close}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: [...FOOD_BARCODE_TYPES] }}
        onBarcodeScanned={isScanning ? onBarcodeScanned : undefined}
      />

      <View style={styles.toolbar}>
        <Pressable
          accessibilityRole="button"
          style={[styles.toolbarButton, { borderRadius: theme.rounded.md }]}
          onPress={() => router.back()}
        >
          <Text style={[styles.toolbarButtonText, { color: theme.colors.accentForeground }]}>{L().common.close}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.toolbarButton, { borderRadius: theme.rounded.md }, { backgroundColor: theme.colors.accent }]}
          disabled={isScanning || barcodeLookup.isPending}
          onPress={onStartScan}
        >
          <Text style={[styles.toolbarButtonText, { color: theme.colors.accentForeground }]}>
            {isScanning
              ? L().repas.scan.aim
              : barcodeLookup.isPending
                ? L().repas.picker.searching
                : L().repas.scan.scan}
          </Text>
        </Pressable>
      </View>

      {notFound ? (
        <View
          style={[
            styles.notFoundBanner,
            {
              backgroundColor: theme.colors.warningSurface,
              borderColor: theme.colors.warningBorder,
              borderRadius: theme.rounded.md,
            },
          ]}
        >
          <Text style={[styles.notFoundText, { color: theme.colors.warningText }]}>{L().repas.scan.notFound}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.replace({
                pathname: '/nutrition/ingredient-search',
                params: { ...(mealType ? { mealType } : {}), ...(date ? { date } : {}) },
              })
            }
          >
            <Text style={[styles.notFoundLink, { color: theme.colors.accentText }]}>
              {L().repas.scan.searchInstead}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {result ? (
        <View
          style={[styles.resultCard, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }]}
        >
          <IngredientRow
            ingredient={result}
            onPress={() => setIsSheetOpen(true)}
            favorite={!!favorite}
            onToggleFavorite={() =>
              toggleFavorite.mutate(
                { food: result, favorite },
                { onError: () => Alert.alert(L().repas.search.error, L().repas.entry.favoriteFailed) },
              )
            }
          />
          <Pressable
            accessibilityRole="button"
            style={[styles.addButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={() => setIsSheetOpen(true)}
          >
            <Text style={[styles.addButtonText, { color: theme.colors.accentForeground }]}>{L().repas.picker.add}</Text>
          </Pressable>
        </View>
      ) : null}

      <QuantitySheet
        date={date}
        defaultMealType={mealType}
        open={isSheetOpen}
        ingredient={result}
        onClose={() => setIsSheetOpen(false)}
        onAdded={() => {
          // Back to the search, where it's listed with the meal's other foods.
          if (result) addToTray(result.name);
          setIsSheetOpen(false);
          router.back();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // NOTE: camera viewfinder background is deliberately literal black
  // (#000000) — not a themed surface, left as-is per the retheme brief
  // (flagged in the batch report).
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
  },
  permissionText: {
    fontSize: 15,
    textAlign: 'center',
  },
  permissionButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  permissionButtonText: {
    fontWeight: '500',
  },
  closeLink: {
    paddingVertical: 8,
  },
  closeLinkText: {
    fontSize: 14,
  },
  toolbar: {
    position: 'absolute',
    bottom: 40,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  // NOTE: rgba(0,0,0,0.6) translucent overlay on the camera preview is not in
  // the retheme brief's mapping table — left as-is, flagged in the report.
  toolbarButton: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingVertical: 14,
    alignItems: 'center',
  },
  toolbarButtonText: {
    fontWeight: '500',
  },
  notFoundBanner: {
    position: 'absolute',
    top: 24,
    left: 16,
    right: 16,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  notFoundText: {
    fontSize: 13,
  },
  notFoundLink: {
    fontSize: 13,
    fontWeight: '500',
  },
  resultCard: {
    position: 'absolute',
    top: 24,
    left: 16,
    right: 16,
    padding: 8,
  },
  addButton: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  addButtonText: {
    fontWeight: '500',
  },
});
