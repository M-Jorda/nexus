import { addToTray } from '../../src/lib/meal-tray';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { MealType } from '@nexus/types';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { ANSWERED_BY, type AiAnswerer } from '../../src/ai/ai-json';
import { useCreateMealEntry } from '../../src/hooks/useNutrition';
import { pickPhoto } from '../../src/lib/pick-photo';
import { guessMealType, mealTypeLabel, MEAL_TYPE_ORDER, parseMealType } from '../../src/lib/nutrition';
import { todayDateKey } from '../../src/lib/format';
import { estimateDish, scaleItem, totals, type DishItem } from '../../src/nutrition/photo-meal';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const STEP_G = 10;

// Mel, 2026-10-05 — a dish Mel didn't cook, from a photo (and the menu's name
// and composition when known): the AI's estimate, adjusted here, saved as
// one meal marked « estimé ». Claude through the PC, else Gemini.
export default function PhotoMealScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ mealType?: string; date?: string }>();
  const createMeal = useCreateMealEntry();
  const [photo, setPhoto] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [composition, setComposition] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dish, setDish] = useState('');
  const [note, setNote] = useState('');
  const [items, setItems] = useState<DishItem[]>([]);
  const [by, setBy] = useState<AiAnswerer | null>(null);
  const [mealType, setMealType] = useState<MealType>(parseMealType(params.mealType) ?? guessMealType());
  const date = typeof params.date === 'string' && params.date ? params.date : todayDateKey();
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const sum = totals(items);

  async function take(): Promise<void> {
    const uri = await pickPhoto(L().repas.photo.pickTitle);
    if (!uri) return;
    setPhoto(uri);
    setItems([]);
    setError(null);
  }

  async function estimate(): Promise<void> {
    if (!photo) return;
    setBusy(true);
    setError(null);
    try {
      const reply = await estimateDish(photo, { name, composition });
      setDish(reply.value.dish);
      setNote(reply.value.note);
      setItems(reply.value.items);
      setBy(reply.by);
    } catch (err) {
      setError(err instanceof Error ? err.message : L().repas.photo.failed);
    } finally {
      setBusy(false);
    }
  }

  const setGrams = (index: number, grams: number) =>
    setItems((previous) =>
      previous.map((item, position) => (position === index ? scaleItem(item, Math.max(0, Math.round(grams))) : item)),
    );

  function save(): void {
    if (items.length === 0) return;
    createMeal.mutate(
      {
        date,
        mealType,
        food: dish.trim() || L().repas.photo.dish,
        calories: Math.round(sum.calories),
        protein: Math.round(sum.protein * 10) / 10,
        carbs: Math.round(sum.carbs * 10) / 10,
        fat: Math.round(sum.fat * 10) / 10,
        quantity: Math.max(1, Math.round(sum.grams)),
        unit: 'g',
        estimated: true,
      },
      {
        onSuccess: () => {
          addToTray(dish.trim() || L().repas.photo.dish);
          router.back();
        },
      },
    );
  }

  const button = (label: string, onPress: () => void, primary = false, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        primary ? { backgroundColor: theme.colors.accent } : { borderWidth: 1, borderColor: theme.colors.accent },
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, { color: primary ? theme.colors.accentForeground : theme.colors.accentText }]}>
        {label}
      </Text>
    </Pressable>
  );
  const input = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.text, soft]}>{L().repas.photo.intro}</Text>

      {photo ? (
        <Pressable accessibilityRole="button" accessibilityLabel={L().repas.photo.change} onPress={() => void take()}>
          <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" />
        </Pressable>
      ) : (
        button(L().repas.photo.take, () => void take(), true)
      )}

      <TextField
        value={name}
        onChangeText={setName}
        placeholder={L().repas.photo.namePlaceholder}
        placeholderTextColor={theme.colors.inkDisabled}
        style={input}
      />
      <TextField
        value={composition}
        onChangeText={setComposition}
        placeholder={L().repas.photo.compositionPlaceholder}
        placeholderTextColor={theme.colors.inkDisabled}
        multiline
        style={[input, styles.multiline]}
      />

      {photo && items.length === 0
        ? button(busy ? L().repas.photo.examining : L().repas.photo.estimate, () => void estimate(), true, busy)
        : null}
      {busy ? <ActivityIndicator color={theme.colors.accent} /> : null}
      {error ? <Text style={[styles.text, { color: theme.colors.danger }]}>{error}</Text> : null}

      {items.length > 0 ? (
        <View style={styles.block}>
          <TextField value={dish} onChangeText={setDish} style={[input, styles.dish]} />
          {by ? <Text style={[styles.small, soft]}>{L().repas.photo.estimatedBy(ANSWERED_BY[by])}</Text> : null}
          {note ? <Text style={[styles.text, soft]}>{note}</Text> : null}
          {items.map((item, index) => {
            const doubtful = item.confidence !== 'high';
            const tone = item.confidence === 'low' ? theme.colors.warningText : theme.colors.inkSecondary;
            return (
              <View
                key={`${index}-${item.name}`}
                style={[
                  styles.item,
                  {
                    borderColor: item.confidence === 'low' ? theme.colors.warningBorder : theme.colors.borderHairline,
                    backgroundColor: item.confidence === 'low' ? theme.colors.warningSurface : 'transparent',
                  },
                ]}
              >
                <View style={styles.row}>
                  <Text style={[styles.itemName, ink]}>{item.name}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer ${item.name}`}
                    onPress={() => setItems(items.filter((_, position) => position !== index))}
                  >
                    <Text style={[styles.small, { color: theme.colors.danger }]}>{L().common.remove}</Text>
                  </Pressable>
                </View>
                <View style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Moins ${STEP_G} grammes`}
                    onPress={() => setGrams(index, item.grams - STEP_G)}
                    style={[styles.step, { borderColor: theme.colors.borderHairline }]}
                  >
                    <Text style={[styles.stepText, ink]}>−</Text>
                  </Pressable>
                  <TextField
                    value={String(item.grams)}
                    onChangeText={(text) => setGrams(index, Number(text.replace(/[^0-9]/g, '')) || 0)}
                    keyboardType="number-pad"
                    style={[input, styles.grams]}
                  />
                  <Text style={[styles.text, soft]}>g</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Plus ${STEP_G} grammes`}
                    onPress={() => setGrams(index, item.grams + STEP_G)}
                    style={[styles.step, { borderColor: theme.colors.borderHairline }]}
                  >
                    <Text style={[styles.stepText, ink]}>+</Text>
                  </Pressable>
                  <Text style={[styles.kcal, ink]}>{item.calories} kcal</Text>
                </View>
                <Text style={[styles.small, { color: doubtful ? tone : theme.colors.inkSecondary }]}>
                  {L().common.macroLine(Math.round(item.protein), Math.round(item.carbs), Math.round(item.fat))} ·{' '}
                  {L().repas.photo.confidence[item.confidence]}
                </Text>
              </View>
            );
          })}

          <View style={[styles.total, { borderColor: theme.colors.accent }]}>
            <Text style={[styles.itemName, ink]}>≈ {Math.round(sum.calories)} kcal</Text>
            <Text style={[styles.small, soft]}>
              {Math.round(sum.grams)} g ·{' '}
              {L().common.macroLine(Math.round(sum.protein), Math.round(sum.carbs), Math.round(sum.fat))}
            </Text>
          </View>

          <View style={styles.meals}>
            {MEAL_TYPE_ORDER.map((type) => {
              const selected = type === mealType;
              return (
                <Pressable
                  key={type}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setMealType(type)}
                  style={[
                    styles.meal,
                    { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                    selected && { backgroundColor: theme.colors.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.small,
                      { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary },
                    ]}
                  >
                    {mealTypeLabel(type)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {button(createMeal.isPending ? L().common.saving : L().repas.photo.save, save, true, createMeal.isPending)}
          {button(L().repas.photo.again, () => void estimate(), false, busy)}
        </View>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  block: { gap: 10 },
  text: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 12 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14 },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 44, paddingHorizontal: 12, fontSize: 15 },
  multiline: { minHeight: 70, paddingTop: 10, textAlignVertical: 'top' },
  dish: { fontSize: 18, fontWeight: '700' },
  item: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  itemName: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  step: { width: 36, height: 36, borderWidth: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '700' },
  grams: { width: 70, textAlign: 'center', minHeight: 36 },
  kcal: { marginLeft: 'auto', fontSize: 14, fontWeight: '700' },
  total: { borderWidth: 2, borderRadius: 12, padding: 12, gap: 2 },
  meals: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  meal: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  buttonText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
