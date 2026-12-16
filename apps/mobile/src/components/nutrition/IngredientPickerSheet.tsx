import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import type { IngredientResult, RecipeIngredient } from '@nexus/types';
import { BarcodeNotFoundError } from '../../api/nutrition.api';
import { useBarcodeLookup, useIngredientSearch } from '../../hooks/useNutrition';
import { findFavorite, useFavoriteFoods, useToggleFavoriteFood } from '../../hooks/useFavoriteFoods';
import { IngredientRow } from './IngredientRow';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Grocery-packaging symbologies, as in app/nutrition/barcode-scan.tsx.
const FOOD_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

// Epic 14 — pick an ingredient (CIQUAL first, then Open Food Facts) and the
// grams used in the recipe. Mel, 2026-09-29: or scan its barcode, in the
// sheet itself so the recipe being written stays on screen.
export function IngredientPickerSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (ingredient: RecipeIngredient) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<IngredientResult | null>(null);
  const [grams, setGrams] = useState('100');
  const { data: results, isFetching, isError } = useIngredientSearch(debounced);
  // Mel, 2026-11-11 — « je prends souvent les mêmes ingrédients… lorsque je
  // tape "skyr", j'obtiens en premier choix l'ingrédient favori »: the
  // favorites matching what's typed come first (all of them before typing),
  // and any result can be starred.
  const { data: favorites } = useFavoriteFoods();
  const toggleFavorite = useToggleFavoriteFood();
  const fold = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '')
      .trim();
  const matchingFavorites = (favorites ?? []).filter((food) => fold(food.name).includes(fold(query)));
  const listed: Array<IngredientResult & { favorite: boolean }> = [
    ...matchingFavorites.map((food) => ({ ...food, favorite: true })),
    ...(results ?? [])
      .filter((item) => !(favorites ?? []).some((food) => fold(food.name) === fold(item.name)))
      .map((item) => ({ ...item, favorite: false })),
  ];
  const toggle = (food: IngredientResult) => toggleFavorite.mutate({ food, favorite: findFavorite(favorites, food) });
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const barcodeLookup = useBarcodeLookup();
  // onBarcodeScanned fires for several frames before the state update lands.
  const scannedRef = useRef(false);

  async function startScan(): Promise<void> {
    setScanMessage(null);
    if (!permission?.granted && !(await requestPermission()).granted) {
      setScanMessage(L().repas.picker.cameraDenied);
      return;
    }
    scannedRef.current = false;
    setScanning(true);
  }

  function onBarcodeScanned({ data }: BarcodeScanningResult): void {
    if (scannedRef.current) {
      return;
    }
    scannedRef.current = true;
    setScanning(false);
    barcodeLookup.mutate(data, {
      onSuccess: (ingredient) => setSelected(ingredient),
      onError: (err) =>
        setScanMessage(
          err instanceof BarcodeNotFoundError ? L().repas.picker.barcodeMissing : L().repas.picker.searchOffline,
        ),
    });
  }

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(null);
      setGrams('100');
      setScanning(false);
      setScanMessage(null);
    }
  }, [open]);

  const parsedGrams = Number(grams.replace(',', '.'));
  const validGrams = Number.isFinite(parsedGrams) && parsedGrams > 0 && parsedGrams <= 20_000;

  function confirm(): void {
    if (!selected || !validGrams) {
      return;
    }
    onPick({
      name: selected.name,
      grams: parsedGrams,
      calories: selected.calories,
      protein: selected.protein,
      carbs: selected.carbs,
      fat: selected.fat,
    });
  }

  const input = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];
  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 12,
            maxHeight: Math.min(600 + keyboard.overlap, height * 0.9),
          },
        ]}
      >
        {selected ? (
          <>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
              {selected.name}
            </Text>
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.picker.gramsInRecipe}</Text>
            <TextField
              accessibilityLabel={L().repas.picker.grams}
              value={grams}
              onChangeText={setGrams}
              keyboardType="decimal-pad"
              autoFocus
              selectTextOnFocus
              style={input}
            />
            <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>
              {validGrams
                ? `${Math.round((selected.calories * parsedGrams) / 100)} kcal`
                : L().repas.picker.gramsInvalid}
            </Text>
            <View style={styles.row}>
              <Pressable
                style={[styles.secondary, { borderColor: theme.colors.borderHairline }]}
                onPress={() => setSelected(null)}
              >
                <Text style={{ color: theme.colors.inkPrimary }}>{L().repas.picker.back}</Text>
              </Pressable>
              <Pressable
                disabled={!validGrams}
                style={[styles.primary, { backgroundColor: theme.colors.accent }, !validGrams && styles.disabled]}
                onPress={confirm}
              >
                <Text style={{ color: theme.colors.accentForeground, fontWeight: '600' }}>{L().repas.picker.add}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().repas.picker.title}</Text>
            <TextField
              accessibilityLabel={L().repas.picker.searchFood}
              value={query}
              onChangeText={setQuery}
              placeholder={L().repas.picker.searchPlaceholder}
              placeholderTextColor={theme.colors.inkDisabled}
              autoFocus
              style={input}
            />
            {scanning ? (
              <View style={styles.camera}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: [...FOOD_BARCODE_TYPES] }}
                  onBarcodeScanned={onBarcodeScanned}
                />
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={barcodeLookup.isPending}
              style={[styles.scanButton, { borderColor: theme.colors.borderHairline }]}
              onPress={() => (scanning ? setScanning(false) : void startScan())}
            >
              <Text style={{ color: theme.colors.inkPrimary }}>
                {barcodeLookup.isPending
                  ? L().repas.picker.searching
                  : scanning
                    ? L().repas.picker.stopScan
                    : L().repas.picker.scan}
              </Text>
            </Pressable>
            {scanMessage ? <Text style={[styles.text, { color: theme.colors.danger }]}>{scanMessage}</Text> : null}
            {isError ? (
              <Text style={[styles.text, { color: theme.colors.danger }]}>{L().repas.picker.searchFailed}</Text>
            ) : isFetching ? (
              <Text style={[styles.text, { color: theme.colors.inkDisabled }]}>{L().repas.picker.searching}</Text>
            ) : null}
            <FlatList
              data={listed}
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              keyExtractor={(item, index) => `${item.source ?? 'x'}-${item.name}-${index}`}
              renderItem={({ item }) => (
                <IngredientRow
                  ingredient={item}
                  favorite={item.favorite}
                  onPress={() => setSelected(item)}
                  onToggleFavorite={() => toggle(item)}
                />
              )}
            />
          </>
        )}
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: '600' },
  text: { fontSize: 14 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  list: { flexGrow: 0 },
  scanButton: { minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  camera: { height: 220, borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secondary: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
});
