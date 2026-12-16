import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { RecipeDraftIngredient, RecipeIngredient } from '@nexus/types';
import { useDeleteRecipe, useRecipes, useSaveRecipe } from '../../src/hooks/useRecipes';
import { useDeleteRecipeDraft, useRecipeDraft, useSaveRecipeDraft } from '../../src/hooks/useRecipes';
import { IngredientPickerSheet } from '../../src/components/nutrition/IngredientPickerSheet';
import { useKeyboardOverlap } from '../../src/components/ui/useKeyboardOverlap';
import { useTheme } from '../../src/theme/useTheme';
import { Icon } from '../../src/components/ui/Icon';
import { L } from '../../src/i18n';

const round1 = (value: number) => Math.round(value * 10) / 10;

// Epic 14 — create or edit a recipe: name, portions, ingredients (grams +
// values per 100 g from the ingredient search); per-portion values live.
export default function RecipeEditScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; draftId?: string }>();
  const id = typeof params.id === 'string' ? params.id : undefined;
  // Story 18.3: a recipe the AI heard in a dictation, to review and save.
  const draftId = typeof params.draftId === 'string' ? params.draftId : undefined;
  const { data: draft, isLoading: draftLoading } = useRecipeDraft(draftId ?? '');
  const saveDraft = useSaveRecipeDraft();
  const deleteDraft = useDeleteRecipeDraft();
  // Ingredients CIQUAL didn't find: shown to be added with the search.
  const [unmatched, setUnmatched] = useState<RecipeDraftIngredient[]>([]);
  const { data: recipes, isLoading: recipesLoading } = useRecipes();
  const existing = id ? recipes?.find((recipe) => recipe.id === id) : undefined;
  const saveRecipe = useSaveRecipe();
  const deleteRecipe = useDeleteRecipe();
  const keyboard = useKeyboardOverlap();
  const [name, setName] = useState('');
  const [portions, setPortions] = useState('1');
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (existing && !loaded) {
      setName(existing.name);
      setPortions(String(existing.portions));
      setIngredients(existing.ingredients);
      setLoaded(true);
    }
  }, [existing, loaded]);

  useEffect(() => {
    if (draft && !loaded) {
      setName(draft.name);
      setPortions(String(draft.portions));
      setIngredients(
        draft.ingredients.filter((ing) => ing.match !== null).map((ing) => ({ ...ing.match!, grams: ing.grams })),
      );
      setUnmatched(draft.ingredients.filter((ing) => ing.match === null));
      setLoaded(true);
    }
  }, [draft, loaded]);

  const portionCount = Number(portions);
  const validPortions = Number.isInteger(portionCount) && portionCount >= 1 && portionCount <= 100;
  const total = ingredients.reduce(
    (sum, ing) => ({
      calories: sum.calories + (ing.calories * ing.grams) / 100,
      protein: sum.protein + (ing.protein * ing.grams) / 100,
      carbs: sum.carbs + (ing.carbs * ing.grams) / 100,
      fat: sum.fat + (ing.fat * ing.grams) / 100,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const per = (value: number) => (validPortions ? round1(value / portionCount) : 0);

  function setGrams(index: number, text: string): void {
    const grams = Number(text.replace(',', '.'));
    setIngredients((current) =>
      current.map((ing, i) =>
        i === index ? { ...ing, grams: Number.isFinite(grams) && grams > 0 ? grams : ing.grams } : ing,
      ),
    );
  }

  async function save(): Promise<void> {
    if (!name.trim()) {
      setError(L().repas.recipe.nameRequired);
      return;
    }
    if (!validPortions) {
      setError(L().repas.recipe.portionsInvalid);
      return;
    }
    if (ingredients.length === 0) {
      setError(L().repas.recipe.noIngredient);
      return;
    }
    if (ingredients.some((ing) => ing.grams > 20_000)) {
      setError(L().repas.recipe.gramsInvalid);
      return;
    }
    try {
      const input = { name: name.trim(), portions: portionCount, ingredients, favorite: existing?.favorite };
      if (draftId) {
        await saveDraft.mutateAsync({ id: draftId, input });
      } else {
        await saveRecipe.mutateAsync({ id, input });
      }
      router.back();
    } catch {
      setError(L().repas.recipe.saveFailed);
    }
  }

  function confirmDelete(): void {
    if (!id) {
      return;
    }
    Alert.alert(L().repas.recipe.deleteAsk, undefined, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () =>
          void deleteRecipe.mutateAsync(id).then(
            () => router.back(),
            () => setError(L().repas.recipe.deleteFailed),
          ),
      },
    ]);
  }

  const input = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];
  // Editing an id that is not (or no longer) in the list — deleted, purged
  // after 10 days, or the list still loading / failed: never show an empty
  // form that would PUT to a 404.
  if (draftId && !draft) {
    return (
      <View style={styles.missing}>
        <Stack.Screen options={{ title: L().repas.recipe.title }} />
        <Text style={[styles.missingText, { color: theme.colors.inkSecondary }]}>
          {draftLoading ? L().repas.recipe.loading : L().repas.recipe.draftMissing}
        </Text>
      </View>
    );
  }

  function discardDraft(): void {
    if (!draftId) return;
    Alert.alert(L().repas.recipe.discardAsk, undefined, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().repas.recipe.discard,
        style: 'destructive',
        onPress: () =>
          void deleteDraft.mutateAsync(draftId).then(
            () => router.back(),
            () => setError(L().repas.recipe.deleteFailed),
          ),
      },
    ]);
  }

  if (id && !existing) {
    return (
      <View style={styles.missing}>
        <Stack.Screen options={{ title: L().repas.recipe.title }} />
        <Text style={[styles.missingText, { color: theme.colors.inkSecondary }]}>
          {recipesLoading ? L().repas.recipe.loading : L().repas.recipe.recipeMissing}
        </Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: draftId ? L().repas.recipe.titleDraft : id ? L().repas.recipe.titleEdit : L().repas.recipe.titleNew,
        }}
      />
      <View ref={keyboard.ref} style={[styles.flex, { paddingBottom: keyboard.overlap }]}>
        <ScrollView
          ref={keyboard.scrollRef}
          onScroll={keyboard.onScroll}
          scrollEventThrottle={16}
          style={{ backgroundColor: theme.colors.surfaceBase }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.recipe.name}</Text>
          <TextField value={name} onChangeText={setName} maxLength={100} onFocus={keyboard.reveal} style={input} />
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.recipe.portions}</Text>
          <TextField
            value={portions}
            onChangeText={setPortions}
            keyboardType="number-pad"
            onFocus={keyboard.reveal}
            style={[input, styles.short]}
          />
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.recipe.ingredients}</Text>
          {ingredients.map((ing, index) => (
            <View
              key={`${ing.name}-${index}`}
              style={[styles.ingredient, { borderColor: theme.colors.borderHairline }]}
            >
              <View style={styles.flex}>
                <Text style={[styles.ingName, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
                  {ing.name}
                </Text>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                  {Math.round((ing.calories * ing.grams) / 100)} kcal
                </Text>
              </View>
              <TextField
                accessibilityLabel={L().repas.recipe.gramsOf(ing.name)}
                defaultValue={String(ing.grams)}
                keyboardType="decimal-pad"
                onFocus={keyboard.reveal}
                onChangeText={(text) => setGrams(index, text)}
                onEndEditing={(event) => setGrams(index, event.nativeEvent.text)}
                style={[input, styles.grams]}
              />
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>g</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().repas.recipe.remove(ing.name)}
                style={styles.remove}
                onPress={() => setIngredients((current) => current.filter((_, i) => i !== index))}
              >
                <Icon name="close" size={18} color={theme.colors.danger} />
              </Pressable>
            </View>
          ))}
          {unmatched.length > 0 ? (
            <View style={[styles.totals, { backgroundColor: theme.colors.surfaceOverlay }]}>
              <Text style={[styles.ingName, { color: theme.colors.inkPrimary }]}>{L().repas.recipe.toComplete}</Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().repas.recipe.toCompleteHint}</Text>
              {unmatched.map((ing, index) => (
                <View key={`${ing.name}-${index}`} style={styles.unmatchedRow}>
                  <Text style={[styles.flex, styles.meta, { color: theme.colors.inkPrimary }]}>
                    {ing.name} — {ing.grams} g
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().repas.recipe.removeUnmatched(ing.name)}
                    style={styles.remove}
                    onPress={() => setUnmatched((current) => current.filter((_, i) => i !== index))}
                  >
                    <Icon name="close" size={18} color={theme.colors.inkSecondary} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
          <Pressable accessibilityRole="button" style={styles.add} onPress={() => setPickerOpen(true)}>
            <Text style={[styles.addText, { color: theme.colors.accentText }]}>{L().repas.recipe.addIngredient}</Text>
          </Pressable>

          <View style={[styles.totals, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <Text style={[styles.ingName, { color: theme.colors.inkPrimary }]}>
              {L().repas.recipe.perPortion(Math.round(per(total.calories)))}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
              {L().common.macros.protein} {per(total.protein)}g · {L().common.macros.carbs} {per(total.carbs)}g ·{' '}
              {L().common.macros.fat} {per(total.fat)}g · {L().repas.recipe.total} {Math.round(total.calories)} kcal
            </Text>
          </View>

          {error ? <Text style={[styles.meta, { color: theme.colors.danger }]}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={saveRecipe.isPending || saveDraft.isPending}
            style={[
              styles.save,
              { backgroundColor: theme.colors.accent },
              (saveRecipe.isPending || saveDraft.isPending) && styles.disabled,
            ]}
            onPress={() => void save()}
          >
            <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
          </Pressable>
          {draftId ? (
            <Pressable accessibilityRole="button" style={styles.add} onPress={discardDraft}>
              <Text style={[styles.addText, { color: theme.colors.danger }]}>{L().repas.recipe.discardDraft}</Text>
            </Pressable>
          ) : null}
          {id ? (
            <Pressable accessibilityRole="button" style={styles.add} onPress={confirmDelete}>
              <Text style={[styles.addText, { color: theme.colors.danger }]}>{L().repas.recipe.deleteRecipe}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
      <IngredientPickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(ingredient) => {
          setIngredients((current) => [...current, ingredient]);
          setPickerOpen(false);
          setError(null);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  missingText: {
    fontSize: 15,
    textAlign: 'center',
  },
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 48, gap: 8 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5, marginTop: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  short: { width: 100 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, paddingVertical: 6 },
  ingName: { fontSize: 15, fontWeight: '500' },
  meta: { fontSize: 13 },
  grams: { width: 80, textAlign: 'center' },
  remove: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  unmatchedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  add: { minHeight: 48, justifyContent: 'center' },
  addText: { fontSize: 16, fontWeight: '600' },
  totals: { borderRadius: 12, padding: 12, gap: 2, marginTop: 4 },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  saveText: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
