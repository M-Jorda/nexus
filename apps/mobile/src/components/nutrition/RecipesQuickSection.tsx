import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Recipe } from '@nexus/types';
import { useRecipes } from '../../hooks/useRecipes';
import { useUiStore } from '../../store/ui.store';
import { guessMealType } from '../../lib/nutrition';
import { formatNumber } from '../../lib/display';
import { RecipePortionsSheet } from './RecipePortionsSheet';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const MAX = 5;

// Santé → Nutrition → MES RECETTES (DL-V2-18): favourites first, then the
// most recently used; one tap opens the portions sheet (meal preselected by
// the time of day) and adds them to today. Recipes live on the PC.
export function RecipesQuickSection({ onAdded }: { onAdded: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const hasPc = useUiStore((state) => state.pcBaseUrl) !== null;
  const { data: recipes } = useRecipes();
  const [selected, setSelected] = useState<Recipe | null>(null);

  if (!hasPc || !recipes) return null;

  const shown = [...recipes]
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.lastUsedAt.localeCompare(a.lastUsedAt))
    .slice(0, MAX);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{L().repas.quick.title}</Text>
        {recipes.length > 0 ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.push('/nutrition/recipes')}>
            <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().repas.quick.all}</Text>
          </Pressable>
        ) : null}
      </View>
      {shown.length === 0 ? (
        <Pressable accessibilityRole="button" style={styles.row} onPress={() => router.push('/nutrition/recipe-edit')}>
          <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().repas.quick.empty}</Text>
        </Pressable>
      ) : (
        shown.map((recipe) => (
          <Pressable
            key={recipe.id}
            accessibilityRole="button"
            accessibilityLabel={L().repas.quick.label(
              recipe.name,
              recipe.favorite,
              formatNumber(recipe.perPortion.calories),
            )}
            style={({ pressed }) => [
              styles.row,
              { borderBottomColor: theme.colors.borderHairline },
              pressed && styles.pressed,
            ]}
            onPress={() => setSelected(recipe)}
          >
            {recipe.favorite ? (
              <Icon name="star" size={14} color={theme.colors.accent} fill={theme.colors.accent} />
            ) : null}
            <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {recipe.name}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
              {formatNumber(recipe.perPortion.calories)} kcal / portion
            </Text>
          </Pressable>
        ))
      )}
      <RecipePortionsSheet
        recipe={selected}
        defaultMealType={guessMealType()}
        onClose={() => setSelected(null)}
        onAdded={() => {
          setSelected(null);
          onAdded();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
  },
  link: {
    fontSize: 13,
    fontWeight: '600',
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
  },
  pressed: {
    opacity: 0.7,
  },
  name: {
    flex: 1,
    fontSize: 14,
  },
  meta: {
    fontSize: 12,
  },
});
