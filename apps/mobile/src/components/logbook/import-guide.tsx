import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { GroupRow, InsetGroup } from '@/components/flights/inset-group';
import { AppText, PrimaryButton } from '@/components/ui';
import { importFlightsWithAlert } from '@/logbook/import-flights-alert';
import { spacing } from '@/theme/tokens';

const NUMBERS = ['1.circle.fill', '2.circle.fill', '3.circle.fill', '4.circle.fill'] as const;

interface ImportGuideProps {
  intro: string;
  /** How to get the file out of the other app, four steps at most. */
  steps: readonly string[];
  pickLabel: string;
}

/** Content of the sheets that explain how to export flights from another app, then pick the file. */
export function ImportGuide({ intro, steps, pickLabel }: ImportGuideProps) {
  const { t } = useTranslation();
  const pick = async () => {
    if (await importFlightsWithAlert(t)) router.back();
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <AppText muted>{intro}</AppText>
      <InsetGroup>
        {steps.map((step, index) => (
          <GroupRow key={step} icon={NUMBERS[index]!} fallback={String(index + 1)} label={step} last={index === steps.length - 1} />
        ))}
      </InsetGroup>
      <View style={styles.footer}>
        <PrimaryButton label={pickLabel} onPress={() => void pick()} />
        <AppText variant="caption" muted style={styles.center}>
          {t('settings.importPrivacy')}
        </AppText>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  footer: { gap: spacing.sm },
  center: { textAlign: 'center' },
});
