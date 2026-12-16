import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { guessMealType, parseDateParam, parseMealType, toMeal } from '../../src/lib/nutrition';
import type { IngredientResult, MealEntry } from '@nexus/types';
import { useQuery } from '@tanstack/react-query';
import { useCreateMealEntry, useIngredientSearch } from '../../src/hooks/useNutrition';
import { listMealsBefore } from '../../src/offline/meals-repo';
import { formatQuantity } from '../../src/lib/display';
import { useNetInfo } from '@react-native-community/netinfo';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { IngredientRow } from '../../src/components/nutrition/IngredientRow';
import { ManualEntryForm } from '../../src/components/nutrition/ManualEntryForm';
import { QuantitySheet } from '../../src/components/nutrition/QuantitySheet';
import type { Recipe } from '@nexus/types';
import { useLogRecipe, useRecipes } from '../../src/hooks/useRecipes';
import { findFavorite, useFavoriteFoods, useToggleFavoriteFood } from '../../src/hooks/useFavoriteFoods';
import { newId } from '../../src/offline/id';
import { RecipePortionsSheet } from '../../src/components/nutrition/RecipePortionsSheet';
import { todayDateKey } from '../../src/lib/format';
import { useTheme } from '../../src/theme/useTheme';
import { Icon } from '../../src/components/ui/Icon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addToTray, clearTray, useMealTray } from '../../src/lib/meal-tray';
import { usualEntry, type FoodEntry } from '../../src/nutrition/portions';
import { withServing } from '../../src/lib/open-food-facts';
import { L } from '../../src/i18n';

export default function IngredientSearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Mel, 2026-11-03: several foods in one visit — the screen stays open after
  // each add, what was added is listed at its foot (src/lib/meal-tray.ts).
  // Mel, 2026-11-12 — « plus besoin de confirmer le multi-choix »: a tap on a
  // food adds it and goes back; its ＋ adds it and stays, for the next one.
  // No « Terminer »: what's added is already logged.
  const tray = useMealTray();
  useEffect(() => {
    clearTray();
    return clearTray;
  }, []);
  // Set when opened from a meal's "+" (Santé → Nutrition); `date` is the day
  // browsed there (Mel, 2026-09-26), today otherwise.
  const params = useLocalSearchParams<{ mealType?: string; date?: string }>();
  const mealType = parseMealType(params.mealType);
  const date = parseDateParam(params.date);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIngredient, setSelectedIngredient] = useState<IngredientResult | null>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const { data: results, isFetching, isError } = useIngredientSearch(debouncedQuery);
  const { data: recipes } = useRecipes();
  // Epic 14: my recipes first, filtered by what's typed (accent-free).
  const fold = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '');
  // Mel, 2026-09-26: every ready dish is one tap away (not only 5, and the
  // keyboard no longer opens by itself); typing filters them.
  const matchingRecipes = (recipes ?? []).filter((recipe) => fold(recipe.name).includes(fold(query.trim())));
  // Mel, 2026-09-29: favorite foods (searched or scanned) first, filtered too.
  const { data: favoriteFoods } = useFavoriteFoods();
  const matchingFavorites = (favoriteFoods ?? []).filter((food) => fold(food.name).includes(fold(query.trim())));
  const toggleFavorite = useToggleFavoriteFood();
  const logRecipe = useLogRecipe();
  const createEntry = useCreateMealEntry();
  const adding = useRef(false);
  const quickMeal = mealType ?? guessMealType();
  const day = date ?? todayDateKey();
  // Mel, 2026-11-11 — « un + à côté des plats récents ou favoris, sans
  // besoin de valider après »: the foods of the two weeks before, each added
  // again in one tap at the quantity eaten last time.
  const { data: recent = [] } = useQuery({
    queryKey: ['nutrition', 'recent', day],
    queryFn: () => listMealsBefore(day, 14),
  });
  const sameName = (a: string, b: string) => fold(a.trim()) === fold(b.trim());
  const lastOf = (name: string): MealEntry | undefined => recent.find((entry) => sameName(entry.food, name));
  // Mel, 2026-11-12: RÉCENTS first, favorites included (they're in MES
  // ALIMENTS too).
  const recentFoods: MealEntry[] = [];
  for (const entry of recent) {
    if (recentFoods.some((item) => sameName(item.food, entry.food))) continue;
    if (!fold(entry.food).includes(fold(query.trim()))) continue;
    recentFoods.push(entry);
    if (recentFoods.length >= (query.trim() ? 4 : 8)) break;
  }
  // The searched foods, the favorites (shown above) left out.
  const searched = (results ?? []).filter(
    (item) => !(favoriteFoods ?? []).some((food) => sameName(food.name, item.name)),
  );
  // What was just added in one tap (a ✓ for a moment).
  const [justAdded, setJustAdded] = useState<string | null>(null);
  useEffect(() => {
    if (!justAdded) return undefined;
    const timer = setTimeout(() => setJustAdded(null), 1_500);
    return () => clearTimeout(timer);
  }, [justAdded]);

  // `close`: a tap on the food itself — added alone, back to the day.
  async function quickEntry(key: string, entry: FoodEntry, close = false) {
    if (adding.current) return;
    adding.current = true;
    try {
      await createEntry.mutateAsync({
        date: day,
        mealType: quickMeal,
        food: entry.food,
        calories: entry.calories,
        protein: entry.protein,
        carbs: entry.carbs,
        fat: entry.fat,
        quantity: entry.quantity,
        unit: entry.unit,
        estimated: entry.estimated,
      });
      if (close) {
        router.back();
        return;
      }
      setJustAdded(key);
      addToTray(entry.food);
    } catch {
      Alert.alert(L().repas.search.error, L().repas.search.addFailed);
    } finally {
      adding.current = false;
    }
  }

  // A food's ＋ (values per 100 g): what was eaten of it last time, else one
  // usual portion (a bar, a medium onion) or 100 g.
  async function quickFood(key: string, food: IngredientResult): Promise<void> {
    const last = lastOf(food.name);
    await quickEntry(
      key,
      last
        ? {
            food: food.name,
            calories: last.calories,
            protein: last.protein,
            carbs: last.carbs,
            fat: last.fat,
            quantity: last.quantity,
            unit: last.unit,
            estimated: last.estimated,
          }
        : usualEntry(await withServing(food)),
    );
  }

  // A food picked: its sheet at once, a product's serving filled in as soon
  // as its page answers.
  function pick(food: IngredientResult): void {
    setSelectedIngredient(food);
    void withServing(food).then((full) => {
      if (full !== food) setSelectedIngredient((current) => (current === food ? full : current));
    });
  }

  function favoriteToggler(food: IngredientResult): () => void {
    return () =>
      toggleFavorite.mutate(
        { food, favorite: findFavorite(favoriteFoods, food) },
        { onError: () => Alert.alert(L().repas.search.error, L().repas.entry.favoriteFailed) },
      );
  }

  // One tap = one portion, to the meal whose "+" opened this screen (or the
  // meal of the hour). A long press still opens the portions sheet. `close`:
  // the dish itself was tapped — added alone, back to the day.
  async function quickAdd(recipe: Recipe, close = false): Promise<void> {
    if (adding.current) return;
    adding.current = true;
    try {
      await logRecipe.mutateAsync({
        id: recipe.id,
        recipe,
        input: { date: date ?? todayDateKey(), mealType: quickMeal, portions: 1, idempotencyKey: newId() },
      });
      if (close) {
        router.back();
        return;
      }
      setJustAdded(`recipe-${recipe.id}`);
      added(recipe.name);
    } catch {
      Alert.alert(L().repas.search.error, L().repas.search.addFailed);
    } finally {
      adding.current = false;
    }
  }

  // Added: noted at the foot, the search emptied for the next food.
  function added(name: string): void {
    addToTray(name);
    setQuery('');
  }

  // Simple fixed-delay debounce — no lodash/similar dependency exists in this
  // codebase, and the search endpoint is typically <2s per Story 6.7 AC1, so
  // this is enough to avoid firing a request on every keystroke.
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timeout);
  }, [query]);

  // Away from the PC the search runs on the CIQUAL table shipped in the app.
  // Mel, 2026-10-12 — Open Food Facts is asked by the phone itself: only no
  // network at all leaves the generic foods (CIQUAL, on the phone).
  const noNetwork = useNetInfo().isConnected === false;
  const failed = debouncedQuery.length > 0 && isError;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: L().repas.search.title }} />

      <View style={styles.searchRow}>
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder={L().repas.picker.searchPlaceholder}
          style={[
            styles.input,
            {
              borderColor: theme.colors.borderHairline,
              borderRadius: theme.rounded.md,
              color: theme.colors.inkPrimary,
            },
          ]}
          returnKeyType="search"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().repas.picker.scan}
          style={[styles.scanButton, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
          onPress={() =>
            router.push({
              pathname: '/nutrition/barcode-scan',
              params: { ...(mealType ? { mealType } : {}), ...(date ? { date } : {}) },
            })
          }
        >
          <Icon name="scan" size={22} color={theme.colors.inkPrimary} />
        </Pressable>
        {/* Mel, 2026-10-05 — a dish not cooked by Mel, estimated from a photo. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().repas.search.photo}
          style={[styles.scanButton, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
          onPress={() =>
            router.push({
              pathname: '/nutrition/photo-meal',
              params: { ...(mealType ? { mealType } : {}), ...(date ? { date } : {}) },
            })
          }
        >
          <Icon name="camera" size={22} color={theme.colors.inkPrimary} />
        </Pressable>
      </View>

      {noNetwork ? (
        <Text style={[styles.localNote, { color: theme.colors.inkSecondary }]}>
          Pas de réseau : aliments génériques (CIQUAL) du téléphone. Les produits emballés reviennent avec le réseau.
        </Text>
      ) : null}
      {failed ? (
        <>
          <View
            style={[
              styles.offlineBanner,
              {
                backgroundColor: theme.colors.warningSurface,
                borderColor: theme.colors.warningBorder,
                borderRadius: theme.rounded.md,
              },
            ]}
          >
            <Text style={[styles.offlineBannerText, { color: theme.colors.warningText }]}>
              {L().repas.search.offline}
            </Text>
          </View>
          <ManualEntryForm defaultMealType={mealType} date={date} onAdded={() => added(L().repas.search.manual)} />
        </>
      ) : isFetching ? (
        <View>
          {[1, 2, 3].map((n) => (
            <SkeletonRow key={n} />
          ))}
        </View>
      ) : (
        <FlatList
          data={searched}
          keyExtractor={(item, index) => `${item.name}-${index}`}
          ListEmptyComponent={
            debouncedQuery.length > 0 ? (
              <Text style={[styles.emptyText, { color: theme.colors.inkSecondary }]}>{L().repas.search.none}</Text>
            ) : null
          }
          ListHeaderComponent={
            <View style={styles.recipes}>
              {recentFoods.length > 0 || matchingRecipes.length > 0 || matchingFavorites.length > 0 ? (
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                  {L().repas.search.plusHint(toMeal(quickMeal))}
                </Text>
              ) : null}
              {recentFoods.length > 0 ? (
                <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>
                  {L().repas.search.recentFoods}
                </Text>
              ) : null}
              {recentFoods.map((entry) => (
                <View key={entry.id} style={styles.recentRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().repas.search.quickAdd(entry.food)}
                    style={styles.recentText}
                    onPress={() => void quickEntry(entry.id, entry, true)}
                  >
                    <Text style={[styles.recipeName, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                      {entry.food}
                    </Text>
                    <Text style={[styles.recipeMeta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                      {formatQuantity(entry.quantity, entry.unit)} · {Math.round(entry.calories)} kcal
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().repas.search.quickAdd(entry.food)}
                    hitSlop={6}
                    style={[styles.plus, { borderColor: theme.colors.accent }]}
                    onPress={() => void quickEntry(entry.id, entry)}
                  >
                    <Icon name={justAdded === entry.id ? 'check' : 'plus'} size={18} color={theme.colors.accentText} />
                  </Pressable>
                </View>
              ))}
              {matchingRecipes.length > 0 ? (
                <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>
                  {L().repas.search.myDishes}
                </Text>
              ) : null}
              {matchingRecipes.map((recipe) => (
                <View key={recipe.id} style={styles.recentRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().repas.search.recipeLabel(
                      recipe.name,
                      recipe.favorite,
                      Math.round(recipe.perPortion.calories),
                    )}
                    accessibilityHint={L().repas.search.recipeHint(toMeal(quickMeal))}
                    disabled={logRecipe.isPending}
                    style={styles.recentText}
                    onPress={() => void quickAdd(recipe, true)}
                    onLongPress={() => setSelectedRecipe(recipe)}
                  >
                    <View style={styles.recipeNameRow}>
                      {recipe.favorite ? (
                        <Icon name="star" size={14} color={theme.colors.accent} fill={theme.colors.accent} />
                      ) : null}
                      <Text
                        style={[styles.recipeName, styles.shrink, { color: theme.colors.inkPrimary }]}
                        numberOfLines={1}
                      >
                        {recipe.name}
                      </Text>
                    </View>
                    <Text style={[styles.recipeMeta, { color: theme.colors.inkSecondary }]}>
                      {Math.round(recipe.perPortion.calories)} kcal / portion
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().repas.search.quickAdd(recipe.name)}
                    hitSlop={6}
                    disabled={logRecipe.isPending}
                    style={[styles.plus, { borderColor: theme.colors.accent }]}
                    onPress={() => void quickAdd(recipe)}
                  >
                    <Icon
                      name={justAdded === `recipe-${recipe.id}` ? 'check' : 'plus'}
                      size={18}
                      color={theme.colors.accentText}
                    />
                  </Pressable>
                </View>
              ))}
              <Pressable
                accessibilityRole="button"
                style={styles.recipeRow}
                onPress={() => router.push('/nutrition/recipes')}
              >
                <Text style={[styles.recipeMeta, { color: theme.colors.accentText }]}>
                  {L().repas.search.manageRecipes}
                </Text>
              </Pressable>
              {matchingFavorites.length > 0 ? (
                <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>
                  {L().repas.search.myFoods}
                </Text>
              ) : null}
              {matchingFavorites.map((food) => (
                <IngredientRow
                  key={food.id}
                  ingredient={food}
                  favorite
                  onPress={() => pick(food)}
                  onToggleFavorite={favoriteToggler(food)}
                  onQuickAdd={() => void quickFood(`fav-${food.id}`, food)}
                  added={justAdded === `fav-${food.id}`}
                />
              ))}
            </View>
          }
          renderItem={({ item, index }) => (
            <IngredientRow
              ingredient={item}
              onPress={() => pick(item)}
              onToggleFavorite={favoriteToggler(item)}
              onQuickAdd={() => void quickFood(`found-${index}-${item.name}`, item)}
              added={justAdded === `found-${index}-${item.name}`}
            />
          )}
        />
      )}

      <RecipePortionsSheet
        defaultMealType={mealType}
        date={date}
        recipe={selectedRecipe}
        onClose={() => setSelectedRecipe(null)}
        onAdded={() => {
          setSelectedRecipe(null);
          router.back();
        }}
      />
      <QuantitySheet
        defaultMealType={mealType}
        date={date}
        open={selectedIngredient !== null}
        ingredient={selectedIngredient}
        onClose={() => setSelectedIngredient(null)}
        onAdded={() => {
          setSelectedIngredient(null);
          router.back();
        }}
      />
      {tray.length > 0 ? (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.tray,
            {
              paddingBottom: insets.bottom + 10,
              backgroundColor: theme.colors.surfaceRaised,
              borderColor: theme.colors.borderHairline,
            },
          ]}
        >
          <Text style={[styles.trayTitle, { color: theme.colors.successText }]}>
            {L().repas.search.added(tray.length)}
          </Text>
          <Text numberOfLines={2} style={[styles.trayList, { color: theme.colors.inkSecondary }]}>
            {tray.join(' · ')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  recipeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  shrink: {
    flexShrink: 1,
  },
  container: {
    flex: 1,
  },
  tray: {
    gap: 2,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  trayTitle: { fontSize: 14, fontWeight: '700' },
  trayList: { fontSize: 13 },
  recipes: {
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  recipeRow: {
    minHeight: 48,
    justifyContent: 'center',
  },
  recentRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  recentText: { flex: 1, justifyContent: 'center' },
  plus: { width: 36, height: 36, borderWidth: 1.5, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  hint: {
    fontSize: 12,
    marginBottom: 4,
  },
  recipeName: {
    fontSize: 15,
    fontWeight: '500',
  },
  recipeMeta: {
    fontSize: 13,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  scanButton: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  localNote: {
    fontSize: 13,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  offlineBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderWidth: 1,
  },
  offlineBannerText: {
    fontSize: 13,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 32,
  },
});
