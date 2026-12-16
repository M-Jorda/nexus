import { Pressable, StyleSheet, Text, View, type TextInputProps } from 'react-native';
import { TextField } from '../ui/TextField';
import type { MealType } from '@nexus/types';
import { mealTypeLabel, MEAL_TYPE_ORDER } from '../../lib/nutrition';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// The fields shared by the manual entry form, the entry edit sheet and the
// quantity sheet (they used to carry three copies of them).

type Field = [value: string, set: (value: string) => void];

function LabeledInput({ label, field, ...props }: { label: string; field: Field } & TextInputProps) {
  const theme = useTheme();
  return (
    <>
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
      <TextField
        value={field[0]}
        onChangeText={field[1]}
        accessibilityLabel={label}
        style={[
          styles.input,
          { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary },
        ]}
        {...props}
      />
    </>
  );
}

function Pair({ children }: { children: [React.ReactNode, React.ReactNode] }) {
  return (
    <View style={styles.row}>
      <View style={styles.flex1}>{children[0]}</View>
      <View style={styles.flex1}>{children[1]}</View>
    </View>
  );
}

export function QuantityUnitFields({
  quantity,
  unit,
  autoFocus,
}: {
  quantity: Field;
  unit: Field;
  autoFocus?: boolean;
}) {
  return (
    <Pair>
      <LabeledInput label={L().repas.entry.quantity} field={quantity} keyboardType="numeric" autoFocus={autoFocus} />
      <LabeledInput label={L().repas.entry.unit} field={unit} maxLength={20} />
    </Pair>
  );
}

export function MealTypePicker({ value, onChange }: { value: MealType; onChange: (type: MealType) => void }) {
  const theme = useTheme();
  return (
    <>
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.entry.meal}</Text>
      <View style={styles.mealTypeRow} accessibilityRole="tablist">
        {MEAL_TYPE_ORDER.map((type) => {
          const selected = value === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(type)}
              style={[
                styles.mealTypeOption,
                { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.full },
                selected && { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
              ]}
            >
              <Text
                style={
                  selected
                    ? [styles.mealTypeLabelActive, { color: theme.colors.accentForeground }]
                    : [styles.mealTypeLabel, { color: theme.colors.inkPrimary }]
                }
              >
                {mealTypeLabel(type)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

// Food, quantity/unit, the four macros and the meal.
export function EntryFields({
  fields,
  mealType,
  onMealType,
  foodPlaceholder,
}: {
  fields: Record<'food' | 'quantity' | 'unit' | 'calories' | 'protein' | 'carbs' | 'fat', Field>;
  mealType: MealType;
  onMealType: (type: MealType) => void;
  foodPlaceholder?: string;
}) {
  return (
    <>
      <LabeledInput label={L().repas.entry.food} field={fields.food} placeholder={foodPlaceholder} />
      <QuantityUnitFields quantity={fields.quantity} unit={fields.unit} />
      <Pair>
        <LabeledInput label={L().common.nutrients.calories} field={fields.calories} keyboardType="numeric" />
        <LabeledInput label={L().repas.entry.protein} field={fields.protein} keyboardType="numeric" />
      </Pair>
      <Pair>
        <LabeledInput label={L().repas.entry.carbs} field={fields.carbs} keyboardType="numeric" />
        <LabeledInput label={L().repas.entry.fat} field={fields.fat} keyboardType="numeric" />
      </Pair>
      <MealTypePicker value={mealType} onChange={onMealType} />
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, marginBottom: 4 },
  input: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12 },
  flex1: { flex: 1 },
  mealTypeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  mealTypeOption: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  mealTypeLabel: { fontSize: 13 },
  mealTypeLabelActive: { fontSize: 13, fontWeight: '500' },
});
