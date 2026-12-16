import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { IngredientResult } from '@nexus/types';
import { EntryRow } from '../ui/EntryRow';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Used for both search results (Story 6.7 AC1) and a scanned-barcode hit
// (AC3) — both are the same IngredientResult shape (values per 100g).
// Mel, 2026-11-11: a star to keep it in favorites (found first next time),
// and a "+" that adds it at once, without a sheet to confirm.
export function IngredientRow({
  ingredient,
  onPress,
  favorite,
  onToggleFavorite,
  onQuickAdd,
  quickAddLabel,
  added = false,
}: {
  ingredient: IngredientResult;
  onPress: () => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  onQuickAdd?: () => void;
  quickAddLabel?: string;
  // Just added (a ✓ for a moment).
  added?: boolean;
}) {
  const theme = useTheme();
  const aside =
    onToggleFavorite || onQuickAdd ? (
      <View style={styles.aside}>
        {onToggleFavorite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={favorite ? L().repas.recipes.unfavorite : L().repas.recipes.favorite}
            accessibilityState={{ selected: !!favorite }}
            hitSlop={6}
            style={styles.button}
            onPress={onToggleFavorite}
          >
            <Icon
              name="star"
              size={18}
              color={favorite ? theme.colors.accent : theme.colors.inkDisabled}
              fill={favorite ? theme.colors.accent : undefined}
            />
          </Pressable>
        ) : null}
        {onQuickAdd ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={quickAddLabel ?? L().repas.search.quickAdd(ingredient.name)}
            hitSlop={6}
            style={[styles.button, styles.plus, { borderColor: theme.colors.accent }]}
            onPress={onQuickAdd}
          >
            <Icon name={added ? 'check' : 'plus'} size={18} color={theme.colors.accentText} />
          </Pressable>
        ) : null}
      </View>
    ) : undefined;

  return (
    <EntryRow onPress={onPress} aside={aside}>
      <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
        {favorite && !onToggleFavorite ? '★ ' : ''}
        {ingredient.name}
      </Text>
      <Text style={[styles.macros, { color: theme.colors.inkSecondary }]}>
        {/* CIQUAL: a generic raw food, listed before packaged products. */}
        {ingredient.source === 'ciqual' ? (
          <Text style={[styles.per100, { color: theme.colors.inkDisabled }]}>{L().repas.entry.generic}</Text>
        ) : null}
        {Math.round(ingredient.calories)} kcal ·{' '}
        {L().common.macroLine(Math.round(ingredient.protein), Math.round(ingredient.carbs), Math.round(ingredient.fat))}{' '}
        <Text style={[styles.per100, { color: theme.colors.inkDisabled }]}>/100g</Text>
      </Text>
    </EntryRow>
  );
}

const styles = StyleSheet.create({
  name: {
    fontSize: 15,
  },
  macros: {
    fontSize: 12,
    marginTop: 2,
  },
  per100: {
    fontSize: 11,
  },
  aside: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  button: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  plus: { borderWidth: 1.5, borderRadius: 20, width: 36, height: 36 },
});
