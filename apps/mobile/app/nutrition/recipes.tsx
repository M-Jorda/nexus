import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useFavoriteRecipe, useRecipes } from '../../src/hooks/useRecipes';
import { useRecipeDrafts } from '../../src/hooks/useRecipes';
import { useUiStore } from '../../src/store/ui.store';
import { useTheme } from '../../src/theme/useTheme';
import { Icon } from '../../src/components/ui/Icon';
import { L } from '../../src/i18n';

// Epic 14 — Mel's recipes: favorites first; others are deleted after 10 days
// without use.
export default function RecipesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const hasPc = useUiStore((state) => state.pcBaseUrl) !== null;
  const { data: recipes, isLoading, isError, refetch, isRefetching } = useRecipes();
  const favorite = useFavoriteRecipe();
  // Story 18.3: recipes the AI heard in a dictation, waiting for review.
  const { data: drafts } = useRecipeDrafts();

  return (
    <>
      <Stack.Screen options={{ title: L().repas.recipes.title }} />
      <ScrollView
        style={{ backgroundColor: theme.colors.surfaceBase }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
      >
        <Pressable
          accessibilityRole="button"
          style={[styles.newButton, { backgroundColor: theme.colors.accent }]}
          onPress={() => router.push('/nutrition/recipe-edit')}
        >
          <Text style={[styles.newButtonText, { color: theme.colors.accentForeground }]}>{L().repas.recipes.new}</Text>
        </Pressable>
        {(drafts ?? []).length > 0 ? (
          <View style={styles.drafts}>
            <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().repas.recipes.drafts}</Text>
            {(drafts ?? []).map((draft) => {
              const missing = draft.ingredients.filter((ing) => ing.match === null).length;
              return (
                <Pressable
                  key={draft.id}
                  accessibilityRole="button"
                  style={[
                    styles.draft,
                    { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.accentText },
                  ]}
                  onPress={() => router.push({ pathname: '/nutrition/recipe-edit', params: { draftId: draft.id } })}
                >
                  <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                    {draft.name}
                  </Text>
                  <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                    {L().repas.recipes.draftMeta(draft.ingredients.length, missing)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>
          Une recette non favorite est supprimée après 10 jours sans utilisation ; mets-la en favori pour la garder.
        </Text>
        {!hasPc ? (
          <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().repas.recipes.onPc}</Text>
        ) : isLoading ? (
          <Text style={[styles.text, { color: theme.colors.inkDisabled }]}>{L().common.loading}</Text>
        ) : isError ? (
          <Text style={[styles.text, { color: theme.colors.danger }]}>
            Impossible de charger (tire pour réessayer).
          </Text>
        ) : (recipes ?? []).length === 0 ? (
          <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().repas.recipes.none}</Text>
        ) : (
          (recipes ?? []).map((recipe) => (
            <View
              key={recipe.id}
              style={[
                styles.row,
                { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                style={styles.main}
                onPress={() => router.push({ pathname: '/nutrition/recipe-edit', params: { id: recipe.id } })}
              >
                <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                  {recipe.name}
                </Text>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                  {Math.round(recipe.perPortion.calories)} kcal / portion · {recipe.portions} portion
                  {recipe.portions > 1 ? 's' : ''} · {recipe.ingredients.length} ingrédient
                  {recipe.ingredients.length > 1 ? 's' : ''}
                </Text>
                {recipe.expiresInDays !== null ? (
                  <Text style={[styles.meta, { color: theme.colors.inkDisabled }]}>
                    {L().repas.labels.expiresIn(recipe.expiresInDays)}
                  </Text>
                ) : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={recipe.favorite ? L().repas.recipes.unfavorite : L().repas.recipes.favorite}
                style={styles.star}
                onPress={() => favorite.mutate({ id: recipe.id, favorite: !recipe.favorite })}
              >
                <Icon
                  name="star"
                  size={22}
                  color={recipe.favorite ? theme.colors.accent : theme.colors.inkSecondary}
                  fill={recipe.favorite ? theme.colors.accent : 'none'}
                />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 10 },
  newButton: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  newButtonText: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 12 },
  drafts: { gap: 8 },
  // A column: name over its status (a row pushed the status out of the card).
  draft: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32 },
  text: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12 },
  main: { flex: 1, padding: 12, gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
  star: { minWidth: 52, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
});
