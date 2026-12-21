import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { GroupRow, InsetGroup } from '@/components/flights/inset-group';
import { AppText, PrimaryButton } from '@/components/ui';
import { importFlightsWithAlert } from '@/logbook/import-flights-alert';
import { spacing } from '@/theme/tokens';

const STEPS = [
  { icon: '1.circle.fill', key: 'settings.flightyStep1' },
  { icon: '2.circle.fill', key: 'settings.flightyStep2' },
  { icon: '3.circle.fill', key: 'settings.flightyStep3' },
  { icon: '4.circle.fill', key: 'settings.flightyStep4' },
] as const;

/** Sheet explaining how to get the CSV out of Flighty, then picking it. */
export default function ImportFlightyScreen() {
  const { t } = useTranslation();
  const pick = async () => {
    if (await importFlightsWithAlert(t)) router.back();
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <AppText muted>{t('settings.flightyIntro')}</AppText>
      <InsetGroup>
        {STEPS.map((step, index) => (
          <GroupRow key={step.key} icon={step.icon} fallback={String(index + 1)} label={t(step.key)} last={index === STEPS.length - 1} />
        ))}
      </InsetGroup>
      <View style={styles.footer}>
        <PrimaryButton label={t('settings.flightyPick')} onPress={() => void pick()} />
        <AppText variant="caption" muted style={styles.center}>
          {t('settings.flightyPrivacy')}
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
