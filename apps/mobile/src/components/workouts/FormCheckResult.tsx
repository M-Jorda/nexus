import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FormCheck } from '../../training/form-check';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Gemini's verdict on a filmed set (training/form-check.ts): what's good,
// what's wrong and when, what could be better. On /form-check/<id>.
export function FormCheckResult({ check }: { check: FormCheck }) {
  const colors = useTheme().colors;
  return (
    <View style={styles.results}>
      {!check.readable ? (
        <Text style={[styles.body, { color: colors.inkPrimary }]}>
          {L().sport.formCheck.notJudgedWhy(check.limits)}
        </Text>
      ) : (
        <>
          {check.repsSeen ? (
            <Text style={[styles.hint, { color: colors.inkSecondary }]}>
              {L().sport.formCheck.repsSeen(check.repsSeen)}
            </Text>
          ) : null}
          <Section title={L().sport.formCheck.good} empty={L().sport.formCheck.goodNone} color={colors.inkSecondary}>
            {check.good.map((line) => (
              <Text key={line} style={[styles.body, { color: colors.inkPrimary }]}>
                • {line}
              </Text>
            ))}
          </Section>
          <Section title={L().sport.formCheck.wrong} empty={L().sport.formCheck.wrongNone} color={colors.inkSecondary}>
            {check.problems.map((problem) => (
              <View key={problem.moment + problem.issue} style={styles.problem}>
                <Text style={[styles.body, { color: colors.inkPrimary }]}>
                  {problem.moment ? <Text style={styles.moment}>{problem.moment} : </Text> : null}
                  {problem.issue}
                </Text>
                {problem.fix ? <Text style={[styles.body, { color: colors.accentText }]}>→ {problem.fix}</Text> : null}
              </View>
            ))}
          </Section>
          <Section title={L().sport.formCheck.better} empty={L().sport.formCheck.betterNone} color={colors.inkSecondary}>
            {check.improve.map((line) => (
              <Text key={line} style={[styles.body, { color: colors.inkPrimary }]}>
                • {line}
              </Text>
            ))}
          </Section>
          {check.limits ? (
            <Text style={[styles.hint, { color: colors.inkSecondary }]}>
              {L().sport.formCheck.limits(check.limits)}
            </Text>
          ) : null}
        </>
      )}
      <Text style={[styles.hint, { color: colors.inkSecondary }]}>
        {L().sport.formCheck.disclaimer}
      </Text>
    </View>
  );
}

function Section({
  title,
  empty,
  color,
  children,
}: {
  title: string;
  empty: string;
  color: string;
  children: ReactNode[];
}) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
      {children.length ? children : <Text style={[styles.body, { color }]}>{empty}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  results: { gap: 14 },
  hint: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 21 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 14, fontWeight: '600' },
  problem: { gap: 2 },
  moment: { fontWeight: '600' },
});
