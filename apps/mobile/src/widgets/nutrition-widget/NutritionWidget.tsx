// The widget is drawn outside the app (headless task): its texts follow the
// phone's language, not the one chosen in Réglages.
import { FlexWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { rounded, type HexColor, type ThemeColors } from '../../theme/tokens';
import { formatNumber } from '../../lib/display';
import type { MacroGauge } from '../../lib/nutrition-summary';
import type { NutritionWidgetData } from './widget-data';
import { L } from '../../i18n';

// Below this width the macros keep only their ring and name.
const NARROW_DP = 300;
// From this height the app's equation "Objectif − Aliments + Exercice"
// fits under the rings.
const EQUATION_MIN_HEIGHT = 170;
const EQUATION_HEIGHT = 20;

type Colors = ThemeColors;

// Ring.tsx as an SVG string (a widget can't host react-native-svg): a track,
// then `ratio` of it from 12 o'clock clockwise, round caps.
function ringSvg(size: number, stroke: number, ratio: number, color: HexColor, track: HexColor): string {
  const center = size / 2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, ratio));
  const circle = `cx="${center}" cy="${center}" r="${radius}" fill="none" stroke-width="${stroke}"`;
  const arc =
    clamped > 0
      ? `<circle ${circle} stroke="${color}" stroke-linecap="round" stroke-dasharray="${circumference * clamped} ${circumference}" transform="rotate(-90 ${center} ${center})"/>`
      : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle ${circle} stroke="${track}"/>${arc}</svg>`;
}

// A ring with its figure in the middle.
function Ring({
  size,
  stroke,
  ratio,
  color,
  colors,
  value,
  valueColor,
  valueSize,
  caption,
  captionSize,
}: {
  size: number;
  stroke: number;
  ratio: number;
  color: HexColor;
  colors: Colors;
  value: string;
  valueColor: HexColor;
  valueSize: number;
  caption?: string;
  captionSize?: number;
}) {
  return (
    <OverlapWidget style={{ width: size, height: size }}>
      <SvgWidget
        svg={ringSvg(size, stroke, ratio, color, colors.surfaceOverlay)}
        style={{ width: size, height: size }}
      />
      <FlexWidget
        style={{
          width: size,
          height: size,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <TextWidget text={value} maxLines={1} style={{ fontSize: valueSize, fontWeight: 'bold', color: valueColor }} />
        {caption ? (
          <TextWidget text={caption} maxLines={1} style={{ fontSize: captionSize ?? 9, color: colors.inkSecondary }} />
        ) : null}
      </FlexWidget>
    </OverlapWidget>
  );
}

function Macro({
  label,
  gauge,
  color,
  colors,
  size,
  scale,
  narrow,
}: {
  label: string;
  gauge: MacroGauge;
  color: HexColor;
  colors: Colors;
  size: number;
  scale: number;
  narrow: boolean;
}) {
  // Past the goal: the alert color, and what is over (MacroGauge.tsx).
  const tint = gauge.over ? colors.danger : color;
  const small = Math.max(8, Math.round(9 * scale));
  return (
    <FlexWidget style={{ flex: 1, flexDirection: 'column', alignItems: 'center' }}>
      <Ring
        size={size}
        stroke={Math.max(3, Math.round(size / 8))}
        ratio={gauge.ratio}
        color={tint}
        colors={colors}
        value={formatNumber(gauge.eaten)}
        valueColor={gauge.over ? colors.danger : colors.inkPrimary}
        valueSize={Math.max(8, Math.round(size / 3.6))}
      />
      <TextWidget
        text={label}
        maxLines={1}
        style={{ fontSize: small, fontWeight: 'bold', color: colors.inkPrimary, marginTop: 2 }}
      />
      {narrow ? null : (
        <TextWidget
          text={gauge.over ? `+${formatNumber(-gauge.remaining)} g` : `reste ${formatNumber(gauge.remaining)} g`}
          maxLines={1}
          style={{ fontSize: small, color: gauge.over ? colors.danger : colors.inkSecondary }}
        />
      )}
    </FlexWidget>
  );
}

// Mel, 2026-09-30 — the day's calories at a glance; Mel, 2026-10-07: rings,
// as in Santé → Nutrition — the calories left in the big one, each macro's
// grams eaten in its own with what is left under it — and the steps brought
// forward, a ring of their own towards the day's goal. Every size follows the
// widget's. Taps open Santé → Aperçu.
export function NutritionWidget({
  data,
  colors,
  width,
  height,
}: {
  data: NutritionWidgetData;
  colors: ThemeColors;
  width: number;
  height: number;
}) {
  const narrow = width > 0 && width < NARROW_DP;
  const equation = data.budget !== null && data.goal !== null && height >= EQUATION_MIN_HEIGHT;
  // 1 at about 340 × 112 dp, the widget's usual 5 × 2 cells.
  const scale =
    width > 0 && height > 0
      ? Math.min(1.5, Math.max(0.7, Math.min(width / 340, (height - 20 - (equation ? EQUATION_HEIGHT : 0)) / 92)))
      : 1;
  const px = (dp: number) => Math.round(dp * scale);
  const over = data.budget !== null && data.eaten > data.budget;
  // Orange: part of the deficit eaten; red: past maintenance (Mel, 2026-10-04).
  // Mel, 2026-10-10: yellow past the goal (under maintenance), the darker
  // gold for the figure (yellow text reads badly on a light widget).
  const overColor = data.level === 'deficit-eaten' ? colors.caution : colors.danger;
  const overText = data.level === 'deficit-eaten' ? colors.warning : colors.danger;
  const left = data.budget !== null ? data.budget - data.eaten : null;
  // The room each macro's column gets; the short names below ~52 dp.
  const short = (width - 28 - px(88) - px(20) - px(76)) / 3 < 52;
  const stepsDone = data.steps !== null && data.steps >= data.stepsGoal;

  const calories =
    left === null ? (
      <Ring
        size={px(88)}
        stroke={px(10)}
        ratio={0}
        color={colors.accent}
        colors={colors}
        value={formatNumber(data.eaten)}
        valueColor={colors.inkPrimary}
        valueSize={px(17)}
        caption="kcal"
        captionSize={Math.max(8, px(9))}
      />
    ) : (
      <Ring
        size={px(88)}
        stroke={px(10)}
        ratio={data.budget ? data.eaten / data.budget : 0}
        color={over ? overColor : colors.accent}
        colors={colors}
        value={formatNumber(Math.abs(left))}
        valueColor={over ? overText : colors.inkPrimary}
        valueSize={px(17)}
        caption={over ? L().repas.widget.over : L().repas.widget.left}
        captionSize={Math.max(8, px(9))}
      />
    );

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'nexus://sante?tab=apercu' }}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        justifyContent: 'center',
        backgroundColor: colors.surfaceRaised,
        borderRadius: rounded.lg,
        paddingHorizontal: 14,
        paddingVertical: 10,
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        {calories}

        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginHorizontal: px(10) }}>
          <TextWidget
            text={narrow ? `${formatNumber(data.eaten)} kcal` : L().repas.widget.eaten(formatNumber(data.eaten))}
            maxLines={1}
            truncate="END"
            style={{
              fontSize: Math.max(10, px(12)),
              fontWeight: 'bold',
              color: over ? overColor : colors.inkPrimary,
              marginBottom: 4,
            }}
          />
          {data.macros ? (
            <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
              <Macro
                label={short ? L().repas.widget.proteinShort : L().common.nutrients.protein}
                gauge={data.macros.protein}
                color={colors.series1}
                colors={colors}
                size={px(40)}
                scale={scale}
                narrow={narrow}
              />
              <Macro
                label={short ? L().repas.widget.carbsShort : L().common.nutrients.carbs}
                gauge={data.macros.carbs}
                color={colors.series2}
                colors={colors}
                size={px(40)}
                scale={scale}
                narrow={narrow}
              />
              <Macro
                label={short ? L().repas.widget.fatShort : L().common.nutrients.fat}
                gauge={data.macros.fat}
                color={colors.series3}
                colors={colors}
                size={px(40)}
                scale={scale}
                narrow={narrow}
              />
            </FlexWidget>
          ) : (
            <TextWidget
              text={L().repas.widget.setGoals}
              maxLines={2}
              style={{ fontSize: 12, fontWeight: 'bold', color: colors.accentText }}
            />
          )}
        </FlexWidget>

        {/* Mel, 2026-10-07: the steps brought forward. */}
        <FlexWidget style={{ flexDirection: 'column', alignItems: 'center' }}>
          <Ring
            size={px(68)}
            stroke={px(8)}
            ratio={data.steps !== null ? data.steps / data.stepsGoal : 0}
            color={colors.success}
            colors={colors}
            value={data.steps !== null ? formatNumber(data.steps) : '—'}
            valueColor={stepsDone ? colors.successText : colors.inkPrimary}
            valueSize={Math.max(10, px(14))}
            caption={stepsDone ? `${L().repas.widget.steps} ✓` : L().repas.widget.steps}
            captionSize={Math.max(8, px(10))}
          />
          <TextWidget
            text={
              stepsDone
                ? L().repas.widget.stepsGoalDone
                : data.steps !== null
                  ? L().repas.widget.stepsLeft(formatNumber(data.stepsGoal - data.steps))
                  : L().repas.widget.stepsGoal(formatNumber(data.stepsGoal))
            }
            maxLines={1}
            style={{
              fontSize: Math.max(8, px(10)),
              fontWeight: 'bold',
              color: stepsDone ? colors.successText : colors.inkSecondary,
              marginTop: 2,
            }}
          />
          {data.burned !== null && !narrow ? (
            <TextWidget
              text={`🔥 ${formatNumber(data.burned)} kcal`}
              maxLines={1}
              style={{ fontSize: Math.max(8, px(9)), color: colors.accentText }}
            />
          ) : null}
        </FlexWidget>
      </FlexWidget>

      {equation ? (
        <TextWidget
          text={`Objectif ${formatNumber(data.goal!)} − Aliments ${formatNumber(data.eaten)} + Exercice ${formatNumber(data.exercise)} = ${formatNumber(left!)}`}
          maxLines={1}
          truncate="END"
          style={{ fontSize: 11, color: colors.inkSecondary, marginTop: 8 }}
        />
      ) : null}
    </FlexWidget>
  );
}
